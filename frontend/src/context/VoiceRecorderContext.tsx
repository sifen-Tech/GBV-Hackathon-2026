import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";

export const MAX_RECORDING_MS = 120_000; // 2 minutes

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
];

const ALLOWED_BASE_MIMES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
]);

export type RecorderStatus = "idle" | "recording" | "preview" | "uploading";

export interface VoiceUploadPayload {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  signal: AbortSignal;
}

interface VoiceRecorderContextValue {
  status: RecorderStatus;
  activeOwnerKey: string | null;
  isSupported: boolean;
  permissionDenied: boolean;
  elapsedMs: number;
  limitReached: boolean;
  previewUrl: string | null;
  recordedBlob: Blob | null;
  recordedMimeType: string;
  recordedDurationMs: number;
  errorKey: string | null;
  startRecording: (ownerKey: string) => Promise<void>;
  stopRecording: () => void;
  discardRecording: () => void;
  cancelRecording: () => void;
  uploadRecording: (
    ownerKey: string,
    uploader: (payload: VoiceUploadPayload) => Promise<void>,
  ) => Promise<boolean>;
  clearError: () => void;
}

const VoiceRecorderContext = createContext<VoiceRecorderContextValue | null>(
  null,
);

function pickSupportedMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  if (typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return null;
}

function normalizeBaseMime(raw?: string | null): string | null {
  if (!raw) return null;
  const base = raw.split(";")[0].trim().toLowerCase();
  return ALLOWED_BASE_MIMES.has(base) ? base : null;
}

export function VoiceRecorderProvider({ children }: { children: ReactNode }) {
  const location = useLocation();

  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [activeOwnerKey, setActiveOwnerKey] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [limitReached, setLimitReached] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMimeType, setRecordedMimeType] = useState("");
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const abortedRef = useRef<boolean>(false);
  const previewUrlRef = useRef<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const selectedMimeRef = useRef<string>("");

  const isSupported = useMemo(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return false;
    }
    if (!window.isSecureContext) return false;
    const hasMedia = Boolean(navigator.mediaDevices?.getUserMedia);
    const hasRecorder = typeof MediaRecorder !== "undefined";
    const mime = hasRecorder ? pickSupportedMimeType() : null;
    return hasMedia && hasRecorder && mime !== null;
  }, []);

  // Track microphone permission status when browser supports Permissions API.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) {
      return;
    }

    let cancelled = false;
    let permissionStatus: PermissionStatus | null = null;

    navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((res) => {
        if (cancelled) return;
        permissionStatus = res;
        setPermissionDenied(res.state === "denied");
        if (res.state === "denied") {
          setErrorKey("voice.errors.permissionDenied");
        }
        res.onchange = () => {
          setPermissionDenied(res.state === "denied");
          if (res.state === "denied") {
            setErrorKey("voice.errors.permissionDenied");
          } else if (res.state === "granted") {
            setErrorKey((prev) =>
              prev === "voice.errors.permissionDenied" ? null : prev,
            );
          }
        };
      })
      .catch(() => {
        // Safari/Firefox may reject querying "microphone"; handled lazily on getUserMedia.
      });

    return () => {
      cancelled = true;
      if (permissionStatus) {
        permissionStatus.onchange = null;
      }
    };
  }, []);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  /**
   * Immediately stops MediaRecorder, stops every MediaStream track,
   * discards all chunks, aborts any pending upload, and resets state.
   * Called by QuickExit BEFORE redirect, on route change, pagehide, and unmount.
   */
  const cancelRecording = useCallback(() => {
    abortedRef.current = true;
    clearTimer();

    if (uploadAbortRef.current) {
      try {
        uploadAbortRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      uploadAbortRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder) {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      } catch {
        // Ignore stop errors
      }
    }

    stopTracks();
    chunksRef.current = [];
    revokePreviewUrl();
    setRecordedBlob(null);
    setRecordedMimeType("");
    setRecordedDurationMs(0);
    setElapsedMs(0);
    setLimitReached(false);
    setActiveOwnerKey(null);
    setStatus("idle");
  }, [clearTimer, revokePreviewUrl, stopTracks]);

  const discardRecording = useCallback(() => {
    cancelRecording();
    setErrorKey(null);
  }, [cancelRecording]);

  const stopRecording = useCallback(() => {
    clearTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        cancelRecording();
        setErrorKey("voice.errors.recordingFailed");
      }
    } else {
      stopTracks();
    }
  }, [cancelRecording, clearTimer, stopTracks]);

  const startRecording = useCallback(
    async (ownerKey: string) => {
      if (!isSupported) {
        setErrorKey("voice.errors.unsupported");
        return;
      }

      // Clean up any prior recording/preview before starting a new one.
      cancelRecording();
      setErrorKey(null);
      setActiveOwnerKey(ownerKey);
      abortedRef.current = false;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        stopTracks();
        setActiveOwnerKey(null);
        const name = err instanceof Error ? err.name : "";
        if (
          name === "NotAllowedError" ||
          name === "PermissionDeniedError" ||
          name === "SecurityError"
        ) {
          setPermissionDenied(true);
          setErrorKey("voice.errors.permissionDenied");
        } else if (
          name === "NotFoundError" ||
          name === "DevicesNotFoundError" ||
          name === "OverconstrainedError"
        ) {
          setErrorKey("voice.errors.noMicrophone");
        } else {
          setErrorKey("voice.errors.recordingFailed");
        }
        return;
      }

      // If cancelRecording() was triggered while awaiting getUserMedia (e.g. Quick Exit):
      if (abortedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      setPermissionDenied(false);
      streamRef.current = stream;
      chunksRef.current = [];

      const candidate = pickSupportedMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = candidate
          ? new MediaRecorder(stream, { mimeType: candidate })
          : new MediaRecorder(stream);
      } catch {
        stopTracks();
        setActiveOwnerKey(null);
        setErrorKey("voice.errors.recordingFailed");
        return;
      }

      const effectiveMime =
        recorder.mimeType || candidate || "audio/webm";
      if (!normalizeBaseMime(effectiveMime)) {
        stopTracks();
        setActiveOwnerKey(null);
        setErrorKey("voice.errors.unsupported");
        return;
      }

      selectedMimeRef.current = effectiveMime;
      mediaRecorderRef.current = recorder;
      startTimeRef.current = Date.now();
      setElapsedMs(0);
      setLimitReached(false);
      setStatus("recording");

      recorder.ondataavailable = (event: BlobEvent) => {
        if (!abortedRef.current && event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        if (abortedRef.current) return;
        cancelRecording();
        setErrorKey("voice.errors.recordingFailed");
      };

      recorder.onstop = () => {
        clearTimer();
        stopTracks();
        mediaRecorderRef.current = null;

        if (abortedRef.current) {
          chunksRef.current = [];
          return;
        }

        const duration = Math.min(
          MAX_RECORDING_MS,
          Math.max(500, Date.now() - startTimeRef.current),
        );
        const rawChunks = chunksRef.current;
        chunksRef.current = [];

        if (rawChunks.length === 0) {
          setStatus("idle");
          setActiveOwnerKey(null);
          setErrorKey("voice.errors.recordingFailed");
          return;
        }

        const finalMime = recorder.mimeType || selectedMimeRef.current || "audio/webm";
        const blob = new Blob(rawChunks, { type: finalMime });
        if (blob.size <= 0) {
          setStatus("idle");
          setActiveOwnerKey(null);
          setErrorKey("voice.errors.recordingFailed");
          return;
        }

        revokePreviewUrl();
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreviewUrl(url);
        setRecordedBlob(blob);
        setRecordedMimeType(finalMime);
        setRecordedDurationMs(duration);
        setStatus("preview");
      };

      try {
        recorder.start(250);
      } catch {
        cancelRecording();
        setErrorKey("voice.errors.recordingFailed");
        return;
      }

      timerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startTimeRef.current;
        if (elapsed >= MAX_RECORDING_MS) {
          setElapsedMs(MAX_RECORDING_MS);
          setLimitReached(true);
          stopRecording();
        } else {
          setElapsedMs(elapsed);
        }
      }, 200);
    },
    [
      cancelRecording,
      clearTimer,
      isSupported,
      revokePreviewUrl,
      stopRecording,
      stopTracks,
    ],
  );

  const uploadRecording = useCallback(
    async (
      ownerKey: string,
      uploader: (payload: VoiceUploadPayload) => Promise<void>,
    ): Promise<boolean> => {
      if (
        activeOwnerKey !== ownerKey ||
        !recordedBlob ||
        !recordedMimeType ||
        status === "uploading"
      ) {
        return false;
      }

      const controller = new AbortController();
      uploadAbortRef.current = controller;
      setStatus("uploading");
      setErrorKey(null);

      try {
        await uploader({
          blob: recordedBlob,
          mimeType: recordedMimeType,
          durationMs: recordedDurationMs || elapsedMs || 1000,
          signal: controller.signal,
        });

        if (abortedRef.current) {
          return false;
        }

        uploadAbortRef.current = null;
        revokePreviewUrl();
        setRecordedBlob(null);
        setRecordedMimeType("");
        setRecordedDurationMs(0);
        setElapsedMs(0);
        setLimitReached(false);
        setActiveOwnerKey(null);
        setStatus("idle");
        return true;
      } catch {
        uploadAbortRef.current = null;
        if (abortedRef.current) {
          return false;
        }
        // Keep recorded blob in preview so user can tap Retry!
        setStatus("preview");
        setErrorKey("voice.errors.uploadFailed");
        return false;
      }
    },
    [
      activeOwnerKey,
      elapsedMs,
      recordedBlob,
      recordedDurationMs,
      recordedMimeType,
      revokePreviewUrl,
      status,
    ],
  );

  const clearError = useCallback(() => {
    setErrorKey(null);
  }, []);

  // Cancel any active recording/preview on route changes.
  useEffect(() => {
    cancelRecording();
    setErrorKey(null);
  }, [location.pathname, cancelRecording]);

  // Cancel any active recording/preview on pagehide (tab close / navigation away / Quick Exit).
  useEffect(() => {
    const handlePageHide = () => {
      cancelRecording();
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      cancelRecording();
    };
  }, [cancelRecording]);

  const value = useMemo<VoiceRecorderContextValue>(
    () => ({
      status,
      activeOwnerKey,
      isSupported,
      permissionDenied,
      elapsedMs,
      limitReached,
      previewUrl,
      recordedBlob,
      recordedMimeType,
      recordedDurationMs,
      errorKey,
      startRecording,
      stopRecording,
      discardRecording,
      cancelRecording,
      uploadRecording,
      clearError,
    }),
    [
      activeOwnerKey,
      cancelRecording,
      clearError,
      discardRecording,
      elapsedMs,
      errorKey,
      isSupported,
      limitReached,
      permissionDenied,
      previewUrl,
      recordedBlob,
      recordedDurationMs,
      recordedMimeType,
      startRecording,
      status,
      stopRecording,
      uploadRecording,
    ],
  );

  return (
    <VoiceRecorderContext.Provider value={value}>
      {children}
    </VoiceRecorderContext.Provider>
  );
}

const FALLBACK_CONTEXT: VoiceRecorderContextValue = {
  status: "idle",
  activeOwnerKey: null,
  isSupported: false,
  permissionDenied: false,
  elapsedMs: 0,
  limitReached: false,
  previewUrl: null,
  recordedBlob: null,
  recordedMimeType: "",
  recordedDurationMs: 0,
  errorKey: null,
  startRecording: async () => {},
  stopRecording: () => {},
  discardRecording: () => {},
  cancelRecording: () => {},
  uploadRecording: async () => false,
  clearError: () => {},
};

export function useVoiceRecorder(): VoiceRecorderContextValue {
  const ctx = useContext(VoiceRecorderContext);
  return ctx ?? FALLBACK_CONTEXT;
}
