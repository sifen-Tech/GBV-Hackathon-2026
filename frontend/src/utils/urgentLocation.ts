export interface CapturedGpsLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export type GeolocationFailureReason =
  | "unsupported"
  | "permission_denied"
  | "position_unavailable"
  | "timeout"
  | "invalid";

export type OneTimeGpsResult =
  | { ok: true; location: CapturedGpsLocation }
  | { ok: false; reason: GeolocationFailureReason };

export interface GeolocationLike {
  getCurrentPosition: (
    successCallback: PositionCallback,
    errorCallback?: PositionErrorCallback | null,
    options?: PositionOptions,
  ) => void;
}

export function isValidGpsCoordinates(
  latitude: number,
  longitude: number,
  accuracy: number,
  timestamp: number,
): boolean {
  return (
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180 &&
    Number.isFinite(accuracy) &&
    accuracy >= 0 &&
    Number.isFinite(timestamp) &&
    timestamp > 0
  );
}

/**
 * Captures a single, one-time GPS reading using getCurrentPosition.
 * Never starts watchPosition or continuous background tracking.
 */
export function captureOneTimeGpsLocation(
  geolocation: GeolocationLike | undefined =
    typeof navigator !== "undefined" ? navigator.geolocation : undefined,
): Promise<OneTimeGpsResult> {
  if (!geolocation || typeof geolocation.getCurrentPosition !== "function") {
    return Promise.resolve({ ok: false, reason: "unsupported" });
  }

  return new Promise<OneTimeGpsResult>((resolve) => {
    geolocation.getCurrentPosition(
      (position) => {
        const latitude = position?.coords?.latitude;
        const longitude = position?.coords?.longitude;
        const accuracy = position?.coords?.accuracy ?? 0;
        const timestamp =
          typeof position?.timestamp === "number" && position.timestamp > 0
            ? position.timestamp
            : Date.now();

        if (!isValidGpsCoordinates(latitude, longitude, accuracy, timestamp)) {
          resolve({ ok: false, reason: "invalid" });
          return;
        }

        resolve({
          ok: true,
          location: {
            latitude,
            longitude,
            accuracy,
            timestamp,
          },
        });
      },
      (error) => {
        if (error?.code === 1) {
          resolve({ ok: false, reason: "permission_denied" });
          return;
        }
        if (error?.code === 3) {
          resolve({ ok: false, reason: "timeout" });
          return;
        }
        resolve({ ok: false, reason: "position_unavailable" });
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 0,
      },
    );
  });
}
