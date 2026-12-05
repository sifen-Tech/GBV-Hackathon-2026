import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import jwt from "jsonwebtoken";
import test from "node:test";
import { Admin } from "../src/models/Admin";
import KoraVideo from "../src/models/KoraVideo";
import { Session } from "../src/models/Session";
import app from "../src/app";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-kora-video-secret";

const videoId = "abcdef0123456789abcdef01";
const storedFileName = "00000000-0000-4000-8000-000000000001.webm";
const cloudinaryPublicId = "kora-videos/sample-video-1";
const cloudinarySecureUrl =
  "https://res.cloudinary.com/demo/video/upload/v1/kora-videos/sample-video-1.webm";
const adminToken = jwt.sign(
  { admin_id: "video-admin", role: "admin", token_version: 1 },
  process.env.JWT_SECRET!,
);
const survivorToken = jwt.sign(
  { safelink_id: "SL123456", role: "survivor", token_version: 1 },
  process.env.JWT_SECRET!,
);

const encodeEbmlSize = (length: number): Buffer => {
  if (length >= 127) throw new Error("Test EBML element is too large");
  return Buffer.from([0x80 | length]);
};

const ebmlElement = (id: string, value: Buffer): Buffer =>
  Buffer.concat([Buffer.from(id, "hex"), encodeEbmlSize(value.length), value]);

const ebmlUint = (id: string, value: number, byteLength = 1): Buffer => {
  const bytes = Buffer.alloc(byteLength);
  for (let index = byteLength - 1; index >= 0; index -= 1) {
    bytes[index] = value & 0xff;
    value = Math.floor(value / 256);
  }
  return ebmlElement(id, bytes);
};

const ebmlText = (id: string, value: string): Buffer =>
  ebmlElement(id, Buffer.from(value));

const createMinimalWebm = (): Buffer => {
  const header = ebmlElement(
    "1a45dfa3",
    Buffer.concat([
      ebmlUint("4286", 1),
      ebmlUint("42f7", 1),
      ebmlUint("42f2", 4),
      ebmlUint("42f3", 8),
      ebmlText("4282", "webm"),
      ebmlUint("4287", 2),
      ebmlUint("4285", 2),
    ]),
  );
  const info = ebmlElement(
    "1549a966",
    Buffer.concat([
      ebmlUint("2ad7b1", 1_000_000, 3),
      ebmlText("4d80", "Kora"),
      ebmlText("5741", "Kora"),
    ]),
  );
  const video = ebmlElement(
    "e0",
    Buffer.concat([ebmlUint("b0", 16, 2), ebmlUint("ba", 16, 2)]),
  );
  const track = ebmlElement(
    "ae",
    Buffer.concat([
      ebmlUint("d7", 1),
      ebmlUint("73c5", 1),
      ebmlUint("83", 1),
      ebmlUint("9c", 0),
      ebmlText("86", "V_VP8"),
      video,
    ]),
  );
  const tracks = ebmlElement("1654ae6b", track);
  const vp8Frame = Buffer.from([0x10, 0, 0, 0x9d, 1, 0x2a, 16, 0, 16, 0, 0]);
  const block = ebmlElement(
    "a3",
    Buffer.concat([Buffer.from([0x81, 0, 0, 0x80]), vp8Frame]),
  );
  const cluster = ebmlElement(
    "1f43b675",
    Buffer.concat([ebmlUint("e7", 0), block]),
  );
  const segmentPayload = Buffer.concat([info, tracks, cluster]);
  return Buffer.concat([
    header,
    Buffer.from("18538067", "hex"),
    encodeEbmlSize(segmentPayload.length),
    segmentPayload,
  ]);
};

const videoBytes = createMinimalWebm();

let server: http.Server;
let baseUrl = "";
let storageDirectory = "";
let tempDirectory = "";
const videos = new Map<string, Record<string, any>>();
let deleteFailuresRemaining = 0;
let createFailuresRemaining = 0;
let cloudinaryDestroyFailuresRemaining = 0;
let cloudinaryDestroyResult = "ok";
let nextCloudinaryUploadError: unknown = null;
const cloudinaryUploadCalls: Array<{ filePath: string; options: Record<string, unknown> }> = [];
const cloudinaryDestroyCalls: Array<{ publicId: string; options: Record<string, unknown> }> = [];

const originalUploadLarge = cloudinary.uploader.upload_large;
const originalDestroy = cloudinary.uploader.destroy;
const originalAdminFindOne = Admin.findOne;
const originalSessionFindOne = Session.findOne;

const query = <T>(value: T) => ({
  sort: (_sort: Record<string, number>) => query(value),
  select: (_fields: string) => ({
    lean: async () => value,
    then: (resolve: (val: T) => unknown, reject?: (err: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject),
  }),
});

(Admin as any).findOne = () => query({ admin_id: "video-admin", token_version: 1 });
(Session as any).findOne = () => query({ safelink_id: "SL123456", token_version: 1 });
(KoraVideo as any).find = (filter: Record<string, unknown>) =>
  query(
    [...videos.values()]
      .filter((video) => filter.published === undefined || video.published === filter.published)
      .filter(
        (video) =>
          !(filter.deletion_pending as { $ne?: boolean } | undefined) ||
          video.deletion_pending !== (filter.deletion_pending as { $ne: boolean }).$ne,
      )
      .sort((left, right) => right.created_at.getTime() - left.created_at.getTime()),
  );
(KoraVideo as any).findOne = (filter: Record<string, unknown>) =>
  query(
    [...videos.values()].find(
      (video) =>
        video._id === filter._id &&
        (filter.published === undefined || video.published === filter.published) &&
        (!(filter.deletion_pending as { $ne?: boolean } | undefined) ||
          video.deletion_pending !== (filter.deletion_pending as { $ne: boolean }).$ne),
    ) ?? null,
  );
(KoraVideo as any).findById = (id: string) => query(videos.get(id) ?? null);
(KoraVideo as any).create = async (data: Record<string, unknown>) => {
  if (createFailuresRemaining > 0) {
    createFailuresRemaining -= 1;
    throw new Error("Simulated database create failure");
  }
  const record = {
    ...data,
    _id: videoId,
    id: videoId,
    created_at: new Date(),
    updated_at: new Date(),
  };
  videos.set(videoId, record);
  return record;
};
(KoraVideo as any).findByIdAndUpdate = (
  id: string,
  update: { $set: Record<string, unknown> },
) => {
  const video = videos.get(id);
  if (video) {
    Object.assign(video, update.$set);
    video.updated_at = new Date();
  }
  return query(video ?? null);
};
(KoraVideo as any).findOneAndUpdate = (
  filter: { _id: string; deletion_pending?: { $ne: boolean } },
  update: { $set: Record<string, unknown> },
) => {
  const video = videos.get(filter._id);
  if (!video || (filter.deletion_pending && video.deletion_pending === filter.deletion_pending.$ne)) {
    return query(null);
  }
  Object.assign(video, update.$set);
  video.updated_at = new Date();
  return query(video);
};
(KoraVideo as any).deleteOne = async ({
  _id,
  deletion_pending,
}: {
  _id: string;
  deletion_pending?: boolean;
}) => {
  if (deleteFailuresRemaining > 0) {
    deleteFailuresRemaining -= 1;
    throw new Error("Simulated database delete failure");
  }
  const video = videos.get(_id);
  let deletedCount = 0;
  if (video && (deletion_pending === undefined || video.deletion_pending === deletion_pending)) {
    videos.delete(_id);
    deletedCount = 1;
  }
  return { deletedCount };
};

const createVideoRecord = (overrides: Record<string, unknown> = {}) => {
  const record = {
    _id: videoId,
    id: videoId,
    title: "Kora demo",
    caption: "A short video",
    category: "education",
    file_name: storedFileName,
    mime_type: "video/webm",
    published: false,
    deletion_pending: false,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
  videos.set(videoId, record);
  return record;
};

const adminHeaders = { Authorization: "Bearer " + adminToken };
const survivorHeaders = { Authorization: "Bearer " + survivorToken };

test.before(async () => {
  storageDirectory = await mkdtemp(path.join(os.tmpdir(), "kora-video-test-"));
  tempDirectory = await mkdtemp(path.join(os.tmpdir(), "kora-video-temp-"));
  process.env.KORA_VIDEO_STORAGE_DIR = storageDirectory;
  process.env.KORA_VIDEO_TEMP_DIR = tempDirectory;
  process.env.CLOUDINARY_CLOUD_NAME = "demo";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";
  process.env.CLOUDINARY_KORA_FOLDER = "kora-videos";

  (cloudinary.uploader as any).upload_large = (
    filePath: string,
    options: Record<string, unknown>,
    callback: (error: unknown, result?: Record<string, unknown>) => void,
  ) => {
    cloudinaryUploadCalls.push({ filePath, options });
    const stream = new EventEmitter();
    const uploadError = nextCloudinaryUploadError;
    nextCloudinaryUploadError = null;
    queueMicrotask(() => {
      if (uploadError) {
        callback(uploadError);
        return;
      }
      callback(null, {
        public_id: cloudinaryPublicId,
        secure_url: cloudinarySecureUrl,
      });
    });
    return stream;
  };

  (cloudinary.uploader as any).destroy = async (
    publicId: string,
    options: Record<string, unknown>,
  ) => {
    cloudinaryDestroyCalls.push({ publicId, options });
    if (cloudinaryDestroyFailuresRemaining > 0) {
      cloudinaryDestroyFailuresRemaining -= 1;
      throw new Error("Simulated Cloudinary delete failure");
    }
    return { result: cloudinaryDestroyResult };
  };

  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind Kora video test server");
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  cloudinary.uploader.upload_large = originalUploadLarge;
  cloudinary.uploader.destroy = originalDestroy;
  (Admin as any).findOne = originalAdminFindOne;
  (Session as any).findOne = originalSessionFindOne;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await rm(storageDirectory, { recursive: true, force: true });
  await rm(tempDirectory, { recursive: true, force: true });
  delete process.env.KORA_VIDEO_STORAGE_DIR;
  delete process.env.KORA_VIDEO_TEMP_DIR;
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
  delete process.env.CLOUDINARY_KORA_FOLDER;
});

test.beforeEach(async () => {
  videos.clear();
  deleteFailuresRemaining = 0;
  createFailuresRemaining = 0;
  cloudinaryDestroyFailuresRemaining = 0;
  cloudinaryDestroyResult = "ok";
  nextCloudinaryUploadError = null;
  cloudinaryUploadCalls.length = 0;
  cloudinaryDestroyCalls.length = 0;
  await Promise.all([
    ...(await readdir(storageDirectory)).map((file) =>
      rm(path.join(storageDirectory, file), { recursive: true, force: true }),
    ),
    ...(await readdir(tempDirectory)).map((file) =>
      rm(path.join(tempDirectory, file), { recursive: true, force: true }),
    ),
  ]);
});

test("Cloudinary video upload, review, publication, playback URLs, and deletion are admin-only", async () => {
  const deniedUpload = await fetch(`${baseUrl}/api/kora/videos`, {
    method: "POST",
    body: new FormData(),
  });
  assert.equal(deniedUpload.status, 401);

  const nonAdminUpload = await fetch(`${baseUrl}/api/kora/videos`, {
    method: "POST",
    headers: survivorHeaders,
    body: new FormData(),
  });
  assert.equal(nonAdminUpload.status, 403);

  const form = new FormData();
  form.append(
    "video",
    new Blob([new Uint8Array(videoBytes)], { type: "video/webm" }),
    "kora.webm",
  );
  form.append("title", "Kora demo");
  form.append("caption", "A short video");
  form.append("category", "education");
  const uploadResponse = await fetch(`${baseUrl}/api/kora/videos`, {
    method: "POST",
    headers: adminHeaders,
    body: form,
  });
  assert.equal(uploadResponse.status, 201);
  const uploaded = (await uploadResponse.json()).video;
  assert.equal(uploaded.published, false);
  assert.equal(uploaded.previewUrl, cloudinarySecureUrl);
  assert.equal(cloudinaryUploadCalls.length, 1);
  assert.equal(cloudinaryUploadCalls[0].options.resource_type, "video");
  assert.equal(cloudinaryUploadCalls[0].options.folder, "kora-videos");
  assert.equal(cloudinaryUploadCalls[0].options.chunk_size, 6 * 1024 * 1024);
  assert.equal(videos.get(videoId)?.cloudinary_public_id, cloudinaryPublicId);
  assert.equal(videos.get(videoId)?.cloudinary_secure_url, cloudinarySecureUrl);
  assert.deepEqual(await readdir(tempDirectory), []);

  const publicBeforeReview = await fetch(`${baseUrl}/api/kora/videos/published`);
  assert.deepEqual((await publicBeforeReview.json()).videos, []);
  const hiddenStream = await fetch(`${baseUrl}/api/kora/videos/${videoId}/stream`, {
    redirect: "manual",
  });
  assert.equal(hiddenStream.status, 404);

  const adminList = await fetch(`${baseUrl}/api/kora/videos`, {
    headers: adminHeaders,
  });
  assert.equal(adminList.status, 200);
  const adminVideo = (await adminList.json()).videos[0];
  assert.equal(adminVideo.published, false);
  assert.equal(adminVideo.title, "Kora demo");
  assert.equal(adminVideo.previewUrl, cloudinarySecureUrl);
  assert.equal("cloudinary_public_id" in adminVideo, false);

  const previewRedirect = await fetch(`${baseUrl}/api/kora/videos/${videoId}/preview`, {
    headers: adminHeaders,
    redirect: "manual",
  });
  assert.equal(previewRedirect.status, 302);
  assert.equal(previewRedirect.headers.get("location"), cloudinarySecureUrl);

  const nonAdminPublish = await fetch(`${baseUrl}/api/kora/videos/${videoId}/publish`, {
    method: "PATCH",
    headers: { ...survivorHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ published: true }),
  });
  assert.equal(nonAdminPublish.status, 403);

  const publish = await fetch(`${baseUrl}/api/kora/videos/${videoId}/publish`, {
    method: "PATCH",
    headers: {
      ...adminHeaders,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ published: true }),
  });
  assert.equal(publish.status, 200);

  const publicResponse = await fetch(`${baseUrl}/api/kora/videos/published`);
  const publicVideos = (await publicResponse.json()).videos;
  assert.equal(publicVideos.length, 1);
  assert.equal(publicVideos[0].id, videoId);
  assert.equal(publicVideos[0].title, "Kora demo");
  assert.equal(publicVideos[0].videoUrl, cloudinarySecureUrl);
  assert.equal("cloudinary_public_id" in publicVideos[0], false);

  const streamRedirect = await fetch(`${baseUrl}/api/kora/videos/${videoId}/stream`, {
    redirect: "manual",
  });
  assert.equal(streamRedirect.status, 302);
  assert.equal(streamRedirect.headers.get("location"), cloudinarySecureUrl);

  const unpublish = await fetch(`${baseUrl}/api/kora/videos/${videoId}/publish`, {
    method: "PATCH",
    headers: {
      ...adminHeaders,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ published: false }),
  });
  assert.equal(unpublish.status, 200);
  assert.deepEqual(
    (await (await fetch(`${baseUrl}/api/kora/videos/published`)).json()).videos,
    [],
  );

  const nonAdminDelete = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: survivorHeaders,
  });
  assert.equal(nonAdminDelete.status, 403);

  const deleteResponse = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(deleteResponse.status, 200);
  assert.equal(cloudinaryDestroyCalls.length, 1);
  assert.equal(cloudinaryDestroyCalls[0].publicId, cloudinaryPublicId);
  assert.deepEqual(cloudinaryDestroyCalls[0].options, {
    resource_type: "video",
    invalidate: true,
  });
  assert.equal(videos.has(videoId), false);
  const repeatedDelete = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(repeatedDelete.status, 200);
});

test("MongoDB failure rolls back the uploaded Cloudinary asset and cleans temporary files", async () => {
  createFailuresRemaining = 1;

  const form = new FormData();
  form.append(
    "video",
    new Blob([new Uint8Array(videoBytes)], { type: "video/webm" }),
    "kora.webm",
  );
  form.append("title", "Rollback test");
  form.append("caption", "");
  form.append("category", "daily");

  const response = await fetch(`${baseUrl}/api/kora/videos`, {
    method: "POST",
    headers: adminHeaders,
    body: form,
  });
  assert.equal(response.status, 500);
  assert.equal(cloudinaryUploadCalls.length, 1);
  assert.equal(cloudinaryDestroyCalls.length, 1);
  assert.equal(cloudinaryDestroyCalls[0].publicId, cloudinaryPublicId);
  assert.deepEqual(cloudinaryDestroyCalls[0].options, {
    resource_type: "video",
    invalidate: true,
  });
  assert.equal(videos.size, 0);
  assert.deepEqual(await readdir(tempDirectory), []);
});

test("Cloudinary plain-object upload errors log message/http_code/name and return safe responses", async () => {
  const originalConsoleError = console.error;
  const loggedCalls: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    loggedCalls.push(args);
  };

  try {
    nextCloudinaryUploadError = {
      message: "Invalid Signature test-signature-should-not-leak",
      http_code: 401,
      name: "Error",
    };

    const authForm = new FormData();
    authForm.append(
      "video",
      new Blob([new Uint8Array(videoBytes)], { type: "video/webm" }),
      "kora.webm",
    );
    authForm.append("title", "Auth error test");
    authForm.append("caption", "");
    authForm.append("category", "daily");

    const authErrorResponse = await fetch(`${baseUrl}/api/kora/videos`, {
      method: "POST",
      headers: adminHeaders,
      body: authForm,
    });
    assert.equal(authErrorResponse.status, 502);
    const authErrorBody = await authErrorResponse.json();
    assert.equal(authErrorBody.success, false);
    assert.equal(
      authErrorBody.message,
      "Video storage authentication failed on the server.",
    );
    assert.doesNotMatch(authErrorBody.message, /Invalid Signature|test-secret|test-key/);

    const cloudinaryLog = loggedCalls.find(
      (entry) => entry[0] === "Upload Kora video error:",
    );
    assert.ok(cloudinaryLog);
    assert.deepEqual(cloudinaryLog[1], {
      message: "Invalid Signature test-signature-should-not-leak",
      http_code: 401,
      name: "Error",
    });

    nextCloudinaryUploadError = {
      message: "Unsupported video codec",
      http_code: 400,
      name: "Error",
    };

    const badVideoForm = new FormData();
    badVideoForm.append(
      "video",
      new Blob([new Uint8Array(videoBytes)], { type: "video/webm" }),
      "kora.webm",
    );
    badVideoForm.append("title", "Codec error test");
    badVideoForm.append("caption", "");
    badVideoForm.append("category", "daily");

    const badVideoResponse = await fetch(`${baseUrl}/api/kora/videos`, {
      method: "POST",
      headers: adminHeaders,
      body: badVideoForm,
    });
    assert.equal(badVideoResponse.status, 400);
    const badVideoBody = await badVideoResponse.json();
    assert.equal(badVideoBody.success, false);
    assert.match(badVideoBody.message, /Cloud storage rejected the video file/);
    assert.equal(videos.size, 0);
    assert.deepEqual(await readdir(tempDirectory), []);
  } finally {
    console.error = originalConsoleError;
  }
});

test("Cloudinary deletion handles missing assets and preserves retry behavior on failures", async () => {
  createVideoRecord({
    file_name: undefined,
    cloudinary_public_id: cloudinaryPublicId,
    cloudinary_secure_url: cloudinarySecureUrl,
    published: true,
  });
  cloudinaryDestroyFailuresRemaining = 1;

  const failedCloudinaryDelete = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(failedCloudinaryDelete.status, 500);
  assert.equal(videos.get(videoId)?.published, false);
  assert.equal(videos.get(videoId)?.deletion_pending, true);
  assert.deepEqual(
    (await (await fetch(`${baseUrl}/api/kora/videos/published`)).json()).videos,
    [],
  );

  cloudinaryDestroyResult = "not found";
  const retryDelete = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(retryDelete.status, 200);
  assert.equal(videos.has(videoId), false);
});

test("public clients cannot preview drafts or alter video metadata", async () => {
  createVideoRecord({ title: "Draft", caption: "", category: "daily" });

  const preview = await fetch(`${baseUrl}/api/kora/videos/${videoId}/preview`);
  assert.equal(preview.status, 401);
  const publish = await fetch(`${baseUrl}/api/kora/videos/${videoId}/publish`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ published: true }),
  });
  assert.equal(publish.status, 401);
  assert.deepEqual(
    (await (await fetch(`${baseUrl}/api/kora/videos/published`)).json()).videos,
    [],
  );
});

test("Kora comment endpoints are not available", async () => {
  const videoComments = `${baseUrl}/api/kora/videos/${videoId}/comments`;
  const responses = await Promise.all([
    fetch(videoComments),
    fetch(videoComments, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "not supported" }),
    }),
    fetch(`${videoComments}/comment-id`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "not supported" }),
    }),
    fetch(`${videoComments}/comment-id`, { method: "DELETE" }),
  ]);

  assert.deepEqual(
    responses.map((response) => response.status),
    [404, 404, 404, 404],
  );
});

test("creator endpoints and creator video assignment are no longer available", async () => {
  const creatorDirectory = await fetch(`${baseUrl}/api/kora/creators`);
  assert.equal(creatorDirectory.status, 404);

  const creatorManagement = await fetch(`${baseUrl}/api/kora/creators/admin`, {
    headers: adminHeaders,
  });
  assert.equal(creatorManagement.status, 404);

  const creatorAssignment = await fetch(
    `${baseUrl}/api/kora/videos/${videoId}/creator`,
    {
      method: "PATCH",
      headers: { ...adminHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ creator_username: "legacy" }),
    },
  );
  assert.equal(creatorAssignment.status, 404);
  assert.equal(KoraVideo.schema.path("creator_id"), undefined);
  assert.equal(
    KoraVideo.schema
      .indexes()
      .some(
        (index: [Record<string, unknown>, Record<string, unknown>]) =>
          "creator_id" in index[0],
      ),
    false,
  );
});

test("legacy creator references do not hide published videos or expose creator data", async () => {
  createVideoRecord({ published: true, creator_id: "deleted-creator-id" });
  await writeFile(path.join(storageDirectory, storedFileName), videoBytes);

  const publicResponse = await fetch(`${baseUrl}/api/kora/videos/published`);
  assert.equal(publicResponse.status, 200);
  const publicVideos = (await publicResponse.json()).videos;
  assert.equal(publicVideos.length, 1);
  assert.equal(publicVideos[0].id, videoId);
  assert.equal("creator" in publicVideos[0], false);

  const publicStream = await fetch(`${baseUrl}${publicVideos[0].videoUrl}`);
  assert.equal(publicStream.status, 200);
  assert.deepEqual(Buffer.from(await publicStream.arrayBuffer()), videoBytes);

  const adminList = await fetch(`${baseUrl}/api/kora/videos`, {
    headers: adminHeaders,
  });
  assert.equal(adminList.status, 200);
  const adminVideo = (await adminList.json()).videos[0];
  assert.equal(adminVideo.previewUrl, `/api/kora/videos/${videoId}/preview`);
  assert.equal("creator_username" in adminVideo, false);
  assert.equal("creator_active" in adminVideo, false);

  const legacyPreview = await fetch(`${baseUrl}${adminVideo.previewUrl}`, {
    headers: adminHeaders,
  });
  assert.equal(legacyPreview.status, 200);
  assert.deepEqual(Buffer.from(await legacyPreview.arrayBuffer()), videoBytes);
});

test("upload rejects malformed files with valid MP4 and WebM signatures", async () => {
  const malformedFiles = [
    {
      name: "broken.webm",
      type: "video/webm",
      bytes: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0xff, 0xff, 0xff, 0xff]),
    },
    {
      name: "broken.mp4",
      type: "video/mp4",
      bytes: Buffer.from("0000ftypisom"),
    },
  ];

  for (const file of malformedFiles) {
    const form = new FormData();
    form.append("video", new Blob([file.bytes], { type: file.type }), file.name);
    form.append("title", "Malformed");
    form.append("caption", "");
    form.append("category", "daily");
    const response = await fetch(`${baseUrl}/api/kora/videos`, {
      method: "POST",
      headers: adminHeaders,
      body: form,
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);
  }

  assert.equal(cloudinaryUploadCalls.length, 0);
  assert.deepEqual(await readdir(storageDirectory), []);
  assert.deepEqual(await readdir(tempDirectory), []);
});

test("unsupported upload formats return a JSON 400 response", async () => {
  const form = new FormData();
  form.append(
    "video",
    new Blob(["not supported"], { type: "video/avi" }),
    "unsupported.avi",
  );
  const response = await fetch(`${baseUrl}/api/kora/videos`, {
    method: "POST",
    headers: adminHeaders,
    body: form,
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).success, false);
  assert.equal(cloudinaryUploadCalls.length, 0);
  assert.deepEqual(await readdir(storageDirectory), []);
  assert.deepEqual(await readdir(tempDirectory), []);
});

test("upload-size errors use a JSON 413 response", async () => {
  const form = new FormData();
  form.append(
    "video",
    new Blob([new Uint8Array(100 * 1024 * 1024 + 1)], { type: "video/webm" }),
    "oversized.webm",
  );
  const response = await fetch(`${baseUrl}/api/kora/videos`, {
    method: "POST",
    headers: adminHeaders,
    body: form,
  });
  assert.equal(response.status, 413);
  const body = await response.json();
  assert.equal(body.success, false);
  assert.match(body.message, /100 MB or smaller/);
  assert.equal(cloudinaryUploadCalls.length, 0);
  assert.deepEqual(await readdir(storageDirectory), []);
  assert.deepEqual(await readdir(tempDirectory), []);
});

test("deletion succeeds when the file is already missing", async () => {
  createVideoRecord({ published: true });

  const response = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(response.status, 200);
  assert.equal(videos.has(videoId), false);
});

test("deletion remains retryable after a database delete failure", async () => {
  createVideoRecord({ published: true });
  await writeFile(path.join(storageDirectory, storedFileName), videoBytes);
  deleteFailuresRemaining = 1;

  const firstAttempt = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(firstAttempt.status, 500);
  assert.equal(videos.get(videoId)?.published, false);
  assert.equal(videos.get(videoId)?.deletion_pending, true);
  assert.deepEqual(await readdir(storageDirectory), []);
  assert.deepEqual(
    (await (await fetch(`${baseUrl}/api/kora/videos/published`)).json()).videos,
    [],
  );

  const retry = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert.equal(retry.status, 200);
  assert.equal(videos.has(videoId), false);
});

test("deletion refuses unsafe stored filenames without touching outside files", async () => {
  const outsidePath = path.join(path.dirname(storageDirectory), "kora-delete-guard.txt");
  await writeFile(outsidePath, "preserve");
  try {
    createVideoRecord({ file_name: "../kora-delete-guard.txt" });

    const response = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
      method: "DELETE",
      headers: adminHeaders,
    });
    assert.equal(response.status, 500);
    assert.equal(videos.has(videoId), true);
    assert.equal(await readFile(outsidePath, "utf8"), "preserve");
  } finally {
    await rm(outsidePath, { force: true });
  }
});
