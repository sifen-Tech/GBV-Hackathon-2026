"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const node_http_1 = __importDefault(require("node:http"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const node_test_1 = __importDefault(require("node:test"));
const Admin_1 = require("../src/models/Admin");
const KoraVideo_1 = __importDefault(require("../src/models/KoraVideo"));
const app_1 = __importDefault(require("../src/app"));
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-kora-video-secret";
const videoId = "abcdef0123456789abcdef01";
const storedFileName = "00000000-0000-4000-8000-000000000001.webm";
const adminToken = jsonwebtoken_1.default.sign({ admin_id: "video-admin", role: "admin", token_version: 1 }, process.env.JWT_SECRET);
const encodeEbmlSize = (length) => {
    if (length >= 127)
        throw new Error("Test EBML element is too large");
    return Buffer.from([0x80 | length]);
};
const ebmlElement = (id, value) => Buffer.concat([Buffer.from(id, "hex"), encodeEbmlSize(value.length), value]);
const ebmlUint = (id, value, byteLength = 1) => {
    const bytes = Buffer.alloc(byteLength);
    for (let index = byteLength - 1; index >= 0; index -= 1) {
        bytes[index] = value & 0xff;
        value = Math.floor(value / 256);
    }
    return ebmlElement(id, bytes);
};
const ebmlText = (id, value) => ebmlElement(id, Buffer.from(value));
const createMinimalWebm = () => {
    const header = ebmlElement("1a45dfa3", Buffer.concat([
        ebmlUint("4286", 1),
        ebmlUint("42f7", 1),
        ebmlUint("42f2", 4),
        ebmlUint("42f3", 8),
        ebmlText("4282", "webm"),
        ebmlUint("4287", 2),
        ebmlUint("4285", 2),
    ]));
    const info = ebmlElement("1549a966", Buffer.concat([
        ebmlUint("2ad7b1", 1_000_000, 3),
        ebmlText("4d80", "Kora"),
        ebmlText("5741", "Kora"),
    ]));
    const video = ebmlElement("e0", Buffer.concat([ebmlUint("b0", 16, 2), ebmlUint("ba", 16, 2)]));
    const track = ebmlElement("ae", Buffer.concat([
        ebmlUint("d7", 1),
        ebmlUint("73c5", 1),
        ebmlUint("83", 1),
        ebmlUint("9c", 0),
        ebmlText("86", "V_VP8"),
        video,
    ]));
    const tracks = ebmlElement("1654ae6b", track);
    const vp8Frame = Buffer.from([0x10, 0, 0, 0x9d, 1, 0x2a, 16, 0, 16, 0, 0]);
    const block = ebmlElement("a3", Buffer.concat([Buffer.from([0x81, 0, 0, 0x80]), vp8Frame]));
    const cluster = ebmlElement("1f43b675", Buffer.concat([ebmlUint("e7", 0), block]));
    const segmentPayload = Buffer.concat([info, tracks, cluster]);
    return Buffer.concat([
        header,
        Buffer.from("18538067", "hex"),
        encodeEbmlSize(segmentPayload.length),
        segmentPayload,
    ]);
};
const videoBytes = createMinimalWebm();
let server;
let baseUrl = "";
let storageDirectory = "";
const videos = new Map();
let deleteFailuresRemaining = 0;
const query = (value) => ({
    sort: (_sort) => query(value),
    select: async (_fields) => value,
});
Admin_1.Admin.findOne = async () => ({ token_version: 1 });
KoraVideo_1.default.find = (filter) => query([...videos.values()]
    .filter((video) => filter.published === undefined || video.published === filter.published)
    .filter((video) => !filter.deletion_pending ||
    video.deletion_pending !== filter.deletion_pending.$ne)
    .sort((left, right) => right.created_at.getTime() - left.created_at.getTime()));
KoraVideo_1.default.findOne = (filter) => query([...videos.values()].find((video) => video._id === filter._id &&
    (filter.published === undefined || video.published === filter.published) &&
    (!filter.deletion_pending ||
        video.deletion_pending !== filter.deletion_pending.$ne)) ?? null);
KoraVideo_1.default.findById = (id) => query(videos.get(id) ?? null);
KoraVideo_1.default.create = async (data) => {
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
KoraVideo_1.default.findByIdAndUpdate = (id, update) => {
    const video = videos.get(id);
    if (video) {
        Object.assign(video, update.$set);
        video.updated_at = new Date();
    }
    return query(video ?? null);
};
KoraVideo_1.default.findOneAndUpdate = (filter, update) => {
    const video = videos.get(filter._id);
    if (!video || (filter.deletion_pending && video.deletion_pending === filter.deletion_pending.$ne)) {
        return query(null);
    }
    Object.assign(video, update.$set);
    video.updated_at = new Date();
    return query(video);
};
KoraVideo_1.default.deleteOne = async ({ _id, deletion_pending, }) => {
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
const createVideoRecord = (overrides = {}) => {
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
node_test_1.default.before(async () => {
    storageDirectory = await (0, promises_1.mkdtemp)(node_path_1.default.join(node_os_1.default.tmpdir(), "kora-video-test-"));
    process.env.KORA_VIDEO_STORAGE_DIR = storageDirectory;
    server = app_1.default.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
        throw new Error("Failed to bind Kora video test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
});
node_test_1.default.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    await (0, promises_1.rm)(storageDirectory, { recursive: true, force: true });
    delete process.env.KORA_VIDEO_STORAGE_DIR;
});
node_test_1.default.beforeEach(async () => {
    videos.clear();
    deleteFailuresRemaining = 0;
    await Promise.all((await (0, promises_1.readdir)(storageDirectory)).map((file) => (0, promises_1.rm)(node_path_1.default.join(storageDirectory, file), { recursive: true, force: true })));
});
(0, node_test_1.default)("video upload, review, publication, stream access, and delete are admin-only", async () => {
    const deniedUpload = await fetch(`${baseUrl}/api/kora/videos`, {
        method: "POST",
        body: new FormData(),
    });
    strict_1.default.equal(deniedUpload.status, 401);
    const form = new FormData();
    form.append("video", new Blob([new Uint8Array(videoBytes)], { type: "video/webm" }), "kora.webm");
    form.append("title", "Kora demo");
    form.append("caption", "A short video");
    form.append("category", "education");
    const uploadResponse = await fetch(`${baseUrl}/api/kora/videos`, {
        method: "POST",
        headers: adminHeaders,
        body: form,
    });
    strict_1.default.equal(uploadResponse.status, 201);
    const uploaded = (await uploadResponse.json()).video;
    strict_1.default.equal(uploaded.published, false);
    const publicBeforeReview = await fetch(`${baseUrl}/api/kora/videos/published`);
    strict_1.default.deepEqual((await publicBeforeReview.json()).videos, []);
    const hiddenStream = await fetch(`${baseUrl}/api/kora/videos/${videoId}/stream`);
    strict_1.default.equal(hiddenStream.status, 404);
    const adminList = await fetch(`${baseUrl}/api/kora/videos`, {
        headers: adminHeaders,
    });
    strict_1.default.equal(adminList.status, 200);
    const adminVideo = (await adminList.json()).videos[0];
    strict_1.default.equal(adminVideo.published, false);
    strict_1.default.equal(adminVideo.title, "Kora demo");
    const preview = await fetch(`${baseUrl}${adminVideo.previewUrl}`, {
        headers: adminHeaders,
    });
    strict_1.default.equal(preview.status, 200);
    strict_1.default.deepEqual(Buffer.from(await preview.arrayBuffer()), videoBytes);
    const publish = await fetch(`${baseUrl}/api/kora/videos/${videoId}/publish`, {
        method: "PATCH",
        headers: {
            ...adminHeaders,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ published: true }),
    });
    strict_1.default.equal(publish.status, 200);
    const publicResponse = await fetch(`${baseUrl}/api/kora/videos/published`);
    const publicVideos = (await publicResponse.json()).videos;
    strict_1.default.equal(publicVideos.length, 1);
    strict_1.default.equal(publicVideos[0].id, videoId);
    strict_1.default.equal(publicVideos[0].title, "Kora demo");
    const publicStream = await fetch(`${baseUrl}${publicVideos[0].videoUrl}`);
    strict_1.default.equal(publicStream.status, 200);
    strict_1.default.deepEqual(Buffer.from(await publicStream.arrayBuffer()), videoBytes);
    const unpublish = await fetch(`${baseUrl}/api/kora/videos/${videoId}/publish`, {
        method: "PATCH",
        headers: {
            ...adminHeaders,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ published: false }),
    });
    strict_1.default.equal(unpublish.status, 200);
    strict_1.default.deepEqual((await (await fetch(`${baseUrl}/api/kora/videos/published`)).json()).videos, []);
    const deleteResponse = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
        method: "DELETE",
        headers: adminHeaders,
    });
    strict_1.default.equal(deleteResponse.status, 200);
    strict_1.default.equal(videos.has(videoId), false);
    strict_1.default.deepEqual(await (0, promises_1.readdir)(storageDirectory), []);
    const repeatedDelete = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
        method: "DELETE",
        headers: adminHeaders,
    });
    strict_1.default.equal(repeatedDelete.status, 200);
});
(0, node_test_1.default)("public clients cannot preview drafts or alter video metadata", async () => {
    createVideoRecord({ title: "Draft", caption: "", category: "daily" });
    const preview = await fetch(`${baseUrl}/api/kora/videos/${videoId}/preview`);
    strict_1.default.equal(preview.status, 401);
    const publish = await fetch(`${baseUrl}/api/kora/videos/${videoId}/publish`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ published: true }),
    });
    strict_1.default.equal(publish.status, 401);
    strict_1.default.deepEqual((await (await fetch(`${baseUrl}/api/kora/videos/published`)).json()).videos, []);
});
(0, node_test_1.default)("Kora comment endpoints are not available", async () => {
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
    strict_1.default.deepEqual(responses.map((response) => response.status), [404, 404, 404, 404]);
});
(0, node_test_1.default)("creator endpoints and creator video assignment are no longer available", async () => {
    const creatorDirectory = await fetch(`${baseUrl}/api/kora/creators`);
    strict_1.default.equal(creatorDirectory.status, 404);
    const creatorManagement = await fetch(`${baseUrl}/api/kora/creators/admin`, {
        headers: adminHeaders,
    });
    strict_1.default.equal(creatorManagement.status, 404);
    const creatorAssignment = await fetch(`${baseUrl}/api/kora/videos/${videoId}/creator`, {
        method: "PATCH",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ creator_username: "legacy" }),
    });
    strict_1.default.equal(creatorAssignment.status, 404);
    strict_1.default.equal(KoraVideo_1.default.schema.path("creator_id"), undefined);
    strict_1.default.equal(KoraVideo_1.default.schema
        .indexes()
        .some((index) => "creator_id" in index[0]), false);
});
(0, node_test_1.default)("legacy creator references do not hide published videos or expose creator data", async () => {
    createVideoRecord({ published: true, creator_id: "deleted-creator-id" });
    await (0, promises_1.writeFile)(node_path_1.default.join(storageDirectory, storedFileName), videoBytes);
    const publicResponse = await fetch(`${baseUrl}/api/kora/videos/published`);
    strict_1.default.equal(publicResponse.status, 200);
    const publicVideos = (await publicResponse.json()).videos;
    strict_1.default.equal(publicVideos.length, 1);
    strict_1.default.equal(publicVideos[0].id, videoId);
    strict_1.default.equal("creator" in publicVideos[0], false);
    const publicStream = await fetch(`${baseUrl}${publicVideos[0].videoUrl}`);
    strict_1.default.equal(publicStream.status, 200);
    strict_1.default.deepEqual(Buffer.from(await publicStream.arrayBuffer()), videoBytes);
    const adminList = await fetch(`${baseUrl}/api/kora/videos`, {
        headers: adminHeaders,
    });
    strict_1.default.equal(adminList.status, 200);
    const adminVideo = (await adminList.json()).videos[0];
    strict_1.default.equal("creator_username" in adminVideo, false);
    strict_1.default.equal("creator_active" in adminVideo, false);
});
(0, node_test_1.default)("upload rejects malformed files with valid MP4 and WebM signatures", async () => {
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
        strict_1.default.equal(response.status, 400);
        strict_1.default.equal((await response.json()).success, false);
    }
    strict_1.default.deepEqual(await (0, promises_1.readdir)(storageDirectory), []);
});
(0, node_test_1.default)("unsupported upload formats return a JSON 400 response", async () => {
    const form = new FormData();
    form.append("video", new Blob(["not supported"], { type: "video/avi" }), "unsupported.avi");
    const response = await fetch(`${baseUrl}/api/kora/videos`, {
        method: "POST",
        headers: adminHeaders,
        body: form,
    });
    strict_1.default.equal(response.status, 400);
    strict_1.default.equal((await response.json()).success, false);
    strict_1.default.deepEqual(await (0, promises_1.readdir)(storageDirectory), []);
});
(0, node_test_1.default)("upload-size errors use a JSON 413 response", async () => {
    const form = new FormData();
    form.append("video", new Blob([new Uint8Array(100 * 1024 * 1024 + 1)], { type: "video/webm" }), "oversized.webm");
    const response = await fetch(`${baseUrl}/api/kora/videos`, {
        method: "POST",
        headers: adminHeaders,
        body: form,
    });
    strict_1.default.equal(response.status, 413);
    const body = await response.json();
    strict_1.default.equal(body.success, false);
    strict_1.default.match(body.message, /100 MB or smaller/);
    strict_1.default.deepEqual(await (0, promises_1.readdir)(storageDirectory), []);
});
(0, node_test_1.default)("deletion succeeds when the file is already missing", async () => {
    createVideoRecord({ published: true });
    const response = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
        method: "DELETE",
        headers: adminHeaders,
    });
    strict_1.default.equal(response.status, 200);
    strict_1.default.equal(videos.has(videoId), false);
});
(0, node_test_1.default)("deletion remains retryable after a database delete failure", async () => {
    createVideoRecord({ published: true });
    await (0, promises_1.writeFile)(node_path_1.default.join(storageDirectory, storedFileName), videoBytes);
    deleteFailuresRemaining = 1;
    const firstAttempt = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
        method: "DELETE",
        headers: adminHeaders,
    });
    strict_1.default.equal(firstAttempt.status, 500);
    strict_1.default.equal(videos.get(videoId)?.published, false);
    strict_1.default.equal(videos.get(videoId)?.deletion_pending, true);
    strict_1.default.deepEqual(await (0, promises_1.readdir)(storageDirectory), []);
    strict_1.default.deepEqual((await (await fetch(`${baseUrl}/api/kora/videos/published`)).json()).videos, []);
    const retry = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
        method: "DELETE",
        headers: adminHeaders,
    });
    strict_1.default.equal(retry.status, 200);
    strict_1.default.equal(videos.has(videoId), false);
});
(0, node_test_1.default)("deletion refuses unsafe stored filenames without touching outside files", async () => {
    const outsidePath = node_path_1.default.join(node_path_1.default.dirname(storageDirectory), "kora-delete-guard.txt");
    await (0, promises_1.writeFile)(outsidePath, "preserve");
    try {
        createVideoRecord({ file_name: "../kora-delete-guard.txt" });
        const response = await fetch(`${baseUrl}/api/kora/videos/${videoId}`, {
            method: "DELETE",
            headers: adminHeaders,
        });
        strict_1.default.equal(response.status, 500);
        strict_1.default.equal(videos.has(videoId), true);
        strict_1.default.equal(await (0, promises_1.readFile)(outsidePath, "utf8"), "preserve");
    }
    finally {
        await (0, promises_1.rm)(outsidePath, { force: true });
    }
});
//# sourceMappingURL=kora-video.test.js.map