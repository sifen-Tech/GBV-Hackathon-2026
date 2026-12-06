import { useState } from "react";
import { Eye, EyeOff, LockKeyhole, LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ApiClientError,
  changeAccountPassword,
  logoutUnified,
} from "../api/authApi";
import {
  getAuthRole,
  getDashboardPathForRole,
  setMustChangePassword,
} from "../services/auth";
import { useVoiceRecorder } from "../context/VoiceRecorderContext";
import { reconnectSocket } from "../services/socket";

export default function ChangeRequiredPasswordPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { cancelRecording } = useVoiceRecorder();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!newPassword) {
      setError(t("auth.errors.passwordRequired"));
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      setError(t("auth.errors.passwordLength"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t("auth.errors.passwordsMismatch"));
      return;
    }

    setLoading(true);
    try {
      const res = await changeAccountPassword(newPassword, confirmPassword);
      const role = getAuthRole();
      setMustChangePassword(false);

      if (res.token) {
        localStorage.setItem("safelink_auth_token", res.token);
        if (role === "admin") localStorage.setItem("adminToken", res.token);
        if (role === "advisor") localStorage.setItem("advisor_token", res.token);
        if (role === "reviewer") localStorage.setItem("reviewer_token", res.token);
      }

      reconnectSocket();
      navigate(getDashboardPathForRole(role ?? "survivor", false), {
        replace: true,
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "NETWORK_ERROR") {
        setError(t("auth.errors.network"));
      } else {
        setError(t("auth.errors.changePasswordFailed"));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    cancelRecording();
    await logoutUnified();
    navigate("/login", { replace: true });
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-transparent px-4 py-10 text-[#1E262C]">
      <div className="glass-card-elevated w-full max-w-md p-7">
        <div className="mb-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
            <LockKeyhole size={22} />
          </div>
          <h1 className="mt-3 text-2xl font-bold text-[#1E262C]">
            {t("advisorWorkspace.changeYourPassword")}
          </h1>
          <p className="mt-1.5 text-xs leading-5 text-[#495863]">
            {t("advisorWorkspace.temporaryPasswordDescription")}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="req-new-pw"
              className="mb-1 block text-xs font-semibold text-[#1E262C]"
            >
              {t("auth.fields.newPassword")}
            </label>
            <div className="relative">
              <input
                id="req-new-pw"
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                maxLength={72}
                placeholder={t("auth.fields.passwordPlaceholder")}
                className="glass-input w-full px-4 py-2.5 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#495863]"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            <p className="mt-1 text-xs text-[#495863]">
              {t("auth.fields.passwordHint")}
            </p>
          </div>

          <div>
            <label
              htmlFor="req-confirm-pw"
              className="mb-1 block text-xs font-semibold text-[#1E262C]"
            >
              {t("auth.fields.confirmPassword")}
            </label>
            <input
              id="req-confirm-pw"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              maxLength={72}
              placeholder={t("auth.fields.confirmPasswordPlaceholder")}
              className="glass-input w-full px-4 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="glass-pill-glow w-full py-2.5 text-sm disabled:opacity-60"
          >
            {loading ? t("common.loading") : t("advisorWorkspace.changePassword")}
          </button>
        </form>

        <button
          type="button"
          onClick={handleLogout}
          className="glass-pill-secondary mt-4 w-full gap-2 py-2.5 text-xs"
        >
          <LogOut size={15} />
          {t("common.logOut")}
        </button>
      </div>
    </main>
  );
}
