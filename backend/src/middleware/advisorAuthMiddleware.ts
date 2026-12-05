import { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import Advisor from "../models/Advisor";
import { AuthenticatedRequest, extractAuthToken } from "./authMiddleware";

interface AdvisorTokenPayload {
  sub?: string;
  id?: string;
  advisor_id?: string;
  role: string;
  token_version?: number;
}

export interface AdvisorRequest extends AuthenticatedRequest {}

export const advisorAuthMiddleware = async (
  req: AdvisorRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const token = extractAuthToken(req);

    if (!token) {
      res.status(401).json({
        message: "Advisor authentication required.",
      });
      return;
    }

    const jwtSecret = process.env.JWT_SECRET;

    if (!jwtSecret) {
      res.status(500).json({
        message: "JWT secret is not configured.",
      });
      return;
    }

    const decoded = jwt.verify(token, jwtSecret) as AdvisorTokenPayload;
    const advisorId =
      (typeof decoded.advisor_id === "string" && decoded.advisor_id.trim()) ||
      (typeof decoded.id === "string" && decoded.id.trim()) ||
      (typeof decoded.sub === "string" && decoded.sub.trim()) ||
      "";

    if (decoded.role !== "advisor" || !advisorId) {
      res.status(403).json({
        message: "Advisor access required.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      advisor_id: advisorId,
    }).select("advisor_id active token_version");

    if (!advisor) {
      res.status(401).json({
        message: "Advisor account not found.",
      });
      return;
    }

    if (!advisor.active) {
      res.status(403).json({
        message: "This advisor account is inactive.",
      });
      return;
    }

    if ((decoded.token_version ?? 0) !== (advisor.token_version ?? 0)) {
      res.status(401).json({
        message: "Advisor session has been logged out.",
      });
      return;
    }

    const tokenVersion = advisor.token_version ?? 0;
    req.advisor = {
      advisor_id: advisor.advisor_id,
      role: "advisor",
      token_version: tokenVersion,
    };
    req.auth = {
      id: advisor.advisor_id,
      role: "advisor",
      token_version: tokenVersion,
    };

    next();
  } catch (error) {
    console.error("Advisor authentication error:", error);

    res.status(401).json({
      message: "Invalid or expired authentication token.",
    });
  }
};
