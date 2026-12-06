import { useState, type ReactNode } from "react";
import {
  Check,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  HeartHandshake,
  Info,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DEMO_ACCOUNTS,
  type DemoAccount,
  type DemoAccountRoleKey,
} from "../../config/demoAccounts";

interface DemoLoginPanelProps {
  onUseAccount: (id: string, password: string) => void;
  selectedId?: string;
}

const ROLE_ICONS: Record<DemoAccountRoleKey, ReactNode> = {
  admin: <ShieldCheck size={17} aria-hidden="true" />,
  advisor: <HeartHandshake size={17} aria-hidden="true" />,
  reviewer: <ClipboardCheck size={17} aria-hidden="true" />,
  survivor: <Lock size={17} aria-hidden="true" />,
};

async function copyTextToClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below for restricted clipboard contexts.
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function DemoLoginPanel({
  onUseAccount,
  selectedId,
}: DemoLoginPanelProps) {
  const { t } = useTranslation();
  const [visiblePasswords, setVisiblePasswords] = useState<
    Record<string, boolean>
  >({});
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopy = async (fieldKey: string, value: string) => {
    const ok = await copyTextToClipboard(value);
    if (!ok) return;
    setCopiedField(fieldKey);
    window.setTimeout(() => {
      setCopiedField((current) => (current === fieldKey ? null : current));
    }, 1800);
  };

  const togglePasswordVisibility = (key: DemoAccountRoleKey) => {
    setVisiblePasswords((current) => ({
      ...current,
      [key]: !current[key],
    }));
  };

  return (
    <section
      aria-label={t("demoLogin.title")}
      className="w-full rounded-[1.5rem] border border-[#2F8F4E]/15 bg-white/95 p-5 shadow-[0_20px_60px_rgba(23,59,40,0.12)] backdrop-blur-sm sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#173B28] sm:text-xl">
            {t("demoLogin.title")}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#6B7D70]">
            {t("demoLogin.subtitle")}
          </p>
        </div>
      </div>

      <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#2F8F4E]/20 bg-[#E7F1E3]/70 px-3.5 py-2.5 text-xs text-[#173B28]">
        <Info size={15} className="mt-0.5 shrink-0 text-[#176B3A]" />
        <p className="leading-relaxed">{t("demoLogin.notice")}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((account: DemoAccount) => {
          const isPasswordVisible = Boolean(visiblePasswords[account.key]);
          const isSelected = selectedId?.trim() === account.id;
          const idCopyKey = `${account.key}-id`;
          const passwordCopyKey = `${account.key}-pw`;

          return (
            <article
              key={account.key}
              className={`flex min-w-0 flex-col justify-between rounded-2xl border p-3.5 transition ${
                isSelected
                  ? "border-[#2F8F4E] bg-[#F3F8F1] ring-2 ring-[#2F8F4E]/15"
                  : "border-[#2F8F4E]/15 bg-[#FAFBF7] hover:border-[#2F8F4E]/35 hover:bg-white"
              }`}
            >
              <div>
                <div className="mb-3 flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                    {ROLE_ICONS[account.key]}
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[#173B28]">
                      {t(`demoLogin.roles.${account.key}`)}
                    </h3>
                    <p className="line-clamp-1 text-[11px] text-[#6B7D70]">
                      {t(`demoLogin.roleDescriptions.${account.key}`)}
                    </p>
                  </div>
                </div>

                {/* ID row */}
                <div className="mb-2 rounded-xl border border-[#DCE8DD] bg-white px-2.5 py-2">
                  <div className="mb-0.5 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7D70]">
                      {t("demoLogin.idLabel")}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(idCopyKey, account.id)}
                      aria-label={`${t("demoLogin.copyId")} (${t(`demoLogin.roles.${account.key}`)})`}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
                    >
                      {copiedField === idCopyKey ? (
                        <>
                          <Check size={12} />
                          <span>{t("demoLogin.copied")}</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          <span>{t("demoLogin.copyId")}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <code className="block break-all font-mono text-xs font-semibold text-[#173B28]">
                    {account.id}
                  </code>
                </div>

                {/* Password row */}
                <div className="mb-3 rounded-xl border border-[#DCE8DD] bg-white px-2.5 py-2">
                  <div className="mb-0.5 flex items-center justify-between gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7D70]">
                      {t("demoLogin.passwordLabel")}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => togglePasswordVisibility(account.key)}
                        aria-label={t(
                          isPasswordVisible
                            ? "demoLogin.hidePassword"
                            : "demoLogin.showPassword",
                        )}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#2F8F4E] transition hover:bg-[#E7F1E3]"
                      >
                        {isPasswordVisible ? (
                          <EyeOff size={12} />
                        ) : (
                          <Eye size={12} />
                        )}
                        <span>
                          {t(isPasswordVisible ? "login.hide" : "login.show")}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(passwordCopyKey, account.password)
                        }
                        aria-label={`${t("demoLogin.copyPassword")} (${t(`demoLogin.roles.${account.key}`)})`}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
                      >
                        {copiedField === passwordCopyKey ? (
                          <>
                            <Check size={12} />
                            <span>{t("demoLogin.copied")}</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} />
                            <span>{t("demoLogin.copyPassword")}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <code className="block break-all font-mono text-xs font-semibold text-[#173B28]">
                    {isPasswordVisible ? account.password : "••••••••"}
                  </code>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onUseAccount(account.id, account.password)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#E7F1E3] px-3 py-2 text-xs font-semibold text-[#176B3A] transition hover:bg-[#2F8F4E] hover:text-white"
              >
                <UserCheck size={14} />
                <span>{t("demoLogin.useAccount")}</span>
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
