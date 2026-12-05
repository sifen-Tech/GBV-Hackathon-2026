import { Router } from "express";
import multer from "multer";
import {
  adminApproveAd,
  adminCreateAd,
  adminDeleteAd,
  adminGetAdAnalytics,
  adminGetRevenueReport,
  adminListAds,
  adminPauseAd,
  adminRejectAd,
  adminResumeAd,
  listPublicAdsByPlacement,
  recordAdClick,
  recordAdImpression,
  streamAdMedia,
} from "../controllers/adController";
import { adminAuthMiddleware } from "../middleware/adminAuthMiddleware";

const uploadAdMedia = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 1,
  },
}).single("media");

export const publicAdRouter = Router();
publicAdRouter.get("/public", listPublicAdsByPlacement);
publicAdRouter.get("/:adId/media", streamAdMedia);
publicAdRouter.post("/:adId/impression", recordAdImpression);
publicAdRouter.post("/:adId/click", recordAdClick);

export const adminAdRouter = Router();
adminAdRouter.use(adminAuthMiddleware);
adminAdRouter.get("/", adminListAds);
adminAdRouter.post("/", uploadAdMedia, adminCreateAd);
adminAdRouter.get("/analytics", adminGetAdAnalytics);
adminAdRouter.get("/revenue", adminGetRevenueReport);
adminAdRouter.post("/:adId/approve", adminApproveAd);
adminAdRouter.post("/:adId/reject", adminRejectAd);
adminAdRouter.post("/:adId/pause", adminPauseAd);
adminAdRouter.post("/:adId/resume", adminResumeAd);
adminAdRouter.delete("/:adId", adminDeleteAd);
