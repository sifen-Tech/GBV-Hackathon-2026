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
    <section className="min-h-screen bg-[radial-gradient(ellipse_at_top_right,_rgba(231,241,227,0.72),_transparent_38%),linear-gradient(180deg,_#F7FAF5_0%,_#F2F6F0_100%)] px-4 py-7 text-[#173B28] sm:px-6 sm:py-10 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex items-center gap-4 sm:mb-10">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E7F1E3] to-[#D6E8D0] text-[#176B3A] shadow-sm ring-1 ring-inset ring-[#CFE0C9]">
            <Film size={23} />
          </span>
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#73907B]">Video management</p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Kora videos</h1>
            <p className="mt-1 text-sm text-[#718575] sm:text-[15px]">
              Upload, review, and publish videos for the public Kora feed.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" aria-live="assertive" className="mb-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-white px-4 py-3.5 text-sm text-red-800 shadow-sm">
            <CircleAlert size={18} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div role="status" aria-live="polite" className="mb-5 flex items-start gap-3 rounded-2xl border border-green-200 bg-white px-4 py-3.5 text-sm text-green-800 shadow-sm">
            <CircleCheck size={18} className="mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <form
          onSubmit={handleUpload}
          className="mb-10 grid gap-5 rounded-3xl border border-[#DCE9D8] bg-white/90 p-5 shadow-[0_12px_36px_rgba(23,59,40,0.06)] sm:grid-cols-2 sm:p-7"
        >
          <div className="sm:col-span-2">
            <h2 className="text-lg font-bold tracking-tight">Upload a draft</h2>
            <p className="mt-1 text-sm text-[#718575]">Add a clip to the library, then review it before publishing.</p>
          </div>
          <label className="text-sm font-semibold text-[#365541]">
            Video file (MP4 or WebM, max 100 MB)
            <input
              required
              type="file"
              accept="video/mp4,video/webm,.mp4,.webm"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="mt-2 block min-h-11 w-full rounded-xl border border-[#DCE9D8] bg-[#FBFCFA] p-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#E7F1E3] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#176B3A] focus:border-[#75A27A] focus:outline-none focus:ring-2 focus:ring-[#176B3A]/10"
            />
          </label>
          <label className="text-sm font-semibold text-[#365541]">
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="mt-2 block min-h-11 w-full rounded-xl border border-[#DCE9D8] bg-[#FBFCFA] px-3 py-2.5 text-sm focus:border-[#75A27A] focus:outline-none focus:ring-2 focus:ring-[#176B3A]/10"
            >
              {categories.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-[#365541]">
            Title
            <input
              required
              maxLength={80}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-2 block min-h-11 w-full rounded-xl border border-[#DCE9D8] bg-[#FBFCFA] px-3 py-2.5 text-sm focus:border-[#75A27A] focus:outline-none focus:ring-2 focus:ring-[#176B3A]/10"
            />
          </label>
          <label className="text-sm font-semibold text-[#365541]">
            Caption (optional)
            <textarea
              maxLength={500}
              rows={2}
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              className="mt-2 block w-full resize-y rounded-xl border border-[#DCE9D8] bg-[#FBFCFA] px-3 py-2.5 text-sm focus:border-[#75A27A] focus:outline-none focus:ring-2 focus:ring-[#176B3A]/10"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy || !file || !title.trim()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#176B3A] px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#176B3A]/15 transition hover:bg-[#12572F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B3A] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <LoaderCircle size={17} className="animate-spin" /> : <Upload size={17} />}
              Upload for review
            </button>
          </div>
        </form>

        <div className="mb-5 flex items-end justify-between">
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#73907B]">Manage content</p>
            <h2 ref={videoLibraryHeadingRef} tabIndex={-1} className="text-xl font-bold tracking-tight focus:outline-none">Video library</h2>
          </div>
          <span className="rounded-full border border-[#DCE9D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#55705D]">{videos.length} videos</span>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-[#718575]">Loading videos…</p>
        ) : videos.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#C7D8C3] bg-white/75 p-12 text-center text-sm text-[#718575]">
            <Film size={24} className="mx-auto mb-3 text-[#8CA392]" />
            No videos uploaded yet.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {videos.map((video) => (
              <article key={video.id} className="group overflow-hidden rounded-3xl border border-[#DCE9D8] bg-white shadow-[0_8px_24px_rgba(23,59,40,0.05)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_34px_rgba(23,59,40,0.1)]">
                {previews[video.id] ? (
                  <video
                    controls
                    preload="metadata"
                    src={previews[video.id]}
                    className="aspect-video w-full bg-black object-contain"
                  />
                ) : (
                  <div className="flex aspect-video items-center justify-center bg-gradient-to-br from-[#173B28] to-[#28563B] text-white/70">
                    <Film size={32} strokeWidth={1.6} />
                  </div>
                )}
                <div className="space-y-3.5 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold leading-snug text-[#213C2A]">{video.title}</h3>
                      <p className="mt-1.5 text-xs capitalize text-[#718575]">
                        {video.category} · {video.mime_type}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      video.deletion_pending
                        ? "bg-red-50 text-red-800 ring-1 ring-inset ring-red-100"
                        : video.published
                            ? "bg-green-50 text-green-800 ring-1 ring-inset ring-green-100"
                            : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-100"
                    }`}>
                      {video.deletion_pending
                        ? "Deletion pending"
                        : video.published
                          ? "Published"
                          : "Draft"}
                    </span>
                  </div>
                  {video.caption && <p className="text-sm text-[#55705D]">{video.caption}</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy || video.deletion_pending}
                      onClick={() => void updatePublished(video)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#E7F1E3] px-3.5 py-2 text-xs font-semibold text-[#176B3A] transition hover:bg-[#D9EAD4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B3A] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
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
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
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
