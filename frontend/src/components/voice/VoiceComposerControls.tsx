import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  MAX_RECORDING_MS,
  useVoiceRecorder,
  type VoiceUploadPayload,
} from "../../context/VoiceRecorderContext";
import { formatAudioDuration } from "../../api/voiceAudioApi";
import VoiceNoticeModal, {
  acceptVoiceNotice,
  hasAcceptedVoiceNotice,
  type VoiceNoticeRole,
} from "./VoiceNoticeModal";

interface VoiceComposerControlsProps {
  ownerKey: string;
  role: VoiceNoticeRole;
  noticeIdentity: string;
  disabled?: boolean;
  onUpload: (payload: VoiceUploadPayload) => Promise<void>;
  onFocusTextComposer?: () => void;
  buttonClassName?: string;
}

export function useVoiceComposer(params: {
  ownerKey: string;
  role: VoiceNoticeRole;
  noticeIdentity: string;
  onUpload: (payload: VoiceUploadPayload) => Promise<void>;
  onFocusTextComposer?: () => void;
}) {
  const { ownerKey, role, noticeIdentity, onUpload, onFocusTextComposer } =
    params;

  const recorder = useVoiceRecorder();
  const [noticeOpen, setNoticeOpen] = useState(false);

  const isOwner = recorder.activeOwnerKey === ownerKey;
  const activeStatus = isOwner ? recorder.status : "idle";

  // Cancel any active recording/preview if the conversation changes or component unmounts.
  useEffect(() => {
    return () => {
      if (recorder.activeOwnerKey === ownerKey) {
        recorder.cancelRecording();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerKey]);

  const handleMicClick = async () => {
    if (!recorder.isSupported || recorder.permissionDenied) {
      return;
    }

    if (!hasAcceptedVoiceNotice(role, noticeIdentity)) {
      setNoticeOpen(true);
      return;
    }

    await recorder.startRecording(ownerKey);
  };

  const handleNoticeContinue = async () => {
    acceptVoiceNotice(role, noticeIdentity);
    setNoticeOpen(false);
    await recorder.startRecording(ownerKey);
  };

  const handleNoticeUseText = () => {
    setNoticeOpen(false);
    onFocusTextComposer?.();
  };

  const handleSend = async () => {
    await recorder.uploadRecording(ownerKey, onUpload);
  };

  return {
    ...recorder,
    isOwner,
    activeStatus,
    noticeOpen,
    handleMicClick,
    handleNoticeContinue,
    handleNoticeUseText,
    handleSend,
  };
}

export function VoiceMicButton({
  isSupported,
  permissionDenied,
  disabled,
  onClick,
  className = "",
}: {
  isSupported: boolean;
  permissionDenied: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}) {
  const { t } = useTranslation();

  if (!isSupported) {
    return null;
  }

  const isDisabled = Boolean(disabled || permissionDenied);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      aria-label={
        permissionDenied
          ? t("voice.errors.permissionDenied")
          : t("voice.recordVoiceNote")
      }
      title={
        permissionDenied
          ? t("voice.errors.permissionDenied")
          : t("voice.recordVoiceNote")
      }
      className={
        className ||
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D5E2D7] bg-white text-[#176B3A] transition hover:bg-[#E7F1E3] disabled:cursor-not-allowed disabled:opacity-40"
      }
    >
      <Mic size={18} aria-hidden="true" />
    </button>
  );
}

export function VoiceStatusBanner({
  errorKey,
  limitReached,
  onDismissError,
}: {
  errorKey: string | null;
  limitReached: boolean;
  onDismissError: () => void;
}) {
  const { t } = useTranslation();

  if (!errorKey && !limitReached) return null;

  return (
    <div className="mb-2 space-y-1.5">
      {errorKey && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <span>{t(errorKey)}</span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label={t("voice.dismissError")}
            className="rounded p-0.5 text-red-600 hover:bg-red-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {limitReached && (
        <div
          role="status"
          className="rounded-xl border border-[#DCE8DD] bg-[#E7F1E3] px-3 py-1.5 text-xs text-[#176B3A]"
        >
          {t("voice.errors.limitReached")}
        </div>
      )}
    </div>
  );
}

export function VoiceRecorderActiveBar({
  elapsedMs,
  onStop,
  onCancel,
}: {
  elapsedMs: number;
  onStop: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div
      className="flex flex-1 items-center justify-between gap-3 rounded-2xl border border-[#BBD8C0] bg-[#E7F1E3] px-3.5 py-2"
      role="region"
      aria-label={t("voice.recordingInProgress")}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-600"
          aria-hidden="true"
        />
        <span className="text-xs font-semibold text-[#173B28] sm:text-sm">
          {t("voice.recording")}
        </span>
        <span className="font-mono text-xs font-medium tabular-nums text-[#176B3A]">
          {formatAudioDuration(elapsedMs)} / {formatAudioDuration(MAX_RECORDING_MS)}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-xl border border-[#DCE8DD] bg-white px-3 py-1.5 text-xs font-medium text-[#173B28] transition hover:bg-red-50 hover:text-red-700"
          aria-label={t("voice.cancelRecording")}
        >
          <Trash2 size={14} aria-hidden="true" />
          <span>{t("voice.cancel")}</span>
        </button>

        <button
          type="button"
          onClick={onStop}
          className="inline-flex items-center gap-1 rounded-xl bg-[#2F8F4E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#176B3A]"
          aria-label={t("voice.stopRecording")}
        >
          <Square size={13} aria-hidden="true" />
          <span>{t("voice.stop")}</span>
        </button>
      </div>
    </div>
  );
}

export function VoicePreviewBar({
  previewUrl,
  durationMs,
  uploading,
  uploadFailed,
  onSend,
  onDiscard,
}: {
  previewUrl: string | null;
  durationMs: number;
  uploading: boolean;
  uploadFailed: boolean;
  onSend: () => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [previewUrl]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !previewUrl) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  return (
    <div
      className="flex flex-1 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#BBD8C0] bg-[#FAFBF7] px-3 py-2"
      role="region"
      aria-label={t("voice.previewLabel")}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => void togglePlay()}
          disabled={!previewUrl || uploading}
          aria-label={
            playing ? t("voice.pausePreview") : t("voice.playPreview")
          }
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2F8F4E] text-white transition hover:bg-[#176B3A] disabled:opacity-50"
        >
          {playing ? (
            <Pause size={15} aria-hidden="true" />
          ) : (
            <Play size={15} className="ml-0.5" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#173B28]">
            {t("voice.previewLabel")}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-[#5D7464]">
            {formatAudioDuration(currentSec * 1000)} /{" "}
            {formatAudioDuration(durationMs)}
          </p>
        </div>

        {previewUrl && (
          <audio
            ref={audioRef}
            src={previewUrl}
            onTimeUpdate={() => {
              if (audioRef.current) {
                setCurrentSec(audioRef.current.currentTime);
              }
            }}
            onEnded={() => {
              setPlaying(false);
              setCurrentSec(0);
            }}
            onPause={() => setPlaying(false)}
          />
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onDiscard}
          disabled={uploading}
          className="inline-flex items-center gap-1 rounded-xl border border-[#DCE8DD] bg-white px-3 py-1.5 text-xs font-medium text-[#173B28] transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
          aria-label={t("voice.discard")}
        >
          <Trash2 size={14} aria-hidden="true" />
          <span>{t("voice.discard")}</span>
        </button>

        <button
          type="button"
          onClick={onSend}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F8F4E] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-60"
          aria-label={uploadFailed ? t("voice.retry") : t("voice.sendVoiceNote")}
        >
          {uploading ? (
            <>
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              <span>{t("voice.sending")}</span>
            </>
          ) : uploadFailed ? (
            <>
              <RotateCcw size={14} aria-hidden="true" />
              <span>{t("voice.retry")}</span>
            </>
          ) : (
            <>
              <Send size={14} aria-hidden="true" />
              <span>{t("voice.send")}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export default function VoiceComposerControls({
  ownerKey,
  role,
  noticeIdentity,
  disabled,
  onUpload,
  onFocusTextComposer,
  buttonClassName,
}: VoiceComposerControlsProps) {
  const voice = useVoiceComposer({
    ownerKey,
    role,
    noticeIdentity,
    onUpload,
    onFocusTextComposer,
  });

  return (
    <>
      <VoiceMicButton
        isSupported={voice.isSupported}
        permissionDenied={voice.permissionDenied}
        disabled={disabled}
        onClick={() => void voice.handleMicClick()}
        className={buttonClassName}
      />

      <VoiceNoticeModal
        open={voice.noticeOpen}
        onContinue={() => void voice.handleNoticeContinue()}
        onUseText={voice.handleNoticeUseText}
      />
    </>
  );
}

export { VoiceNoticeModal };
