import { API_BASE_URL } from "./apiConfig";

const API_ROOT = API_BASE_URL;
const VIDEO_API = `${API_ROOT}/api/kora/videos`;

export interface PublishedKoraVideo {
  id: string;
  title: string;
  caption: string;
  category: "food" | "travel" | "comedy" | "education" | "sports" | "fashion" | "daily";
  videoUrl: string;
  created_at: string;
}

export interface AdminKoraVideo extends Omit<PublishedKoraVideo, "videoUrl"> {
  mime_type: string;
  published: boolean;
  deletion_pending: boolean;
  updated_at: string;
  previewUrl: string;
}

async function responseJson<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.message || "Video request failed.");
  }
  return body as T;
}

export async function getPublishedKoraVideos(): Promise<PublishedKoraVideo[]> {
  const response = await fetch(`${VIDEO_API}/published`);
  const body = await responseJson<{ videos: PublishedKoraVideo[] }>(response);
  return body.videos;
}

function adminHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export async function getAdminKoraVideos(
  token: string,
): Promise<AdminKoraVideo[]> {
  const response = await fetch(VIDEO_API, { headers: adminHeaders(token) });
  const body = await responseJson<{ videos: AdminKoraVideo[] }>(response);
  return body.videos;
}

export async function uploadAdminKoraVideo(
  token: string,
  input: { file: File; title: string; caption: string; category: string },
): Promise<void> {
  const form = new FormData();
  form.append("video", input.file);
  form.append("title", input.title);
  form.append("caption", input.caption);
  form.append("category", input.category);
  const response = await fetch(VIDEO_API, {
    method: "POST",
    headers: adminHeaders(token),
    body: form,
  });
  await responseJson(response);
}

export async function setAdminKoraVideoPublished(
  token: string,
  id: string,
  published: boolean,
): Promise<void> {
  const response = await fetch(`${VIDEO_API}/${encodeURIComponent(id)}/publish`, {
    method: "PATCH",
    headers: { ...adminHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ published }),
  });
  await responseJson(response);
}

export async function deleteAdminKoraVideo(
  token: string,
  id: string,
): Promise<void> {
  const response = await fetch(`${VIDEO_API}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: adminHeaders(token),
  });
  await responseJson(response);
}

export function isExternalHttpsUrl(url: string): boolean {
  return /^https:\/\//i.test(url.trim());
}

export async function getAdminKoraVideoPreview(
  token: string,
  relativeUrl: string,
): Promise<Blob> {
  if (isExternalHttpsUrl(relativeUrl)) {
    throw new Error("External HTTPS video previews do not require authenticated fetching.");
  }
  const response = await fetch(new URL(relativeUrl, API_ROOT), {
    headers: adminHeaders(token),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || "Failed to load video preview.");
  }
  return response.blob();
}

export function getPublicKoraVideoUrl(videoUrl: string): string {
  const trimmed = videoUrl.trim();
  if (!trimmed) {
    return "";
  }
  if (isExternalHttpsUrl(trimmed)) {
    return trimmed;
  }
  return new URL(trimmed, API_ROOT).toString();
}
