export interface VideoAudioElement {
  muted: boolean;
  pause: () => void;
}

export function syncVideoAudio(
  element: VideoAudioElement,
  isActive: boolean,
  isMuted: boolean,
): void {
  element.muted = !isActive || isMuted;
  if (!isActive) {
    element.pause();
  }
}

export function toggleVideoAudio(
  element: VideoAudioElement,
  isActive: boolean,
  isMuted: boolean,
  onToggleMute: () => void,
): void {
  if (!isActive) return;

  element.muted = !isMuted;
  onToggleMute();
}
