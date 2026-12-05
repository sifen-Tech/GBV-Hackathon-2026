import type { Response, NextFunction } from "express";
import {
  authenticate,
  type AuthenticatedRequest,
  requireRole,
} from "./authMiddleware";

export interface OrganizationRequest extends AuthenticatedRequest {}

const checkOrganizationRole = requireRole("organization");

export const orgAuthMiddleware = async (
  req: OrganizationRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await authenticate(req, res, () => {
    checkOrganizationRole(req, res, next);
  });
};
