import { useEffect, useRef } from "react";
import { AlertTriangle, LoaderCircle, Trash2 } from "lucide-react";

interface KoraDeleteVideoDialogProps {
  title: string;
  isRetry: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function KoraDeleteVideoDialog({
  title,
  isRetry,
  busy,
  onCancel,
  onConfirm,
}: KoraDeleteVideoDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!busy) onCancel();
      return;
    }

    if (event.key !== "Tab") return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable?.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-[#1E262C]/55 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] backdrop-blur-md sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kora-delete-title"
        aria-describedby="kora-delete-description"
        onKeyDown={handleKeyDown}
        className="glass-card-elevated w-full max-w-md overflow-hidden"
      >
        <div className="border-b border-white/35 bg-white/25 px-5 py-5 sm:px-7 sm:py-6">
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50/85 text-red-600 ring-1 ring-inset ring-red-200">
              <AlertTriangle size={22} />
            </span>
            <div className="min-w-0 pt-0.5">
              <h2 id="kora-delete-title" className="text-lg font-bold tracking-tight text-[#1E262C]">
                {isRetry ? "Retry video deletion?" : "Delete this video?"}
              </h2>
              <p id="kora-delete-description" className="mt-1.5 text-sm leading-6 text-[#3D4B56]">
                {isRetry ? "Finish removing" : "You are about to permanently remove"}{" "}
                <span className="font-semibold text-[#1E262C]">“{title}”</span>{" "}
                and its video file from Kora. This action cannot be undone.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2.5 px-5 py-4 sm:flex-row sm:justify-end sm:px-7 sm:py-5">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="glass-pill-secondary px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#B42335] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#961B2A] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}
            {busy ? "Deleting…" : "Delete video"}
          </button>
        </div>
      </div>
    </div>
  );
}
