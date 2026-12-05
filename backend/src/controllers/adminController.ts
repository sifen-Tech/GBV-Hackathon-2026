import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { Admin } from "../models/Admin";
import { AdminRequest } from "../middleware/adminAuthMiddleware";
import {
  clearAuthCookie,
  revokeTokenForActor,
  setAuthCookie,
  signAuthToken,
} from "../middleware/authMiddleware";
import { sendProfessionalCredentials } from "../services/emailService";
import { createWithUniqueId, isDuplicateKeyError } from "../utils/idGenerator";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const DUMMY_BCRYPT_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8uT8A1w8tI1kD0T6R0wP1hW6yX5k2S";

function generateTemporaryPassword(): string {
  return randomBytes(9).toString("base64url").slice(0, 12);
}

// POST /api/admin/setup
export const createAdmin = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { admin_id, password, email, name } = req.body ?? {};

    if (!admin_id || typeof admin_id !== "string") {
      res.status(400).json({
        message: "Admin ID is required.",
      });
      return;
    }

    if (!password || typeof password !== "string") {
      res.status(400).json({
        message: "Password is required.",
      });
      return;
    }

    if (password.length < 8 || password.length > 72) {
      res.status(400).json({
        message: "Password must be between 8 and 72 characters.",
      });
      return;
    }

    const existingAdmin = await Admin.findOne();

    if (existingAdmin) {
      res.status(409).json({
        message: "An admin account already exists.",
      });
      return;
    }

    const password_hash = await bcrypt.hash(password, 10);
    const normalizedEmail =
      typeof email === "string" && email.trim() ? email.trim().toLowerCase() : null;

    const admin = await Admin.create({
      admin_id: admin_id.trim(),
      name: typeof name === "string" && name.trim() ? name.trim() : "Administrator",
      email: normalizedEmail,
      password_hash,
      mustChangePassword: false,
      token_version: 0,
    });

    res.status(201).json({
      message: "Admin account created successfully.",
      admin: {
        admin_id: admin.admin_id,
        name: admin.name,
        email: admin.email ?? null,
        created_at: admin.created_at,
      },
    });
  } catch (error) {
    console.error("Create admin error:", error);

    res.status(500).json({
      message: "Failed to create admin account.",
    });
  }
};

// POST /api/admin/accounts (Admin creates an Admin account with ADMIN-YYYY-XXXXXX ID)
export const createAdminAccount = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { name, email } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      res.status(400).json({ message: "Administrator name is required." });
      return;
    }
    if (typeof email !== "string" || !email.trim()) {
      res.status(400).json({ message: "Administrator email is required." });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const temporaryPassword = generateTemporaryPassword();
    const password_hash = await bcrypt.hash(temporaryPassword, 10);

    const admin = await createWithUniqueId(
      "ADMIN",
      async (admin_id) =>
        Admin.create({
          admin_id,
          name: name.trim(),
          email: normalizedEmail,
          password_hash,
          mustChangePassword: true,
          token_version: 0,
        }),
      "admin_id",
    );

    try {
      await sendProfessionalCredentials(
        normalizedEmail,
        admin.name || name.trim(),
        admin.admin_id,
        "Administrator",
        temporaryPassword,
      );
    } catch (emailError) {
      console.error("Send admin credentials email error:", emailError);
      await Admin.deleteOne({ _id: admin._id });
      res.status(500).json({
        message:
          "Administrator account could not be created because the credentials email could not be sent.",
      });
      return;
    }

    res.status(201).json({
      message: "Administrator account created successfully.",
      admin: {
        admin_id: admin.admin_id,
        name: admin.name,
        email: admin.email,
        mustChangePassword: admin.mustChangePassword,
        created_at: admin.created_at,
      },
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "An administrator with this email already exists.",
      });
      return;
    }
    console.error("Create admin account error:", error);
    res.status(500).json({ message: "Failed to create administrator account." });
  }
};

// POST /api/admin/login
export const loginAdmin = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { admin_id, password } = req.body ?? {};

    if (!admin_id || typeof admin_id !== "string" || !password || typeof password !== "string") {
      await bcrypt.compare(typeof password === "string" ? password : "", DUMMY_BCRYPT_HASH);
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    const admin = await Admin.findOne({
      admin_id: admin_id.trim(),
    });

    if (!admin) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    if (admin.lockout_until && admin.lockout_until.getTime() > Date.now()) {
      res.status(429).json({
        message: "Too many failed attempts. Please wait a few minutes and try again.",
      });
      return;
    }

    const passwordMatch = await bcrypt.compare(password, admin.password_hash);

    if (!passwordMatch) {
      admin.failed_login_attempts = (admin.failed_login_attempts ?? 0) + 1;
      if (admin.failed_login_attempts >= MAX_FAILED_ATTEMPTS) {
        admin.lockout_until = new Date(Date.now() + LOCKOUT_DURATION_MS);
        admin.failed_login_attempts = 0;
      }
      await admin.save();
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    if (admin.failed_login_attempts || admin.lockout_until) {
      admin.failed_login_attempts = 0;
      admin.lockout_until = null;
      await admin.save();
    }

    const token = signAuthToken({
      id: admin.admin_id,
      role: "admin",
      token_version: admin.token_version ?? 0,
    });
    setAuthCookie(res, token);

    res.status(200).json({
      message: "Admin login successful.",
      token,
      role: "admin",
      admin: {
        admin_id: admin.admin_id,
        name: admin.name ?? "Administrator",
        email: admin.email ?? null,
        mustChangePassword: Boolean(admin.mustChangePassword),
      },
    });
  } catch (error) {
    console.error("Admin login error:", error);

    res.status(500).json({
      message: "Failed to login as admin.",
    });
  }
};

// POST /api/admin/logout
export const logoutAdmin = async (
  req: AdminRequest,
  res: Response,
): Promise<void> => {
  try {
    const adminId = req.admin?.admin_id;

    if (!adminId) {
      res.status(401).json({
        message: "Admin authentication required.",
      });
      return;
    }

    await revokeTokenForActor("admin", adminId);
    clearAuthCookie(res);

    res.status(200).json({
      message: "Admin logged out successfully.",
    });
  } catch (error) {
    console.error("Admin logout error:", error);

    res.status(500).json({
      message: "Failed to logout admin.",
    });
  }
};
