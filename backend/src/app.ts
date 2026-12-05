import express from "express";
import cors from "cors";

import authRoutes from "./routes/authRoutes";
import { unifiedLogout } from "./controllers/authController";
import reviewerRoutes from "./routes/reviewerRoutes";
import reportRoutes from "./routes/reportRoutes";
import sessionRoutes from "./routes/sessionRoutes";
import adminRoutes from "./routes/adminRoutes";
import awarenessPostRoutes from "./routes/awarenessPostRoutes";
import koraVideoRoutes from "./routes/koraVideoRoutes";
import servicesRouter from "./routes/services";
import conversationsRouter from "./routes/conversations";
import advisorRoutes from "./routes/advisorRoutes";
import adminDashboardRoutes from "./routes/adminDashboard";
import adminAdvisorConversationRoutes from "./routes/adminAdvisorConversationRoutes";
import advisorDashboardRoutes from "./routes/Advisordashboardroutes";
import { getAllowedFrontendOrigins } from "./config/allowedOrigins";
import {
  publicCivicRouter,
  adminCivicRouter,
} from "./modules/civic/civicReportRoutes";
import {
  publicJusticeRouter,
  adminJusticeRouter,
} from "./modules/civic/justiceRoutes";
import {
  publicTranslateRouter,
  adminTranslateRouter,
} from "./modules/civic/translationRoutes";
import ragRoutes from "./routes/ragRoutes";
import organizationRoutes from "./routes/organizationRoutes";
import orgInviteRoutes from "./routes/orgInviteRoutes";
import { adminAdRouter, publicAdRouter } from "./routes/adRoutes";

const app = express();
app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");

  const isHttps =
    req.secure || req.headers["x-forwarded-proto"] === "https";

  if (process.env.ENFORCE_HTTPS === "true" && !isHttps) {
    res.status(403).json({
      success: false,
      message: "HTTPS/TLS is required.",
    });
    return;
  }

  if (isHttps) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  next();
});

const configuredOrigins = (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const defaultDevOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const envAllowed = getAllowedFrontendOrigins();
      const allowedOrigins = new Set([
        ...envAllowed,
        ...configuredOrigins,
        ...(process.env.FRONTEND_ORIGINS ? [] : defaultDevOrigins),
      ]);
      if (allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      if (!process.env.FRONTEND_ORIGINS && process.env.NODE_ENV !== "production") {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "SafeLink backend is running",
  });
});

app.use("/api/auth", authRoutes);
app.post("/logout", unifiedLogout);
app.use("/api/reviewer", reviewerRoutes);
app.use("/api/reports", reportRoutes);

app.use("/api/services", servicesRouter);

app.use("/api/kora/videos", koraVideoRoutes);

app.use("/api/conversations", conversationsRouter);

app.use("/session", sessionRoutes);

app.use("/api/advisor", advisorRoutes);

app.use("/api/advisors", advisorRoutes);

app.use("/api/admin", adminRoutes);

app.use("/api/admin/awareness-posts", awarenessPostRoutes);

app.use("/api/admin/dashboard", adminDashboardRoutes);

app.use("/api/advisor-admin-conversations", adminAdvisorConversationRoutes);

app.use("/api/advisor-portal", advisorDashboardRoutes);

// Member 4: Civic accountability & justice entries
app.use("/api/civic", publicCivicRouter);
app.use("/api/justice", publicJusticeRouter);
app.use("/api/translate", publicTranslateRouter);
app.use("/api/admin/civic-reports", adminCivicRouter);
app.use("/api/admin/justice", adminJusticeRouter);
app.use("/api/admin/translate", adminTranslateRouter);
app.use("/api/organizations", organizationRoutes);
app.use("/api/org-invites", orgInviteRoutes);
app.use("/api/ads", publicAdRouter);
app.use("/api/admin/ads", adminAdRouter);
app.use("/api", ragRoutes);

export default app;
