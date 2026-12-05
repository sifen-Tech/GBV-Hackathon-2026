import { Request, Response, NextFunction } from "express";
import {
  authorizeParticipantConversation,
  ConversationRequest,
  participantConversationAuth,
} from "../middleware/conversationAuthMiddleware";

export type Actor =
  | { role: "user"; session_id: string }
  | { role: "advisor"; advisor_id: string };

export interface AccessRequest extends ConversationRequest {
  actor?: Actor;
}

/**
 * Guards /conversation/:id routes for authorized survivor and advisor participants.
 */
export const conversationAccess =
  (allow: Array<"user" | "advisor">) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const accessReq = req as AccessRequest;

    participantConversationAuth(accessReq, res, (authError?: unknown) => {
      if (authError) {
        next(authError);
        return;
      }

      const actor = accessReq.conversationActor;
      if (!actor) return;

      if (!allow.includes(actor.role)) {
        res.status(403).json({ error: "Not authorized." });
        return;
      }

      accessReq.actor =
        actor.role === "user"
          ? { role: "user", session_id: actor.safelink_id }
          : actor;

      authorizeParticipantConversation(accessReq, res, next);
    });
  };
