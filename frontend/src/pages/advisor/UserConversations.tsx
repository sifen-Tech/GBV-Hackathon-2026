import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { resetAdvisorPassword } from "../../services/advisorApi";
import { useTranslation } from "react-i18next";

export default function ResetPassword() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const savedEmail = sessionStorage.getItem("advisorResetEmail");
    const savedToken = sessionStorage.getItem("advisorResetToken");

    if (!savedEmail || !savedToken) {
      navigate("/advisor/forgot-password", {
        replace: true,
      });
      return;
    }

    setEmail(savedEmail);
    setResetToken(savedToken);
  }, [navigate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!email || !resetToken) {
      setError(
        t("advisorWorkspace.resetPassword.sessionExpired"),
      );
      return;
    }

    if (!newPassword) {
      setError(t("advisorWorkspace.newPasswordRequired"));
      return;
    }

    if (newPassword.length < 8) {
      setError(t("advisorWorkspace.passwordLengthError"));
      return;
    }

    if (newPassword.length > 72) {
      setError(t("advisorWorkspace.passwordLengthError"));
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(t("advisorWorkspace.passwordsDoNotMatch"));
      return;
    }

    try {
      setLoading(true);

      const data = await resetAdvisorPassword(
        email,
        resetToken,
        newPassword,
        confirmPassword,
      );

      setSuccess(
        data.message || t("advisorWorkspace.resetPassword.success"),
      );

      sessionStorage.removeItem("advisorResetEmail");
      sessionStorage.removeItem("advisorResetToken");

      setTimeout(() => {
        navigate("/advisor/login", {
          replace: true,
        });
      }, 1200);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message ||
            t("advisorWorkspace.resetPassword.failed"),
        );
      } else {
        setError(t("advisorWorkspace.genericError"));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden px-5 py-10 text-[#1E262C] sm:px-6">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-lg items-center justify-center">
        <div className="w-full">
          {/* HEADER */}
          <div className="mb-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#5CE1E6]/45 bg-[#1E262C] text-2xl text-[#7FFFD4] shadow-[0_8px_24px_rgba(30,38,44,0.2)]">
              🔐
            </div>

            <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#455A64]">
              {t("advisorPortal.common.portal")}
            </p>

            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1E262C] sm:text-3xl">
              {t("advisorWorkspace.resetPassword.title")}
            </h1>

            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#455A64]">
              {t("advisorWorkspace.resetPassword.description")}
            </p>
          </div>

          {/* FORM */}
          <div className="glass-card-elevated px-6 py-7 sm:px-8 sm:py-8">
            {/* ERROR */}
            {error && (
              <div className="mb-6 rounded-2xl border border-red-200/80 bg-red-50/80 px-4 py-3">
                <p className="text-sm leading-5 text-red-700">
                  {error}
                </p>
              </div>
            )}

            {/* SUCCESS */}
            {success && (
              <div className="mb-6 rounded-2xl border border-[#7FFFD4]/70 bg-[#7FFFD4]/20 px-4 py-3">
                <p className="text-sm leading-5 text-[#1E262C]">
                  {success}
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* NEW PASSWORD */}
              <div>
                <label
                  htmlFor="newPassword"
                  className="mb-2 block text-sm font-semibold text-[#1E262C]"
                >
                  {t("advisorWorkspace.profileNewPassword")}
                </label>

                <input
                  id="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(event) =>
                    setNewPassword(event.target.value)
                  }
                  placeholder={t("advisorWorkspace.enterNewPassword")}
                  autoComplete="new-password"
                  disabled={loading}
                  className="glass-input w-full px-4 py-3 text-sm text-[#1E262C] outline-none placeholder:text-[#64748B] disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>

              {/* CONFIRM PASSWORD */}
              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-2 block text-sm font-semibold text-[#1E262C]"
                >
                  {t("advisorWorkspace.confirmPassword")}
                </label>

                <input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(event.target.value)
                  }
                  placeholder={t("advisorWorkspace.confirmNewPassword")}
                  autoComplete="new-password"
                  disabled={loading}
                  className="glass-input w-full px-4 py-3 text-sm text-[#1E262C] outline-none placeholder:text-[#64748B] disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>

              {/* PASSWORD REQUIREMENT */}
              <div className="border-l-2 border-[#5CE1E6] pl-3">
                <p className="text-xs leading-5 text-[#455A64]">
                  {t("advisorWorkspace.passwordLengthError")}
                </p>
              </div>

              {/* SUBMIT */}
              <button
                type="submit"
                disabled={loading}
                className="glass-pill-glow w-full py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading
                  ? t("advisorWorkspace.resetPassword.resetting")
                  : t("advisorWorkspace.resetPassword.submit")}
              </button>
            </form>

            {/* BACK TO LOGIN */}
            <div className="mt-6 border-t border-white/40 pt-6 text-center">
              <Link
                to="/advisor/login"
                className="text-sm font-semibold text-[#1E262C] transition hover:text-[#0F766E] hover:underline"
              >
                {t("advisorPortal.common.backToLogin")}
              </Link>
            </div>
          </div>

          {/* SECURITY NOTE */}
          <div className="mt-6 flex items-start gap-3 px-2">
            <span className="text-sm">🔒</span>

            <p className="text-xs leading-5 text-[#455A64]">
              {t("advisorWorkspace.resetPassword.securityNote")}
            </p>
          </div>

          <p className="mt-6 text-center text-xs text-[#455A64]">
            {t("advisorWorkspace.safeLinkAdvisorPortal")}
          </p>
        </div>
      </div>
    </main>
  );
}