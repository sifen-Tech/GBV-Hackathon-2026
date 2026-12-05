import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let vite;
let VideoActionRail;

test.before(async () => {
  vite = await createServer({
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
  });
  ({ default: VideoActionRail } = await vite.ssrLoadModule(
    "/src/components/feed/VideoActionRail.tsx",
  ));
});

test.after(async () => {
  await vite?.close();
});

test("video like and share actions remain without creator controls", () => {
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
        likesCount: 10,
        sharesCount: 3,
        bookmarksCount: 1,
        viewsCount: 100,
      },
      isLiked: false,
      isSaved: false,
      onToggleLike: () => {},
      onToggleSave: () => {},
      onOpenShare: () => {},
    }),
  );

  assert.match(markup, /aria-label="Like video"/);
  assert.match(markup, /aria-label="Share video"/);
  assert.doesNotMatch(markup, /comment/i);
  assert.doesNotMatch(markup, /Follow .*profile|View .* profile|creator/i);
});
