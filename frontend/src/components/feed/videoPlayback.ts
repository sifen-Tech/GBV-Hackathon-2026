export type PlayFailureAction = "ignore" | "pause" | "fail";

/**
 * Distinguishes browser autoplay/interruption rejections from actual media errors
 * so valid remote Cloudinary videos are not hidden behind a false failure overlay.
 */
export function classifyVideoPlayError(error: unknown): PlayFailureAction {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";

  if (name === "AbortError") {
    return "ignore";
  }
  if (name === "NotAllowedError") {
    return "pause";
  }
  return "fail";
}
