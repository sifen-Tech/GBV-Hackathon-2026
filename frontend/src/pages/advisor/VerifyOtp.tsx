import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { verifyAdvisorResetOtp } from "../../services/advisorApi";

export default function VerifyOtp() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const savedEmail = sessionStorage.getItem("advisorResetEmail");

    if (!savedEmail) {
      navigate("/advisor/forgot-password", {
        replace: true,
      });
      return;
    }

    setEmail(savedEmail);
  }, [navigate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!email) {
      setError(t("advisorPortal.verifyOtp.emailMissing"));
      return;
    }

    if (!otp) {
      setError(t("advisorPortal.verifyOtp.codeRequired"));
      return;
    }

    if (!/^\d{6}$/.test(otp)) {
      setError(t("advisorPortal.verifyOtp.invalidFormat"));
      return;
    }

    try {
      setLoading(true);

      const data = await verifyAdvisorResetOtp(email, otp);

      sessionStorage.setItem("advisorResetToken", data.resetToken);

      setSuccess(data.message || t("advisorPortal.verifyOtp.success"));

      setTimeout(() => {
        navigate("/advisor/reset-password", {
          replace: true,
        });
      }, 800);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message ||
            t("advisorPortal.verifyOtp.invalidOrExpired"),
        );
      } else {
        setError(t("advisorPortal.common.unexpectedError"));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const value = event.target.value.replace(/\D/g, "");

    if (value.length <= 6) {
      setOtp(value);
    }
  };

  return (
    <main className="min-h-screen bg-transparent px-5 py-10 text-[#1E262C] sm:px-6">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-lg items-center justify-center">
        <div className="w-full">
          {/* HEADER */}
          <div className="mb-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#7FFFD4]/70 bg-[#1E262C] text-2xl text-[#7FFFD4] shadow-[0_0_20px_rgba(92,225,230,0.3)]">
              ✉
            </div>

            <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#455A64]">
              {t("advisorPortal.common.portal")}
            </p>

            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1E262C] sm:text-3xl">
              {t("advisorPortal.verifyOtp.title")}
            </h1>

            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#455A64]">
              {t("advisorPortal.verifyOtp.description")}
            </p>

            {email && (
              <p className="mt-4 inline-block border-b border-[#5CE1E6] pb-1 text-sm font-semibold text-[#1E262C]">
                {email}
              </p>
            )}
          </div>

          {/* FORM */}
          <div className="glass-card-elevated px-6 py-7 sm:px-8 sm:py-8">
            {/* ERROR */}
            {error && (
              <div className="glass-subcard mb-6 border-l-4 border-red-400 bg-red-50/75 px-4 py-3">
                <p className="text-sm leading-5 text-red-700">
                  {error}
                </p>
              </div>
            )}

            {/* SUCCESS */}
            {success && (
              <div className="glass-subcard mb-6 border-l-4 border-[#5CE1E6] px-4 py-3">
                <p className="text-sm leading-5 text-[#1E262C]">
                  {success}
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label
                  htmlFor="otp"
                  className="mb-2 block text-sm font-semibold text-[#1E262C]"
                >
                  {t("advisorPortal.verifyOtp.code")}
                </label>

                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  value={otp}
                  onChange={handleOtpChange}
                  placeholder={t("advisorPortal.verifyOtp.codePlaceholder")}
                  autoComplete="one-time-code"
                  disabled={loading}
                  maxLength={6}
                  className="glass-input w-full px-4 py-4 text-center text-2xl font-semibold tracking-[0.5em] text-[#1E262C] placeholder:text-sm placeholder:tracking-normal placeholder:text-[#60727D] disabled:cursor-not-allowed disabled:opacity-60"
                />

                <div className="mt-3 flex items-center justify-between">
                  <p className="text-xs text-[#455A64]">
                    {t("advisorPortal.verifyOtp.digitsHint")}
                  </p>

                  <p className="text-xs font-medium text-[#455A64]">
                    {t("advisorPortal.verifyOtp.expires")}
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="glass-pill-glow w-full px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? t("advisorPortal.verifyOtp.verifying") : t("advisorPortal.verifyOtp.verify")}
              </button>
            </form>

            {/* DIFFERENT EMAIL */}
            <div className="mt-6 border-t border-white/35 pt-6 text-center">
              <Link
                to="/advisor/forgot-password"
                className="text-sm font-semibold text-[#1E262C] underline decoration-[#5CE1E6] underline-offset-4 transition hover:text-[#455A64]"
              >
                {t("advisorPortal.verifyOtp.differentEmail")}
              </Link>
            </div>
          </div>

          {/* SECURITY NOTE */}
          <div className="mt-6 flex items-start gap-3 px-2">
            <span className="text-sm">🔒</span>

            <p className="text-xs leading-5 text-[#455A64]">
              {t("advisorPortal.verifyOtp.securityNote")}
            </p>
          </div>

          <p className="mt-6 text-center text-xs text-[#455A64]">
            {t("advisorPortal.common.brandFooter")}
          </p>
        </div>
      </div>
    </main>
  );
}