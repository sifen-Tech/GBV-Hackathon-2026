import { Response, NextFunction } from "express";
import {
  authenticate,
  AuthenticatedRequest,
  requireRole,
} from "./authMiddleware";

export interface AdminRequest extends AuthenticatedRequest {}

const checkAdminRole = requireRole("admin");

export const adminAuthMiddleware = async (
  req: AdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await authenticate(req, res, () => {
    checkAdminRole(req, res, next);
  });
};
