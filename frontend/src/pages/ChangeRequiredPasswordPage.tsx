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
    <main className="flex min-h-screen items-center justify-center bg-[#FAFBF7] px-4 py-10 text-[#173B28]">
      <div className="w-full max-w-md rounded-3xl border border-[#DCE8D9] bg-white p-7 shadow-sm">
        <div className="mb-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E7F1E3] text-[#176B3A]">
            <LockKeyhole size={22} />
          </div>
          <h1 className="mt-3 text-2xl font-bold text-[#173B28]">
            {t("advisorWorkspace.changeYourPassword")}
          </h1>
          <p className="mt-1.5 text-xs leading-5 text-[#5B6F62]">
            {t("advisorWorkspace.temporaryPasswordDescription")}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="req-new-pw"
              className="mb-1 block text-xs font-semibold text-[#173B28]"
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
                className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 pr-10 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7F72]"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            <p className="mt-1 text-xs text-[#6B7F72]">
              {t("auth.fields.passwordHint")}
            </p>
          </div>

          <div>
            <label
              htmlFor="req-confirm-pw"
              className="mb-1 block text-xs font-semibold text-[#173B28]"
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
              className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-60"
          >
            {loading ? t("common.loading") : t("advisorWorkspace.changePassword")}
          </button>
        </form>

        <button
          type="button"
          onClick={handleLogout}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#DCE8D9] py-2.5 text-xs font-semibold text-[#5B6F62] transition hover:bg-[#F4F7F2]"
        >
          <LogOut size={15} />
          {t("common.logOut")}
        </button>
      </div>
    </main>
  );
}
