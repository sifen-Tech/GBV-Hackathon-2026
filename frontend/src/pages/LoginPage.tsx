import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { API_BASE_URL } from "../api/apiConfig";
import { ApiClientError, loginUnified } from "../api/authApi";
import DemoLoginPanel from "../components/auth/DemoLoginPanel";
import { SHOW_DEMO_LOGIN } from "../config/demoAccounts";
import { useLanguage, type Language } from "../context/LanguageContext";
import { getDashboardPathForRole, saveAuthSession } from "../services/auth";
import { reconnectSocket } from "../services/socket";

type ServerStatus = "checking" | "waking" | "ready" | "sleeping";

const HEALTH_TIMEOUT_MS = 65_000;
const WAKING_NOTICE_DELAY_MS = 1_500;

export default function LoginPage() {
  const navigate = useNavigate();
  const { language, setLanguage } = useLanguage();
  const { t } = useTranslation();
  const formRef = useRef<HTMLFormElement | null>(null);
  const pingAbortRef = useRef<AbortController | null>(null);

  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [serverStatus, setServerStatus] = useState<ServerStatus>("checking");

  const pingBackendHealth = useCallback(async () => {
    pingAbortRef.current?.abort();
    const controller = new AbortController();
    pingAbortRef.current = controller;

    setServerStatus("checking");

    const wakingTimer = window.setTimeout(() => {
      setServerStatus((current) =>
        current === "checking" ? "waking" : current,
      );
    }, WAKING_NOTICE_DELAY_MS);

    const timeoutTimer = window.setTimeout(() => {
      controller.abort();
    }, HEALTH_TIMEOUT_MS);

    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        method: "GET",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Health check returned ${response.status}`);
      }

      setServerStatus("ready");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // Ignore aborts triggered by unmount or a newer retry unless timeout elapsed.
        setServerStatus((current) =>
          current === "ready" ? "ready" : "sleeping",
        );
      } else {
        setServerStatus("sleeping");
      }
    } finally {
      window.clearTimeout(wakingTimer);
      window.clearTimeout(timeoutTimer);
    }
  }, []);

  useEffect(() => {
    void pingBackendHealth();
    return () => {
      pingAbortRef.current?.abort();
    };
  }, [pingBackendHealth]);

  const handleUseDemoAccount = (demoId: string, demoPassword: string) => {
    setId(demoId);
    setPassword(demoPassword);
    setError("");
    if (window.innerWidth < 1024 && formRef.current) {
      formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    const loginId = id.trim();
    if (!loginId) {
      setError(t("login.missingId"));
      return;
    }

    setLoading(true);
    try {
      const response = await loginUnified(loginId, password);

      saveAuthSession({
        token: response.token,
        role: response.role,
        id: response.id,
        mustChangePassword: Boolean(response.mustChangePassword),
        session: response.session,
        advisor: response.advisor,
        admin: response.admin,
        reviewer: response.reviewer,
      });

      if (response.role === "survivor" && response.session?.language) {
        setLanguage(response.session.language);
      }

      reconnectSocket();

      const target = getDashboardPathForRole(
        response.role,
        Boolean(response.mustChangePassword),
      );
      navigate(target, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "RATE_LIMITED") {
          setError(t("auth.errors.rateLimited"));
        } else if (err.code === "NETWORK_ERROR") {
          setServerStatus("sleeping");
          setError(t("demoLogin.server.waking"));
        } else {
          setError(t("auth.errors.invalidCredentials"));
        }
      } else {
        setError(t("login.failed"));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="relative min-h-screen w-full overflow-x-hidden bg-[#FAFBF7] bg-cover bg-center bg-no-repeat px-4 pt-16 pb-10 sm:px-6 sm:py-12"
      style={{
        backgroundImage: "url('/safelink-login-bg.png')",
      }}
    >
      <div className="pointer-events-none fixed inset-0 bg-[#FAFBF7]/30" />

      <div
        className={`relative z-10 mx-auto flex min-h-[calc(100vh-6rem)] w-full flex-col items-center justify-center gap-6 ${
          SHOW_DEMO_LOGIN
            ? "max-w-[1040px] lg:flex-row lg:items-start lg:justify-center"
            : "max-w-[400px]"
        }`}
      >
        <form
          ref={formRef}
          onSubmit={handleLogin}
          className="w-full max-w-[410px] shrink-0 rounded-[1.5rem] border border-[#2F8F4E]/15 bg-white/95 px-5 py-6 shadow-[0_20px_60px_rgba(23,59,40,0.14)] backdrop-blur-sm sm:px-7"
        >
          {/* Logo */}
          <div className="mb-3 flex justify-center">
            <img
              src="/safelink-logo.png"
              alt="SafeLink"
              className="w-[108px] object-contain sm:w-[118px]"
            />
          </div>

          {/* Heading */}
          <div className="mb-3 text-center">
            <h1 className="text-2xl font-bold text-[#173B28]">
              {t("login.heading")}
            </h1>
            <p className="mt-1 text-xs text-[#789187]">
              {t("login.description")}
            </p>
          </div>

          {/* Backend Health / Wakeup Status */}
          {serverStatus === "ready" ? (
            <div className="mb-3 flex items-center justify-center gap-1.5 rounded-xl bg-[#E7F1E3]/70 px-3 py-1.5 text-[11px] font-medium text-[#176B3A]">
              <CheckCircle2 size={13} className="shrink-0" />
              <span>{t("demoLogin.server.ready")}</span>
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900"
            >
              <div className="flex items-center gap-2">
                <Loader2
                  size={14}
                  className={`shrink-0 text-amber-700 ${
                    serverStatus === "checking" || serverStatus === "waking"
                      ? "animate-spin"
                      : ""
                  }`}
                />
                <span>
                  {serverStatus === "checking"
                    ? t("demoLogin.server.checking")
                    : t("demoLogin.server.waking")}
                </span>
              </div>
              {serverStatus !== "checking" && (
                <button
                  type="button"
                  onClick={() => void pingBackendHealth()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 shadow-xs transition hover:bg-amber-100"
                >
                  <RefreshCw size={11} />
                  <span>{t("demoLogin.server.retry")}</span>
                </button>
              )}
            </div>
          )}

          {/* Language Selection */}
          <div className="mb-3">
            <label
              htmlFor="login-language"
              className="mb-1 block text-xs font-semibold text-[#173B28]"
            >
              {t("chooseLanguage")}
            </label>
            <select
              id="login-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="w-full rounded-xl border border-[#2F8F4E]/20 bg-[#FAFBF7] px-4 py-2 text-sm text-[#173B28] outline-none transition focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/10"
            >
              <option value="en">{t("language.en")}</option>
              <option value="am">{t("language.am")}</option>
              <option value="om">{t("language.om")}</option>
              <option value="ti">{t("language.ti")}</option>
            </select>
          </div>

          {/* ID */}
          <div className="mb-3">
            <label
              htmlFor="login-id"
              className="mb-1 block text-xs font-semibold text-[#173B28]"
            >
              {t("auth.login.idLabel")}
            </label>
            <input
              id="login-id"
              type="text"
              value={id}
              onChange={(event) => {
                setId(event.target.value);
                setError("");
              }}
              placeholder={t("auth.login.idPlaceholder")}
              autoComplete="username"
              className="w-full rounded-xl border border-[#2F8F4E]/20 bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none transition placeholder:text-[#9AAEA4] focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/10"
            />
          </div>

          {/* Password + Show/Hide */}
          <div className="mb-2">
            <label
              htmlFor="login-password"
              className="mb-1 block text-xs font-semibold text-[#173B28]"
            >
              {t("auth.fields.password")}
            </label>

            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                }}
                placeholder={t("auth.login.passwordPlaceholder")}
                autoComplete="current-password"
                className="w-full rounded-xl border border-[#2F8F4E]/20 bg-[#FAFBF7] px-4 py-2.5 pr-16 text-sm text-[#173B28] outline-none transition placeholder:text-[#9AAEA4] focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/10"
              />

              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={t(showPassword ? "login.hide" : "login.show")}
                className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1 text-xs font-semibold text-[#2F8F4E] hover:text-[#176B3A]"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                <span>{t(showPassword ? "login.hide" : "login.show")}</span>
              </button>
            </div>
          </div>

          {/* Forgot Password link */}
          <div className="mb-3 text-right">
            <button
              type="button"
              onClick={() => navigate("/forgot-password")}
              className="text-xs font-semibold text-[#176B3A] hover:underline"
            >
              {t("auth.login.forgotPassword")}
            </button>
          </div>

          {/* Error */}
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600"
            >
              {error}
            </div>
          )}

          {/* Login button */}
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white shadow-md shadow-[#2F8F4E]/20 transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? t("login.signingIn") : t("auth.login.loginButton")}
          </button>

          {/* Create Account */}
          <div className="mt-4 text-center">
            <span className="text-xs text-[#789187]">
              {t("login.newSession")}{" "}
            </span>
            <button
              type="button"
              onClick={() => navigate("/create")}
              className="text-xs font-semibold text-[#176B3A] hover:underline"
            >
              {t("auth.login.createAccount")}
            </button>
          </div>

          <div className="mt-3 border-t border-[#E5ECE2] pt-3 text-center">
            <button
              type="button"
              onClick={() =>
                navigate("/report/urgent", { state: { from: "/login" } })
              }
              className="text-xs font-semibold text-red-700 hover:underline"
            >
              {t("report.urgent.publicLink")}
            </button>
          </div>
        </form>

        {SHOW_DEMO_LOGIN && (
          <div className="w-full max-w-[580px] flex-1">
            <DemoLoginPanel
              onUseAccount={handleUseDemoAccount}
              selectedId={id}
            />
          </div>
        )}
      </div>
    </main>
  );
}
