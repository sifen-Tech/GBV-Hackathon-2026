import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const urgentPageSource = readFileSync(
  new URL("../src/pages/reports/UrgentReportPage.tsx", import.meta.url),
  "utf8",
);
const reviewerDetailSource = readFileSync(
  new URL("../src/pages/ReviewerReportDetailPage.tsx", import.meta.url),
  "utf8",
);
const survivorDetailSource = readFileSync(
  new URL("../src/pages/reports/ReportDetailPage.tsx", import.meta.url),
  "utf8",
);
const publicFeedSource = readFileSync(
  new URL("../src/pages/PublicFeedPage.tsx", import.meta.url),
  "utf8",
);
const userProfileSource = readFileSync(
  new URL("../src/pages/UserProfile.tsx", import.meta.url),
  "utf8",
);

let vite;
let urgentLocation;
let ResponderLocationMap;

test.before(async () => {
  vite = await createServer({
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
  });
  await vite.ssrLoadModule("/src/i18n/index.ts");
  urgentLocation = await vite.ssrLoadModule("/src/utils/urgentLocation.ts");
  ({ default: ResponderLocationMap } = await vite.ssrLoadModule(
    "/src/components/reports/ResponderLocationMap.tsx",
  ));
});

test.after(async () => {
  await vite?.close();
});

test("captureOneTimeGpsLocation uses one-shot getCurrentPosition and handles denial/unavailability", async () => {
  let getCalls = 0;
  let capturedOptions = null;

  const successResult = await urgentLocation.captureOneTimeGpsLocation({
    getCurrentPosition(success, _error, options) {
      getCalls += 1;
      capturedOptions = options;
      success({
        coords: {
          latitude: 9.019194,
          longitude: 38.752464,
          accuracy: 16,
        },
        timestamp: 1733390000000,
      });
    },
  });

  assert.equal(getCalls, 1);
  assert.deepEqual(capturedOptions, {
    enableHighAccuracy: true,
    timeout: 8000,
    maximumAge: 0,
  });
  assert.deepEqual(successResult, {
    ok: true,
    location: {
      latitude: 9.019194,
      longitude: 38.752464,
      accuracy: 16,
      timestamp: 1733390000000,
    },
  });

  const deniedResult = await urgentLocation.captureOneTimeGpsLocation({
    getCurrentPosition(_success, error) {
      error({ code: 1 });
    },
  });
  assert.deepEqual(deniedResult, { ok: false, reason: "permission_denied" });

  const timeoutResult = await urgentLocation.captureOneTimeGpsLocation({
    getCurrentPosition(_success, error) {
      error({ code: 3 });
    },
  });
  assert.deepEqual(timeoutResult, { ok: false, reason: "timeout" });

  const unsupportedResult = await urgentLocation.captureOneTimeGpsLocation(undefined);
  assert.deepEqual(unsupportedResult, { ok: false, reason: "unsupported" });
});

test("ResponderLocationMap renders interactive map controls and metadata for valid coordinates", () => {
  const markup = renderToStaticMarkup(
    createElement(ResponderLocationMap, {
      gpsLocation: {
        latitude: 9.019194,
        longitude: 38.752464,
        accuracy: 24,
        timestamp: "2026-12-05T10:00:00.000Z",
      },
      locationText: "Bole Medhanialem",
    }),
  );

  assert.match(markup, /One-Time Urgent GPS Location/);
  assert.match(markup, /Authorized Responder Only/);
  assert.match(markup, /9\.019194, 38\.752464/);
  assert.match(markup, /±24 m/);
  assert.match(markup, /Bole Medhanialem/);
  assert.match(markup, /aria-label="Zoom in map"/);
  assert.match(markup, /aria-label="Zoom out map"/);
  assert.match(markup, /aria-label="Recenter map"/);
  assert.match(markup, /https:\/\/www\.openstreetmap\.org\/export\/embed\.html/);
  assert.match(markup, /<iframe[^>]+title="Reported urgent GPS location map"/);

  const invalidMarkup = renderToStaticMarkup(
    createElement(ResponderLocationMap, {
      gpsLocation: {
        latitude: 999,
        longitude: 38.752464,
        accuracy: 24,
        timestamp: "2026-12-05T10:00:00.000Z",
      },
    }),
  );
  assert.equal(invalidMarkup, "");
});

test("one-time GPS is requested only on urgent submit with consent and never exposed outside responder interface", () => {
  assert.doesNotMatch(urgentPageSource, /watchPosition/);
  assert.match(urgentPageSource, /if\s*\(shareGpsConsent\)\s*\{[\s\S]*captureOneTimeGpsLocation\(\)/);
  assert.match(urgentPageSource, /Allow one-time GPS location access when I submit this urgent report/);

  assert.match(reviewerDetailSource, /ResponderLocationMap/);
  assert.doesNotMatch(survivorDetailSource, /ResponderLocationMap|gps_location/);
  assert.doesNotMatch(publicFeedSource, /ResponderLocationMap|geolocation|gps_location/);
  assert.doesNotMatch(userProfileSource, /ResponderLocationMap|geolocation|gps_location/);
});
