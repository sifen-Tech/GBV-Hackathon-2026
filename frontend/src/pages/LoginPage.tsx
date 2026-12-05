import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { loginSession } from "../api/sessionApi";
import { loginAdvisor } from "../api/advisorAuthApi";
import { API_ROOT } from "../api/apiConfig";

interface AdminLoginResponse {
  message?: string;
  token?: string;
  accessToken?: string;
  admin?: {
    admin_id?: string;
  };
}

type Role = "user" | "advisor" | "admin";

function detectRole(id: string): Role | null {
  const value = id.trim().toUpperCase();

  if (value.startsWith("SL")) return "user";
  if (value.startsWith("ADV")) return "advisor";
  if (value.startsWith("ADMIN")) return "admin";

  return null;
}
import { useTranslation } from "react-i18next";
import { useLanguage, type Language } from "../context/LanguageContext";
import { ApiClientError, loginUnified } from "../api/authApi";
import { getDashboardPathForRole, saveAuthSession } from "../services/auth";
import { reconnectSocket } from "../services/socket";

export default function LoginPage() {
  const navigate = useNavigate();
  const { language, setLanguage } = useLanguage();
  const { t } = useTranslation();

  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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
          setError(t("auth.errors.network"));
        } else {
          setError(t("auth.errors.invalidCredentials"));
        }

        return;
      }

      /* ADMIN */
      const response = await fetch(`${API_ROOT}/admin/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          admin_id: loginId,
          password,
        }),
      });

      const data: AdminLoginResponse = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Admin login failed.");
      }

      const token = data.token || data.accessToken;

      if (!token) {
        throw new Error("No login token received.");
      } else {
        setError(t("login.failed"));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-[#FAFBF7] bg-cover bg-center bg-no-repeat px-4 py-12"
      style={{
        backgroundImage: "url('/safelink-login-bg.png')",
      }}
    >
      <div className="absolute inset-0 bg-[#FAFBF7]/20" />

      <div className="relative z-10 w-full max-w-[400px]">
        <form
          onSubmit={handleLogin}
          className="rounded-[1.5rem] border border-[#2F8F4E]/15 bg-white/95 px-6 py-6 shadow-[0_20px_60px_rgba(23,59,40,0.14)] backdrop-blur-sm sm:px-7"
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
          <div className="mb-4 text-center">
            <h1 className="text-2xl font-bold text-[#173B28]">
              {t("login.heading")}
            </h1>
            <p className="mt-1 text-xs text-[#789187]">
              {t("login.description")}
            </p>
          </div>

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

          <div className="mt-3 flex flex-col gap-2 border-t border-[#E5ECE2] pt-3 text-center">
            <button
              type="button"
              onClick={() => navigate("/retrieve-anonymous-report")}
              className="text-xs font-semibold text-[#176B3A] hover:underline"
            >
              Retrieve Anonymous Report
            </button>
            <button
              type="button"
              onClick={() => navigate("/report/urgent")}
              className="text-xs font-semibold text-red-700 hover:underline"
            >
              {t("report.urgent.publicLink")}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
