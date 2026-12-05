import { NextFunction, Request, Response } from "express";
import Conversation, { IConversation } from "../models/Conversation";
import { isAllowedFrontendOrigin } from "../config/allowedOrigins";
import { extractAuthToken, verifyAndLoadActor } from "./authMiddleware";
import {
  AdvisorRequest,
  advisorAuthMiddleware,
} from "./advisorAuthMiddleware";
import {
  SessionRequest,
  sessionAuthMiddleware,
  sessionCsrfMiddleware,
  sessionOriginMiddleware,
} from "./sessionAuthMiddleware";

export type ConversationActor =
  | { role: "user"; safelink_id: string }
  | { role: "advisor"; advisor_id: string };

export interface ConversationRequest extends SessionRequest, AdvisorRequest {
  conversationActor?: ConversationActor;
  authorizedConversation?: IConversation;
  authMode?: "unified" | "session-cookie";
}

const isMutation = (req: Request): boolean =>
  !["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase());

const authenticateWithUnifiedToken = async (
  req: ConversationRequest,
  res: Response,
): Promise<"authenticated" | "none" | "handled"> => {
  const token = extractAuthToken(req);
  if (!token) return "none";

  const origin = req.get("origin");
  if (origin && process.env.FRONTEND_ORIGINS && !isAllowedFrontendOrigin(origin)) {
    res.status(403).json({ message: "Request origin is not allowed." });
    return "handled";
  }

  const actor = await verifyAndLoadActor(token);
  if (!actor) {
    return "none";
  }

  if (actor.role === "survivor") {
    req.userSession = {
      safelink_id: actor.id,
      role: "user",
      token_version: actor.token_version,
      exp: 0,
    };
    req.conversationActor = { role: "user", safelink_id: actor.id };
    req.authMode = "unified";
    return "authenticated";
  }

  if (actor.role === "advisor") {
    req.advisor = {
      advisor_id: actor.id,
      role: "advisor",
      token_version: actor.token_version,
    };
    req.conversationActor = { role: "advisor", advisor_id: actor.id };
    req.authMode = "unified";
    return "authenticated";
  }

  res.status(403).json({ success: false, message: "Access denied for this role." });
  return "handled";
};

const authenticateUser = async (
  req: ConversationRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const token = extractAuthToken(req);
  if (token) {
    const outcome = await authenticateWithUnifiedToken(req, res);
    if (outcome === "handled") return;
    if (outcome === "authenticated") {
      if (req.conversationActor?.role !== "user") {
        res.status(403).json({ success: false, message: "Survivor authentication required." });
        return;
      }
      next();
      return;
    }
    res.status(401).json({ success: false, message: "Invalid or expired authentication session." });
    return;
  }

  // If no Origin header and no session cookie (e.g. unauthenticated API spoof attempt), reject with 401.
  if (!req.get("origin") && !req.headers.cookie) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  sessionOriginMiddleware(req, res, (originError?: unknown) => {
    if (originError) {
      next(originError);
      return;
    }

    sessionAuthMiddleware(req, res, (authError?: unknown) => {
      if (authError) {
        next(authError);
        return;
      }

      const safelink_id = req.userSession?.safelink_id;
      if (!safelink_id) return;

      req.conversationActor = { role: "user", safelink_id };
      req.authMode = "session-cookie";
      if (!isMutation(req)) {
        next();
        return;
      }

      sessionCsrfMiddleware(req, res, next);
    });
  });
};

export const userConversationAuth = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  void authenticateUser(req as ConversationRequest, res, next);
};

export const participantConversationAuth = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const conversationReq = req as ConversationRequest;
  const token = extractAuthToken(req);
  if (!token) {
    void authenticateUser(conversationReq, res, next);
    return;
  }

  void (async () => {
    const outcome = await authenticateWithUnifiedToken(conversationReq, res);
    if (outcome === "handled") return;
    if (outcome === "authenticated") {
      next();
      return;
    }

    advisorAuthMiddleware(conversationReq, res, (authError?: unknown) => {
      if (authError) {
        next(authError);
        return;
      }

      const advisor_id = conversationReq.advisor?.advisor_id;
      if (!advisor_id) return;

      conversationReq.conversationActor = { role: "advisor", advisor_id };
      conversationReq.authMode = "unified";
      next();
    });
  })();
};

export const authorizeParticipantConversation = async (
  req: ConversationRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const actor = req.conversationActor;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!actor || !id) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    if (req.authMode === "unified") {
      const conversation = await Conversation.findOne({ conversation_id: id });
      if (!conversation) {
        res.status(404).json({
          success: false,
          message: "Conversation not found",
        });
        return;
      }

      const isOwner =
        actor.role === "user"
          ? conversation.session_id === actor.safelink_id &&
            conversation.hidden_for_user !== true
          : conversation.advisor_id === actor.advisor_id &&
            conversation.hidden_for_advisor !== true;

      if (!isOwner) {
        if (
          (actor.role === "user" && conversation.hidden_for_user) ||
          (actor.role === "advisor" && conversation.hidden_for_advisor)
        ) {
          res.status(404).json({
            success: false,
            message: "Conversation not found",
          });
          return;
        }
        res.status(403).json({
          success: false,
          message: "Forbidden",
        });
        return;
      }

      req.authorizedConversation = conversation;
      next();
      return;
    }

    const filter =
      actor.role === "user"
        ? {
            conversation_id: id,
            session_id: actor.safelink_id,
            hidden_for_user: { $ne: true },
          }
        : {
            conversation_id: id,
            advisor_id: actor.advisor_id,
            hidden_for_advisor: { $ne: true },
          };
    const conversation = await Conversation.findOne(filter);

    if (!conversation) {
      res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
      return;
    }

    req.authorizedConversation = conversation;
    next();
  } catch (error) {
    next(error);
  }
};

export const authorizeAdvisorConversation = async (
  req: ConversationRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const advisor_id = req.advisor?.advisor_id;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!advisor_id || !id) {
      res.status(401).json({ success: false, message: "Advisor authentication required" });
      return;
    }

    const conversation = await Conversation.findOne({
      conversation_id: id,
      advisor_id,
      hidden_for_advisor: { $ne: true },
    });
    if (!conversation) {
      res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
      return;
    }

    req.authorizedConversation = conversation;
    next();
  } catch (error) {
    next(error);
  }
};
