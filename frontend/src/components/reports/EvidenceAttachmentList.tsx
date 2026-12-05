import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ExternalLink,
  FileAudio,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  fetchDraftAttachmentUrl,
  fetchReportAttachmentUrl,
  type ReportAttachment,
} from "../../api/reportApi";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function CategoryIcon({ category }: { category: ReportAttachment["category"] }) {
  if (category === "image") return <ImageIcon size={17} />;
  if (category === "audio") return <FileAudio size={17} />;
  if (category === "video") return <FileVideo size={17} />;
  return <FileText size={17} />;
}

interface EvidenceAttachmentListProps {
  attachments: ReportAttachment[];
  scope: "report" | "draft";
  ownerRecordId: string;
  onRemove?: (attachmentId: string) => void;
  removingId?: string | null;
  customFetchUrl?: (attachmentId: string) => Promise<{ url: string }>;
}

export default function EvidenceAttachmentList({
  attachments,
  scope,
  ownerRecordId,
  onRemove,
  removingId,
  customFetchUrl,
}: EvidenceAttachmentListProps) {
  const { t } = useTranslation();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState("");

  if (attachments.length === 0) {
    return (
      <p className="text-sm text-[#607568]">
        {t("report.evidence.noneAttached")}
      </p>
    );
  }

  const handleOpen = async (attachmentId: string) => {
    setOpenError("");
    setOpeningId(attachmentId);
    try {
      const data = customFetchUrl
        ? await customFetchUrl(attachmentId)
        : scope === "report"
          ? await fetchReportAttachmentUrl(ownerRecordId, attachmentId)
          : await fetchDraftAttachmentUrl(ownerRecordId, attachmentId);
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch {
      setOpenError(t("report.errors.openEvidenceFailed"));
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="space-y-2.5">
      {openError && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {openError}
        </p>
      )}

      {attachments.map((att) => (
        <div
          key={att.attachment_id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E7F1E3] text-[#176B3A]">
              <CategoryIcon category={att.category} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[#173B28]">
                {att.display_name}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#607568]">
                <span>{formatSize(att.size_bytes)}</span>
                {att.exif_stripped && (
                  <span className="inline-flex items-center gap-1 text-[#176B3A]">
                    <ShieldCheck size={12} aria-hidden="true" />
                    {t("report.evidence.metadataRemoved")}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleOpen(att.attachment_id)}
              disabled={openingId === att.attachment_id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE8D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#176B3A] transition hover:border-[#2F8F4E] hover:bg-[#E7F1E3] disabled:opacity-50"
            >
              {openingId === att.attachment_id ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <ExternalLink size={13} />
              )}
              <span>{t("report.evidence.open")}</span>
            </button>

            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(att.attachment_id)}
                disabled={removingId === att.attachment_id}
                aria-label={t("report.evidence.remove")}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 size={13} />
                <span>{t("report.evidence.remove")}</span>
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
