import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const navSource = readFileSync(
  new URL("../src/components/feed/FeedNav.tsx", import.meta.url),
  "utf8",
);
const feedSource = readFileSync(
  new URL("../src/pages/PublicFeedPage.tsx", import.meta.url),
  "utf8",
);
const continueSource = readFileSync(
  new URL("../src/pages/ContinuePage.tsx", import.meta.url),
  "utf8",
);
const apiConfigSource = readFileSync(
  new URL("../src/api/apiConfig.ts", import.meta.url),
  "utf8",
);

test("Kora user profile routes, navigation, and profile state are removed", () => {
  assert.doesNotMatch(appSource, /<Route\s+path=["']\/profile["']/);
  assert.doesNotMatch(appSource, /initialBottomTab=["']profile["']/);
  assert.doesNotMatch(navSource, /onSelectBottomTab\(["']profile["']\)/);
  assert.doesNotMatch(navSource, /<span>\s*Profile\s*<\/span>/);
  assert.doesNotMatch(feedSource, /ProfileView|CurrentSocialProfile|INITIAL_USER_PROFILE/);
  assert.doesNotMatch(feedSource, /activeBottomTab\s*===\s*["']profile["']/);
});

test("SafeLink and administrator routes remain registered", () => {
  assert.match(appSource, /path=["']\/support["']/);
  assert.match(appSource, /path=["']\/create["']/);
  assert.match(appSource, /path=["']\/login["']/);
  assert.match(appSource, /path=["']\/user\/profile["']/);
  assert.match(appSource, /path=["']\/user\/dashboard\/chat["']/);
  assert.match(appSource, /path=["']\/advisor["']/);
  assert.match(appSource, /path=["']\/admin["']/);
  assert.match(appSource, /AdminProtectedRoute/);
  assert.match(appSource, /path="\*"\s+element={<Navigate to="\/" replace \/>}/);
});

test("the intermediate route is neutral and does not create a session", () => {
  assert.match(appSource, /path=["']\/continue["']/);
  const visibleSource = continueSource.replace(/to=["']\/support["']/, "");
  assert.doesNotMatch(visibleSource, /SafeLink|survivor|GBV|Personal Space|support/i);
  assert.match(continueSource, /to=["']\/support["']/);
  assert.match(continueSource, /sequenceComplete/);
  assert.match(continueSource, /<Navigate to="\/" replace \/>/);
  assert.doesNotMatch(continueSource, /\bfetch\s*\(|axios|createSession/i);
  assert.match(apiConfigSource, /https:\/\/gbv-hackathon-2026-wqi0\.onrender\.com/);
  assert.match(apiConfigSource, /apiUrl\.protocol !== "https:"/);
});
