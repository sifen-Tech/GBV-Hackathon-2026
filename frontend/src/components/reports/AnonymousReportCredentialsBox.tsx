import { useState } from "react";
import { Check, Copy, Download, KeyRound, ShieldAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface AnonymousReportCredentialsBoxProps {
  referenceNumber: string;
  recoveryCode?: string;
}

export default function AnonymousReportCredentialsBox({
  referenceNumber,
  recoveryCode,
}: AnonymousReportCredentialsBoxProps) {
  const navigate = useNavigate();
  const [copiedCode, setCopiedCode] = useState(false);

  if (!recoveryCode) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    const content = [
      "SafePath Anonymous Report Recovery Credentials",
      "==============================================",
      `Report Reference Number: ${referenceNumber}`,
      `Secret Recovery Code:    ${recoveryCode}`,
      "",
      "Keep both codes in a safe place.",
      "This recovery code is shown ONLY ONCE and is never stored in plain text.",
      "After you log out, use Retrieve Anonymous Report with both codes to check status, read reviewer responses, or provide additional information.",
      "If you lose your secret recovery code, recovery may not be possible.",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `safepath-report-${referenceNumber}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-5 space-y-3 rounded-2xl border border-amber-300 bg-amber-50/70 p-4 text-left">
      <div className="flex items-start gap-2.5">
        <KeyRound size={18} className="mt-0.5 shrink-0 text-amber-800" />
        <div className="flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
            Secret Report Recovery Code (Shown Once)
          </p>
          <p className="mt-1 text-xs leading-5 text-amber-900/90">
            Anonymous accounts do not keep an account-linked report history after logout.
            Save both your <strong>Reference Number</strong> and this{" "}
            <strong>Secret Recovery Code</strong> to retrieve this report, read reviewer
            responses, or add information later.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-4 py-3">
        <span className="font-mono text-base font-bold tracking-wider text-[#173B28]">
          {recoveryCode}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-1.5 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
          >
            {copiedCode ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedCode ? "Copied" : "Copy Code"}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2F8F4E]"
          >
            <Download size={13} />
            <span>Save Backup</span>
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2 text-xs text-amber-950/85">
        <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-800" />
        <span>
          If you lose this recovery code, recovery may not be possible.{" "}
          <button
            type="button"
            onClick={() => navigate("/retrieve-anonymous-report")}
            className="font-semibold text-[#176B3A] underline"
          >
            Open Retrieve Anonymous Report
          </button>
        </span>
      </div>
    </div>
  );
}
