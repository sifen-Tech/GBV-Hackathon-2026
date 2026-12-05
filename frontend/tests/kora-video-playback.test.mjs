import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const videoStageSource = readFileSync(
  new URL("../src/components/feed/VideoStage.tsx", import.meta.url),
  "utf8",
);

let vite;
let VideoStage;
let koraVideoApi;
let videoPlayback;

test.before(async () => {
  vite = await createServer({
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
  });
  ({ default: VideoStage } = await vite.ssrLoadModule(
    "/src/components/feed/VideoStage.tsx",
  ));
  koraVideoApi = await vite.ssrLoadModule("/src/api/koraVideoApi.ts");
  videoPlayback = await vite.ssrLoadModule(
    "/src/components/feed/videoPlayback.ts",
  );
});

test.after(async () => {
  await vite?.close();
});

test("classifyVideoPlayError does not treat autoplay or abort rejections as fatal media errors", () => {
  assert.equal(
    videoPlayback.classifyVideoPlayError(new DOMException("Aborted", "AbortError")),
    "ignore",
  );
  assert.equal(
    videoPlayback.classifyVideoPlayError(
      new DOMException("Autoplay blocked", "NotAllowedError"),
    ),
    "pause",
  );
  assert.equal(
    videoPlayback.classifyVideoPlayError(
      new DOMException("Unsupported source", "NotSupportedError"),
    ),
    "fail",
  );
  assert.equal(videoPlayback.classifyVideoPlayError(new Error("Unknown")), "fail");
});

test("getPublicKoraVideoUrl handles Cloudinary HTTPS, legacy relative, and empty URLs safely", () => {
  const cloudinaryUrl =
    "https://res.cloudinary.com/demo/video/upload/v1/kora-videos/clip.mp4";
  assert.equal(koraVideoApi.getPublicKoraVideoUrl(cloudinaryUrl), cloudinaryUrl);
  assert.match(
    koraVideoApi.getPublicKoraVideoUrl("/api/kora/videos/vid-1/stream"),
    /\/api\/kora\/videos\/vid-1\/stream$/,
  );
  assert.equal(koraVideoApi.getPublicKoraVideoUrl("   "), "");
});

test("VideoStage renders Cloudinary video source cleanly for active and inactive clips", () => {
  const cloudinaryUrl =
    "https://res.cloudinary.com/demo/video/upload/v1/kora-videos/clip.mp4";
  const baseVideo = {
    id: "vid-cloud-1",
    category: "education",
    title: "Cloudinary Clip",
    caption: "Test clip",
    hashtags: ["education"],
    audioTitle: "Kora video",
    durationSec: 30,
    sceneLines: ["Cloudinary Clip", "Test clip"],
    gradientFrom: "#15193B",
    gradientVia: "#3730A3",
    gradientTo: "#0B0D18",
    accentColor: "#22D3EE",
    videoUrl: cloudinaryUrl,
    likesCount: 0,
    sharesCount: 0,
    bookmarksCount: 0,
    viewsCount: 0,
  };

  const activeMarkup = renderToStaticMarkup(
    createElement(VideoStage, {
      video: baseVideo,
      isActive: true,
      isMuted: true,
      isLiked: false,
      onToggleMute: () => {},
      onDoubleTapLike: () => {},
    }),
  );

  assert.match(activeMarkup, new RegExp(`src="${cloudinaryUrl}"`));
  assert.match(activeMarkup, /preload="auto"/);
  assert.doesNotMatch(activeMarkup, /crossorigin/i);
  assert.doesNotMatch(activeMarkup, /This video could not be played/);

  const inactiveMarkup = renderToStaticMarkup(
    createElement(VideoStage, {
      video: baseVideo,
      isActive: false,
      isMuted: true,
      isLiked: false,
      onToggleMute: () => {},
      onDoubleTapLike: () => {},
    }),
  );

  assert.match(inactiveMarkup, /preload="metadata"/);
  assert.match(videoStageSource, /classifyVideoPlayError/);
  assert.match(videoStageSource, /key=\{`\$\{video\.id\}-\$\{retryCount\}`\}/);
});
