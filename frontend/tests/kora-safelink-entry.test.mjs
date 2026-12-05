import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const feedSource = readFileSync(
  new URL("../src/pages/PublicFeedPage.tsx", import.meta.url),
  "utf8",
);
const railSource = readFileSync(
  new URL("../src/components/feed/VideoActionRail.tsx", import.meta.url),
  "utf8",
);
const welcomeSource = readFileSync(
  new URL("../src/pages/SafeLinkWelcomePage.tsx", import.meta.url),
  "utf8",
);

class MemoryStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }
  get length() {
    return this.map.size;
  }
  key(index) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

let vite;
let VideoActionRail;
let SafeLinkWelcomePage;

test.before(async () => {
  const initialStorage = globalThis.localStorage;
  globalThis.localStorage = new MemoryStorage();
  vite = await createServer({
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
  });
  await vite.ssrLoadModule("/src/i18n/index.ts");
  ({ default: VideoActionRail } = await vite.ssrLoadModule(
    "/src/components/feed/VideoActionRail.tsx",
  ));
  ({ default: SafeLinkWelcomePage } = await vite.ssrLoadModule(
    "/src/pages/SafeLinkWelcomePage.tsx",
  ));
  globalThis.localStorage = initialStorage;
});

test.after(async () => {
  await vite?.close();
});

test("VideoActionRail includes a three-dot menu trigger while preserving Like and Share", () => {
  const markup = renderToStaticMarkup(
    createElement(VideoActionRail, {
      video: {
        id: "video-1",
        title: "Test video",
        caption: "Test caption",
        hashtags: [],
        category: "education",
        audioTitle: "Kora audio",
        durationSec: 30,
        sceneLines: [],
        gradientFrom: "#111",
        gradientVia: "#222",
        gradientTo: "#333",
        accentColor: "#444",
        likesCount: 12,
        sharesCount: 4,
        bookmarksCount: 2,
        viewsCount: 100,
      },
      isLiked: false,
      isSaved: false,
      isActive: true,
      onToggleLike: () => {},
      onToggleSave: () => {},
      onOpenShare: () => {},
      onOpenSafeLink: () => {},
    }),
  );

  assert.match(markup, /aria-label="Like video"/);
  assert.match(markup, /aria-label="Bookmark video"/);
  assert.match(markup, /aria-label="Share video"/);
  assert.match(markup, /aria-label="More video actions"/);
  assert.match(markup, /aria-haspopup="menu"/);
  assert.match(markup, /aria-expanded="false"/);
  assert.doesNotMatch(markup, /comment|upload|creator/i);
});

test("three-dot video action menu contains SafeLink and navigates without sensitive URL data", () => {
  assert.match(railSource, /role="menu"/);
  assert.match(railSource, /role="menuitem"[\s\S]*onOpenSafeLink\?\.\(\)[\s\S]*<span>SafeLink<\/span>/);
  assert.match(railSource, /event\.key === "Escape"/);
  assert.match(railSource, /mousedown/);

  assert.match(
    feedSource,
    /const handleOpenSafeLink = useCallback\(\(\) => \{\s*navigate\("\/safelink"\);\s*\}, \[navigate\]\);/,
  );
  assert.match(feedSource, /onOpenSafeLink=\{handleOpenSafeLink\}/);
  assert.doesNotMatch(feedSource, /CreateClipModal/);
  assert.doesNotMatch(feedSource, /navigate\(`\/safelink\?/);
});

test("SafeLink intermediate welcome route is public and works for unauthenticated users", () => {
  assert.match(appSource, /<Route path="\/safelink" element={<SafeLinkWelcomePage \/>} \/>/);
  assert.doesNotMatch(
    welcomeSource,
    /\bfetch\s*\(|axios|createSession|submitUrgentReport|requestAdvisor/i,
  );

  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = new MemoryStorage();

  try {
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/safelink"] },
        createElement(SafeLinkWelcomePage),
      ),
    );

    assert.match(markup, /Welcome to SafeLink/);
    assert.match(markup, /href="\/awareness"/);
    assert.match(markup, /Explore awareness resources/);
    assert.match(markup, /href="\/support"/);
    assert.match(markup, /Continue to support services/);
    assert.match(markup, /href="\/"/);
    assert.match(markup, /Return to Kora/);
    assert.doesNotMatch(markup, /href="\/user\/dashboard"/);
  } finally {
    globalThis.localStorage = previousStorage;
  }
});

test("SafeLink intermediate welcome page adapts support link for authenticated survivor sessions without exposing sensitive data", () => {
  const previousStorage = globalThis.localStorage;

  try {
    globalThis.localStorage = new MemoryStorage({
      safelink_auth_token: "token-123",
      safelink_auth_role: "survivor",
      safelink_session: JSON.stringify({
        safelink_id: "SL123456",
        language: "en",
        created_at: "2026-01-01T00:00:00.000Z",
      }),
    });

    const survivorMarkup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/safelink"] },
        createElement(SafeLinkWelcomePage),
      ),
    );

    assert.match(survivorMarkup, /href="\/awareness"/);
    assert.match(survivorMarkup, /href="\/user\/dashboard"/);
    assert.match(survivorMarkup, /href="\/"/);
    assert.doesNotMatch(survivorMarkup, /SL123456|token-123/);

    globalThis.localStorage = new MemoryStorage({
      safelink_auth_token: "advisor-token",
      safelink_auth_role: "advisor",
    });

    const advisorMarkup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/safelink"] },
        createElement(SafeLinkWelcomePage),
      ),
    );

    assert.match(advisorMarkup, /href="\/support"/);
    assert.doesNotMatch(advisorMarkup, /href="\/user\/dashboard"/);
  } finally {
    globalThis.localStorage = previousStorage;
  }
});
