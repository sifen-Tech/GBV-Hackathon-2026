import { Response, NextFunction } from "express";
import {
  authenticate,
  AuthenticatedRequest,
  requireRole,
} from "./authMiddleware";

export interface ReviewerRequest extends AuthenticatedRequest {}

const checkReviewerRole = requireRole("reviewer");

export const reviewerAuthMiddleware = async (
  req: ReviewerRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await authenticate(req, res, () => {
    checkReviewerRole(req, res, next);
  });
};
