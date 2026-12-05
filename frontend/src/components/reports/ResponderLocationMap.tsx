import { useState } from "react";
import {
  Crosshair,
  ExternalLink,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";

interface ResponderLocationMapProps {
  gpsLocation: {
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: string;
  };
  locationText?: string;
}

const DEFAULT_DELTA = 0.005;
const MIN_DELTA = 0.00125;
const MAX_DELTA = 0.08;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function deltaToZoom(delta: number): number {
  if (delta <= 0.0015) return 17;
  if (delta <= 0.003) return 16;
  if (delta <= 0.006) return 15;
  if (delta <= 0.012) return 14;
  if (delta <= 0.025) return 13;
  return 12;
}

export default function ResponderLocationMap({
  gpsLocation,
  locationText,
}: ResponderLocationMapProps) {
  const { t } = useTranslation();
  const [delta, setDelta] = useState(DEFAULT_DELTA);

  const { latitude, longitude, accuracy, timestamp } = gpsLocation;
  const hasValidCoords =
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;

  if (!hasValidCoords) {
    return null;
  }

  const minLon = clamp(longitude - delta, -180, 180).toFixed(6);
  const minLat = clamp(latitude - delta, -90, 90).toFixed(6);
  const maxLon = clamp(longitude + delta, -180, 180).toFixed(6);
  const maxLat = clamp(latitude + delta, -90, 90).toFixed(6);
  const latStr = latitude.toFixed(6);
  const lonStr = longitude.toFixed(6);
  const zoom = deltaToZoom(delta);

  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    `${minLon},${minLat},${maxLon},${maxLat}`,
  )}&layer=mapnik&marker=${encodeURIComponent(`${latStr},${lonStr}`)}`;

  const externalMapUrl = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(
    latStr,
  )}&mlon=${encodeURIComponent(lonStr)}#map=${zoom}/${encodeURIComponent(
    latStr,
  )}/${encodeURIComponent(lonStr)}`;

  const formattedAccuracy = Number.isFinite(accuracy)
    ? `±${Math.round(accuracy)} m`
    : "—";
  const parsedTime = new Date(timestamp);
  const formattedTime = Number.isNaN(parsedTime.getTime())
    ? "—"
    : parsedTime.toLocaleString();

  return (
    <section
      aria-labelledby="responder-gps-map-title"
      className="rounded-3xl border border-[#BBD8C0] bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin size={18} className="text-[#176B3A]" aria-hidden="true" />
          <h2
            id="responder-gps-map-title"
            className="text-base font-bold text-[#173B28]"
          >
            {t("report.reviewer.gpsMapTitle", {
              defaultValue: "One-Time Urgent GPS Location",
            })}
          </h2>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F1E3] px-3 py-1 text-[11px] font-semibold text-[#176B3A]">
          <ShieldCheck size={13} aria-hidden="true" />
          {t("report.reviewer.responderOnlyBadge", {
            defaultValue: "Authorized Responder Only",
          })}
        </span>
      </div>

      <div className="mt-4 grid gap-3 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4 text-xs sm:grid-cols-3">
        <div>
          <p className="font-semibold uppercase text-[#607568]">
            {t("report.reviewer.gpsCoordinates", { defaultValue: "Coordinates" })}
          </p>
          <p className="mt-1 font-mono text-sm font-semibold text-[#173B28]">
            {latStr}, {lonStr}
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[#607568]">
            {t("report.reviewer.gpsAccuracy", { defaultValue: "Accuracy" })}
          </p>
          <p className="mt-1 font-mono text-sm font-semibold text-[#173B28]">
            {formattedAccuracy}
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase text-[#607568]">
            {t("report.reviewer.gpsCapturedAt", { defaultValue: "Captured at" })}
          </p>
          <p className="mt-1 text-sm font-medium text-[#173B28]">
            {formattedTime}
          </p>
        </div>
      </div>

      {locationText && (
        <p className="mt-3 text-xs text-[#607568]">
          <span className="font-semibold text-[#173B28]">
            {t("report.reviewer.manualLocationNote", {
              defaultValue: "Reporter location note:",
            })}{" "}
          </span>
          {locationText}
        </p>
      )}

      <div className="mt-4 overflow-hidden rounded-2xl border border-[#DCE8D9] bg-[#F4F7F2]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE8D9] bg-white px-3 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setDelta((prev) => Math.max(MIN_DELTA, prev / 2))
              }
              disabled={delta <= MIN_DELTA}
              aria-label="Zoom in map"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] text-[#173B28] transition hover:bg-[#E7F1E3] disabled:opacity-40"
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              onClick={() =>
                setDelta((prev) => Math.min(MAX_DELTA, prev * 2))
              }
              disabled={delta >= MAX_DELTA}
              aria-label="Zoom out map"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] text-[#173B28] transition hover:bg-[#E7F1E3] disabled:opacity-40"
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              onClick={() => setDelta(DEFAULT_DELTA)}
              aria-label="Recenter map"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-2.5 text-xs font-semibold text-[#173B28] transition hover:bg-[#E7F1E3]"
            >
              <Crosshair size={13} />
              <span>Recenter</span>
            </button>
          </div>

          <a
            href={externalMapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
          >
            <span>Open in OpenStreetMap</span>
            <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>

        <iframe
          title="Reported urgent GPS location map"
          src={embedUrl}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-64 w-full border-0 sm:h-72"
        />
      </div>
    </section>
  );
}
