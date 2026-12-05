import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createServer } from "vite";

const adminKoraVideosSource = readFileSync(
  new URL("../src/pages/admin/AdminKoraVideos.tsx", import.meta.url),
  "utf8",
);

let vite;
let koraVideoApi;

test.before(async () => {
  vite = await createServer({
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
  });
  koraVideoApi = await vite.ssrLoadModule("/src/api/koraVideoApi.ts");
});

test.after(async () => {
  await vite?.close();
});

test("getPublicKoraVideoUrl supports both Cloudinary HTTPS URLs and legacy relative URLs", () => {
  const cloudinaryUrl =
    "https://res.cloudinary.com/demo/video/upload/v1/kora-videos/sample.mp4";
  assert.equal(koraVideoApi.isExternalHttpsUrl(cloudinaryUrl), true);
  assert.equal(koraVideoApi.getPublicKoraVideoUrl(cloudinaryUrl), cloudinaryUrl);

  const legacyPath = "/api/kora/videos/abc123/stream";
  assert.equal(koraVideoApi.isExternalHttpsUrl(legacyPath), false);
  assert.match(
    koraVideoApi.getPublicKoraVideoUrl(legacyPath),
    /\/api\/kora\/videos\/abc123\/stream$/,
  );
});

test("getAdminKoraVideoPreview refuses to send admin auth headers to external HTTPS URLs", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  let capturedHeaders = null;

  globalThis.fetch = async (_input, init) => {
    fetchCalled = true;
    capturedHeaders = init?.headers ?? null;
    return new Response(new Blob(["video"]), { status: 200 });
  };

  try {
    await assert.rejects(
      koraVideoApi.getAdminKoraVideoPreview(
        "secret-admin-jwt",
        "https://res.cloudinary.com/demo/video/upload/v1/kora-videos/sample.mp4",
      ),
      /External HTTPS video previews do not require authenticated fetching/,
    );
    assert.equal(fetchCalled, false);

    await koraVideoApi.getAdminKoraVideoPreview(
      "secret-admin-jwt",
      "/api/kora/videos/abc123/preview",
    );
    assert.equal(fetchCalled, true);
    assert.deepEqual(capturedHeaders, { Authorization: "Bearer secret-admin-jwt" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AdminKoraVideos uses direct HTTPS preview URLs without fetching via admin token", () => {
  assert.match(adminKoraVideosSource, /isExternalHttpsUrl\(video\.previewUrl\)/);
  assert.doesNotMatch(
    adminKoraVideosSource,
    /CLOUDINARY_API_SECRET|CLOUDINARY_API_KEY/,
  );
});
