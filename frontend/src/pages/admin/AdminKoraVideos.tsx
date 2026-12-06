import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Check, CircleAlert, CircleCheck, Film, LoaderCircle, Trash2, Upload, X } from "lucide-react";
import {
  deleteAdminKoraVideo,
  getAdminKoraVideoPreview,
  getAdminKoraVideos,
  isExternalHttpsUrl,
  setAdminKoraVideoPublished,
  uploadAdminKoraVideo,
  type AdminKoraVideo,
} from "../../api/koraVideoApi";
import { FEED_CATEGORIES } from "../../data/feedVideos";
import KoraDeleteVideoDialog from "../../components/admin/KoraDeleteVideoDialog";

const categories = FEED_CATEGORIES.filter((category) => category.id !== "all");

export default function AdminKoraVideos() {
  const [videos, setVideos] = useState<AdminKoraVideo[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState("daily");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingDeletion, setPendingDeletion] = useState<AdminKoraVideo | null>(null);
  const deletionInFlightRef = useRef(false);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const videoLibraryHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const closeDeleteDialog = (restoreTrigger = true, force = false) => {
    if (busy && !force) return;
    setPendingDeletion(null);
    window.requestAnimationFrame(() => {
      if (restoreTrigger && deleteTriggerRef.current?.isConnected) {
        deleteTriggerRef.current.focus();
      } else {
        videoLibraryHeadingRef.current?.focus();
      }
    });
  };

  const loadVideos = useCallback(async () => {
    const token = localStorage.getItem("adminToken");
    if (!token) {
      setError("Administrator authentication is required.");
      setLoading(false);
      return;
    }

    try {
      setVideos(await getAdminKoraVideos(token));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load videos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  useEffect(() => {
    let active = true;
    const objectUrls: string[] = [];
    const activeVideos = videos.filter((video) => !video.deletion_pending);

    if (activeVideos.length === 0) {
      setPreviews({});
      return;
    }

    const directEntries = activeVideos
      .filter((video) => isExternalHttpsUrl(video.previewUrl))
      .map((video) => [video.id, video.previewUrl] as const);

    const legacyVideos = activeVideos.filter(
      (video) => !isExternalHttpsUrl(video.previewUrl),
    );
    const token = localStorage.getItem("adminToken");

    if (!token || legacyVideos.length === 0) {
      setPreviews(Object.fromEntries(directEntries));
      return;
    }

    setPreviews(Object.fromEntries(directEntries));

    void Promise.allSettled(
      legacyVideos.map(async (video) => {
        const blob = await getAdminKoraVideoPreview(token, video.previewUrl);
        const url = URL.createObjectURL(blob);
        if (!active) {
          URL.revokeObjectURL(url);
          return [video.id, ""] as const;
        }
        objectUrls.push(url);
        return [video.id, url] as const;
      }),
    ).then((results) => {
      if (!active) return;
      const legacyEntries = results
        .filter(
          (result): result is PromiseFulfilledResult<readonly [string, string]> =>
            result.status === "fulfilled" && Boolean(result.value[1]),
        )
        .map((result) => result.value);
      setPreviews(Object.fromEntries([...directEntries, ...legacyEntries]));
    });

    return () => {
      active = false;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [videos]);

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const token = localStorage.getItem("adminToken");
    if (!token) {
      setError("Administrator authentication is required.");
      return;
    }
    if (!file) {
      setError("Choose an MP4 or WebM video file.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      await uploadAdminKoraVideo(token, { file, title, caption, category });
      setFile(null);
      setTitle("");
      setCaption("");
      setCategory("daily");
      formElement.reset();
      setNotice("Video uploaded as a draft. Review it before publishing.");
      await loadVideos();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Video upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const updatePublished = async (video: AdminKoraVideo) => {
    const token = localStorage.getItem("adminToken");
    if (!token) {
      setError("Administrator authentication is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await setAdminKoraVideoPublished(token, video.id, !video.published);
      setNotice(video.published ? "Video unpublished." : "Video published.");
      await loadVideos();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not update video.");
    } finally {
      setBusy(false);
    }
  };

  const removeVideo = async () => {
    if (!pendingDeletion || busy || deletionInFlightRef.current) return;
    const video = pendingDeletion;
    const token = localStorage.getItem("adminToken");
    if (!token) {
      setError("Administrator authentication is required.");
      closeDeleteDialog(false, true);
      return;
    }
    deletionInFlightRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await deleteAdminKoraVideo(token, video.id);
      setNotice("Video deleted.");
      closeDeleteDialog(false, true);
      await loadVideos();
    } catch (deleteError) {
      const message =
        deleteError instanceof Error ? deleteError.message : "Could not delete video.";
      await loadVideos();
      setError(message);
      closeDeleteDialog(false, true);
    } finally {
      deletionInFlightRef.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="min-h-screen bg-transparent px-4 py-7 text-[#1E262C] sm:px-6 sm:py-10 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex items-center gap-4 sm:mb-10">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-[#1E262C] text-[#7FFFD4] shadow-[0_0_20px_rgba(92,225,230,0.22)]">
            <Film size={23} />
          </span>
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#455A64]">Video management</p>
            <h1 className="text-2xl font-bold tracking-tight text-[#1E262C] sm:text-[28px]">Kora videos</h1>
            <p className="mt-1 text-sm text-[#455A64] sm:text-[15px]">
              Upload, review, and publish videos for the public Kora feed.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" aria-live="assertive" className="glass-subcard mb-5 flex items-start gap-3 border-red-300/60 bg-red-50/75 px-4 py-3.5 text-sm text-red-800">
            <CircleAlert size={18} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div role="status" aria-live="polite" className="glass-subcard mb-5 flex items-start gap-3 border-[#7FFFD4]/60 px-4 py-3.5 text-sm text-[#1E262C]">
            <CircleCheck size={18} className="mt-0.5 shrink-0 text-[#5CE1E6]" />
            <span>{notice}</span>
          </div>
        )}

        <form
          onSubmit={handleUpload}
          className="glass-card-elevated mb-10 grid gap-5 p-5 sm:grid-cols-2 sm:p-7"
        >
          <div className="sm:col-span-2">
            <h2 className="text-lg font-bold tracking-tight text-[#1E262C]">Upload a draft</h2>
            <p className="mt-1 text-sm text-[#455A64]">Add a clip to the library, then review it before publishing.</p>
          </div>
          <label className="text-sm font-semibold text-[#1E262C]">
            Video file (MP4 or WebM, max 100 MB)
            <input
              required
              type="file"
              accept="video/mp4,video/webm,.mp4,.webm"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="glass-input mt-2 block min-h-11 w-full p-2.5 text-sm text-[#1E262C] file:mr-3 file:rounded-full file:border-0 file:bg-[#1E262C] file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-[#7FFFD4]"
            />
          </label>
          <label className="text-sm font-semibold text-[#1E262C]">
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="glass-input mt-2 block min-h-11 w-full px-3 py-2.5 text-sm text-[#1E262C]"
            >
              {categories.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-[#1E262C]">
            Title
            <input
              required
              maxLength={80}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="glass-input mt-2 block min-h-11 w-full px-3 py-2.5 text-sm text-[#1E262C]"
            />
          </label>
          <label className="text-sm font-semibold text-[#1E262C]">
            Caption (optional)
            <textarea
              maxLength={500}
              rows={2}
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              className="glass-input mt-2 block w-full resize-y px-3 py-2.5 text-sm text-[#1E262C]"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy || !file || !title.trim()}
              className="glass-pill-glow inline-flex min-h-11 items-center gap-2 px-6 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <LoaderCircle size={17} className="animate-spin" /> : <Upload size={17} />}
              Upload for review
            </button>
          </div>
        </form>

        <div className="mb-5 flex items-end justify-between">
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#455A64]">Manage content</p>
            <h2 ref={videoLibraryHeadingRef} tabIndex={-1} className="text-xl font-bold tracking-tight text-[#1E262C] focus:outline-none">Video library</h2>
          </div>
          <span className="glass-subcard rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#1E262C]">{videos.length} videos</span>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-[#455A64]">Loading videos…</p>
        ) : videos.length === 0 ? (
          <div className="glass-card border-dashed p-12 text-center text-sm text-[#455A64]">
            <Film size={24} className="mx-auto mb-3 text-[#455A64]" />
            No videos uploaded yet.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {videos.map((video) => (
              <article key={video.id} className="glass-card group overflow-hidden transition duration-200 hover:-translate-y-0.5">
                {previews[video.id] ? (
                  <video
                    controls
                    preload="metadata"
                    src={previews[video.id]}
                    className="aspect-video w-full bg-black object-contain"
                  />
                ) : (
                  <div className="flex aspect-video items-center justify-center bg-gradient-to-br from-[#1E262C] to-[#34444E] text-[#7FFFD4]/80">
                    <Film size={32} strokeWidth={1.6} />
                  </div>
                )}
                <div className="space-y-3.5 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold leading-snug text-[#1E262C]">{video.title}</h3>
                      <p className="mt-1.5 text-xs capitalize text-[#455A64]">
                        {video.category} · {video.mime_type}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      video.deletion_pending
                        ? "bg-red-50/80 text-red-800 ring-1 ring-inset ring-red-200"
                        : video.published
                            ? "border border-[#7FFFD4]/70 bg-white/50 text-[#1E262C]"
                            : "bg-amber-50/80 text-amber-800 ring-1 ring-inset ring-amber-200"
                    }`}>
                      {video.deletion_pending
                        ? "Deletion pending"
                        : video.published
                          ? "Published"
                          : "Draft"}
                    </span>
                  </div>
                  {video.caption && <p className="text-sm text-[#455A64]">{video.caption}</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy || video.deletion_pending}
                      onClick={() => void updatePublished(video)}
                      className="glass-pill-secondary inline-flex min-h-10 items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E262C] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {video.published ? <X size={14} /> : <Check size={14} />}
                      {video.published ? "Unpublish" : "Publish"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(event) => {
                        deleteTriggerRef.current = event.currentTarget;
                        setPendingDeletion(video);
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-red-300/60 bg-red-50/75 px-3.5 py-2 text-xs font-semibold text-red-700 backdrop-blur-sm transition hover:bg-red-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 size={14} /> {video.deletion_pending ? "Retry deletion" : "Delete"}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      {pendingDeletion && (
        <KoraDeleteVideoDialog
          title={pendingDeletion.title}
          isRetry={pendingDeletion.deletion_pending}
          busy={busy}
          onCancel={() => closeDeleteDialog()}
          onConfirm={() => void removeVideo()}
        />
      )}
    </section>
  );
}
