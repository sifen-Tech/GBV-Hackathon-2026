import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import LanguageSwitcher from "./components/LanguageSwitcher";
import Assistant from "./components/Assistant";
import CalmGlassBackdrop from "./components/CalmGlassBackdrop";
import { getSafelinkId } from "./services/session";
import AdvisorLayout from "./components/advisor/AdvisorLayout";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { VoiceRecorderProvider } from "./context/VoiceRecorderContext";
import UserLayout from "./components/user/UserLayout";
import UserProfile from "./pages/UserProfile";
import RoleProtectedRoute from "./components/auth/RoleProtectedRoute";

// =========================
// Public Pages
// =========================

import UserDashboard from "./pages/UserDashboard";
import UserAdvisorChat from "./pages/UserAdvisorChat";
import UserSavedInfoPage from "./pages/UserSavedInfoPage";
import ReportEntryPage from "./pages/reports/ReportEntryPage";
import UrgentReportPage from "./pages/reports/UrgentReportPage";
import ReportScreeningPage from "./pages/reports/ReportScreeningPage";
import ReportMethodPage from "./pages/reports/ReportMethodPage";
import MyReportsPage from "./pages/reports/MyReportsPage";
import ReportDetailPage from "./pages/reports/ReportDetailPage";

import AwarenessPage from "./pages/AwarenessPage";
import InformationPage from "./pages/InformationPage";
import LandingPage from "./pages/LandingPage";
import PublicFeedPage from "./pages/PublicFeedPage";
import FeedPreferencesPage from "./pages/FeedPreferencesPage";
import ContinuePage from "./pages/ContinuePage";
import SafeLinkWelcomePage from "./pages/SafeLinkWelcomePage";
import CreateSessionPage, {
  type CreatedAccountInfo,
} from "./pages/CreateSessionPage";
import SessionCreatedPage from "./pages/SessionCreatedPage";
import LoginPage from "./pages/LoginPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ChangeRequiredPasswordPage from "./pages/ChangeRequiredPasswordPage";
import { loadActionSequence } from "./utils/discreetAccessSequence";

// =========================
// Reviewer Pages
// =========================

import ReviewerDashboard from "./pages/ReviewerDashboard";
import ReviewerReportDetailPage from "./pages/ReviewerReportDetailPage";

// =========================
// Advisor Pages
// =========================

import AdvisorPage from "./pages/AdvisorPage";
import AdvisorDashboardPage from "./pages/AdvisorDashboardPage";
import AdvisorProfilePage from "./pages/AdvisorProfilePage";

import VerifyOtp from "./pages/advisor/VerifyOtp";

import AdvisorMessages from "./pages/advisor/AdvisorMessages";
import AdvisorAdminChat from "./pages/advisor/AdvisorAdminChat";
import UserConversations from "./pages/advisor/UserConversations";

// =========================
// Admin Pages
// =========================

import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminAwareness from "./pages/admin/AdminAwareness";
import AdminRagDocuments from "./pages/admin/AdminRagDocuments";
import AdminKoraVideos from "./pages/admin/AdminKoraVideos";
import CreateAdvisor from "./pages/admin/CreateAdvisor";
import Advisors from "./pages/admin/Advisors";
import CreateReviewer from "./pages/admin/CreateReviewer";
import Reviewers from "./pages/admin/Reviewers";
import AdminAdvisorChat from "./pages/admin/AdminAdvisorChat";
import AdminMessages from "./pages/admin/AdminMessages";
import AdminChatReports from "./pages/admin/AdminChatReports";
import AdminCivicReports from "./pages/admin/AdminCivicReports";
import AdminJustice from "./pages/admin/AdminJustice";
import AdminEmergencyContacts from "./pages/admin/AdminEmergencyContacts";
import ReportInjusticePage from "./pages/ReportInjusticePage";
import ReportInjusticeStatusPage from "./pages/ReportInjusticeStatusPage";
import JusticePage from "./pages/JusticePage";

// =========================
// Admin Components
// =========================

import AdminProtectedRoute from "./components/admin/AdminProtectedRoute";
import AdminLayout from "./components/admin/AdminLayout";

// =========================
// Landing Route
// =========================

function LandingRoute({ hasSavedSession }: { hasSavedSession: boolean }) {
  const navigate = useNavigate();

  return (
    <LandingPage
      onNeedHelp={() => navigate("/create")}
      hasSavedSession={hasSavedSession}
      onContinueSession={() => navigate("/login")}
    />
  );
}

// =========================
// Create Session Route
// =========================

function CreateSessionRoute({
  onSessionCreated,
}: {
  onSessionCreated: (info: CreatedAccountInfo) => void;
}) {
  const navigate = useNavigate();

  return (
    <CreateSessionPage
      onSessionCreated={(info) => {
        onSessionCreated(info);
        navigate("/session-created");
      }}
      onBack={() => navigate("/support")}
    />
  );
}

// =========================
// Session Created Route
// =========================

function SessionCreatedRoute({
  accountInfo,
}: {
  accountInfo: CreatedAccountInfo | null;
}) {
  const navigate = useNavigate();

  if (!accountInfo) {
    return <Navigate to="/create" replace />;
  }

  return (
    <SessionCreatedPage
      accountInfo={accountInfo}
      onContinue={() => navigate("/user/dashboard", { replace: true })}
    />
  );
}

// =========================
// Main App
// =========================

function AppContent({
  hasSavedSession,
  createdAccount,
  onSessionCreated,
}: {
  hasSavedSession: boolean;
  createdAccount: CreatedAccountInfo | null;
  onSessionCreated: (info: CreatedAccountInfo) => void;
}) {
  const { t } = useTranslation();
  const location = useLocation();

  const isContinueRoute = location.pathname === "/continue";
  const isFeedPreferencesRoute = location.pathname === "/feed-preferences";
  const isSafeLinkWelcomeRoute = location.pathname === "/safelink";
  const isKoraRoute =
    location.pathname === "/" ||
    location.pathname === "/explore" ||
    isContinueRoute ||
    isFeedPreferencesRoute;
  const isUserShellRoute =
    location.pathname.startsWith("/user") ||
    location.pathname === "/awareness" ||
    location.pathname === "/information";

  useEffect(() => {
    void loadActionSequence().then(({ error }) => {
      if (error) console.error("Unable to load Kora preferences:", error);
    });
  }, []);

  useEffect(() => {
    document.title = isContinueRoute
      ? "Continue"
      : isFeedPreferencesRoute
        ? "Settings"
        : isKoraRoute
          ? "Kora — Short Videos"
          : "SafeLink";
  }, [isContinueRoute, isFeedPreferencesRoute, isKoraRoute]);

  const isKoraFeedRoute =
    location.pathname === "/" || location.pathname === "/explore";
  const hasTopBarLanguageSwitcher =
    location.pathname === "/support" ||
    location.pathname.startsWith("/user") ||
    location.pathname.startsWith("/advisor") ||
    location.pathname.startsWith("/admin") ||
    location.pathname.startsWith("/reviewer");

  return (
    <>
      {!isKoraFeedRoute && <CalmGlassBackdrop />}
      {!isKoraRoute && !hasTopBarLanguageSwitcher && <LanguageSwitcher />}
      <Routes>
        {/* =====================================================
            PUBLIC SOCIAL FEED ROUTES
        ====================================================== */}

        <Route path="/" element={<PublicFeedPage />} />
        <Route
          path="/explore"
          element={
            <PublicFeedPage
              initialBottomTab="explore"
              initialTopTab="explore"
            />
          }
        />
        <Route
          path="/feed-preferences"
          element={<FeedPreferencesPage />}
        />
        <Route
          path="/continue"
          element={<ContinuePage />}
        />

        {/* =====================================================
            SAFELINK SUPPORT LANDING & PUBLIC ROUTES
        ====================================================== */}

        <Route path="/safelink" element={<SafeLinkWelcomePage />} />

        <Route
          path="/support"
          element={<LandingRoute hasSavedSession={hasSavedSession} />}
        />

        <Route
          path="/create"
          element={
            <CreateSessionRoute onSessionCreated={onSessionCreated} />
          }
        />

        <Route
          path="/session-created"
          element={<SessionCreatedRoute accountInfo={createdAccount} />}
        />

        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/report/urgent" element={<UrgentReportPage />} />
        <Route path="/report-injustice" element={<ReportInjusticePage />} />
        <Route
          path="/report-injustice/status"
          element={<ReportInjusticeStatusPage />}
        />
        <Route path="/justice" element={<JusticePage />} />

        {/* =====================================================
            USER DASHBOARD
        ====================================================== */}

        <Route element={<UserLayout />}>
          <Route element={<RoleProtectedRoute allowedRoles={["survivor"]} />}>
            <Route path="/user/dashboard" element={<UserDashboard />} />
            <Route
              path="/user/support"
              element={<Navigate to="/user/dashboard?openRag=1" replace />}
            />
            <Route path="/user/profile" element={<UserProfile />} />
            <Route
              path="/user/dashboard/chat"
              element={<UserAdvisorChat />}
            />
            <Route path="/user/saved-info" element={<UserSavedInfoPage />} />
            <Route
              path="/user/advisor-chat"
              element={<Navigate to="/user/dashboard/chat" replace />}
            />
            <Route path="/user/report" element={<ReportEntryPage />} />
            <Route
              path="/user/report/urgent"
              element={<UrgentReportPage />}
            />
            <Route
              path="/user/report/screen"
              element={<ReportScreeningPage />}
            />
            <Route path="/user/report/new" element={<ReportMethodPage />} />
            <Route path="/user/reports" element={<MyReportsPage />} />
            <Route
              path="/user/reports/:reportId"
              element={<ReportDetailPage />}
            />
          </Route>
          <Route path="/awareness" element={<AwarenessPage />} />
          <Route path="/information" element={<InformationPage />} />
        </Route>

        {/* =====================================================
            ADVISOR ROUTES
        ====================================================== */}

        <Route
          path="/advisor/login"
          element={<Navigate to="/login" replace />}
        />
        <Route
          path="/advisor/forgot-password"
          element={
            <Navigate to="/forgot-password?type=professional" replace />
          }
        />
        <Route path="/advisor/verify-otp" element={<VerifyOtp />} />

        <Route element={<RoleProtectedRoute allowedRoles={["advisor"]} />}>
          <Route path="/advisor" element={<AdvisorLayout />}>
            <Route index element={<AdvisorPage />} />
            <Route
              path="user-conversations"
              element={<UserConversations />}
            />
            <Route path="dashboard" element={<AdvisorDashboardPage />} />
            <Route path="profile" element={<AdvisorProfilePage />} />
            <Route path="change-password" element={<AdvisorProfilePage />} />
            <Route path="messages" element={<AdvisorMessages />} />
            <Route
              path="messages/:conversationId"
              element={<AdvisorAdminChat />}
            />
            <Route path="awareness" element={<AwarenessPage />} />
          </Route>
        </Route>

        {/* =====================================================
            PROTECTED ADMIN ROUTES
        ====================================================== */}

        <Route path="/admin" element={<AdminProtectedRoute />}>
          <Route
            path="change-password"
            element={<ChangeRequiredPasswordPage />}
          />
          <Route element={<AdminLayout />}>
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="rag-documents" element={<AdminRagDocuments />} />
            <Route path="awareness" element={<AdminAwareness />} />
            <Route path="kora-videos" element={<AdminKoraVideos />} />
            <Route path="civic" element={<AdminCivicReports />} />
            <Route path="justice" element={<AdminJustice />} />
            <Route
              path="emergency-contacts"
              element={<AdminEmergencyContacts />}
            />
            <Route
              path="users"
              element={<div>{t("admin.placeholders.users")}</div>}
            />
            <Route
              path="reports"
              element={<div>{t("admin.placeholders.reports")}</div>}
            />
            <Route
              path="resources"
              element={<div>{t("admin.placeholders.resources")}</div>}
            />
            <Route
              path="settings"
              element={<AdminEmergencyContacts />}
            />
            <Route path="advisors/create" element={<CreateAdvisor />} />
            <Route path="advisors" element={<Advisors />} />
            <Route path="reviewers/create" element={<CreateReviewer />} />
            <Route path="reviewers" element={<Reviewers />} />
            <Route
              path="advisors/:advisorId/chat"
              element={<AdminAdvisorChat />}
            />
            <Route path="messages" element={<AdminMessages />} />
            <Route path="chat-reports" element={<AdminChatReports />} />
          </Route>
        </Route>

        {/* =====================================================
            PROTECTED REVIEWER ROUTES
        ====================================================== */}

        <Route element={<RoleProtectedRoute allowedRoles={["reviewer"]} />}>
          <Route
            path="/reviewer/dashboard"
            element={<ReviewerDashboard />}
          />
          <Route
            path="/reviewer/reports/:reportId"
            element={<ReviewerReportDetailPage />}
          />
          <Route
            path="/reviewer/change-password"
            element={<ChangeRequiredPasswordPage />}
          />
        </Route>

        {/* =====================================================
            FALLBACK
        ====================================================== */}

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {!isKoraRoute && !isUserShellRoute && !isSafeLinkWelcomeRoute && <Assistant />}
    </>
  );
}

function App() {
  const [createdAccount, setCreatedAccount] =
    useState<CreatedAccountInfo | null>(null);

  const [hasSavedSession] = useState(() => {
    return Boolean(getSafelinkId());
  });

  const handleSessionCreated = (info: CreatedAccountInfo) => {
    setCreatedAccount(info);
  };

  return (
    <BrowserRouter>
      <VoiceRecorderProvider>
        <AppContent
          hasSavedSession={hasSavedSession}
          createdAccount={createdAccount}
          onSessionCreated={handleSessionCreated}
        />
      </VoiceRecorderProvider>
    </BrowserRouter>
  );
}

export default App;
