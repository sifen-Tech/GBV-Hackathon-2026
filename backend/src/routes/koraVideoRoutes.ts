import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { Request, Response, Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import KoraVideo, { IKoraVideo, KoraVideoCategory } from "../models/KoraVideo";
import { adminAuthMiddleware } from "../middleware/adminAuthMiddleware";

const ffprobePath: string | null = require("@seankit/ffprobe").path;
const router = Router();
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 15_000;
const MAX_PROBE_OUTPUT_BYTES = 64 * 1024;
const CATEGORY_VALUES: KoraVideoCategory[] = [
  "food",
  "travel",
  "comedy",
  "education",
  "sports",
  "fashion",
  "daily",
];
const MIME_EXTENSIONS: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
};
const STORED_FILE_PATTERN =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:mp4|webm)$/i;

export const getKoraVideoStorageDirectory = (): string =>
  path.resolve(
    process.env.KORA_VIDEO_STORAGE_DIR || path.join(process.cwd(), "storage", "kora-videos"),
  );

class UnsupportedVideoFormatError extends Error {}

const upload = multer({
  storage: multer.diskStorage({
    destination(_req, _file, callback) {
      const directory = getKoraVideoStorageDirectory();
      void mkdir(directory, { recursive: true })
        .then(() => callback(null, directory))
        .catch((error: NodeJS.ErrnoException) => callback(error, directory));
    },
    filename(_req, file, callback) {
      callback(null, `${randomUUID()}${MIME_EXTENSIONS[file.mimetype] ?? ""}`);
    },
  }),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
  fileFilter(_req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    const expectedExtension = MIME_EXTENSIONS[file.mimetype];
    if (!expectedExtension || extension !== expectedExtension) {
      callback(new UnsupportedVideoFormatError());
      return;
    }
    callback(null, true);
  },
});

const uploadSingleVideo = (
  req: Request,
  res: Response,
  next: (error?: unknown) => void,
): void => {
  upload.single("video")(req, res, (error?: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        success: false,
        message: "Video must be 100 MB or smaller",
      });
      return;
    }

    const unsupportedFormat = error instanceof UnsupportedVideoFormatError;
    const statusCode =
      error instanceof multer.MulterError || unsupportedFormat ? 400 : 500;
    res.status(statusCode).json({
      success: false,
      message: unsupportedFormat
        ? "Only MP4 and WebM video files are supported"
        : statusCode === 400
          ? "Invalid video upload"
          : "Failed to receive video upload",
    });
  });
};

const sendVideoFile = (
  fileName: string,
  mimeType: string,
  res: Response,
): void => {
  if (!STORED_FILE_PATTERN.test(fileName)) {
    res.status(404).json({ success: false, message: "Video file not found" });
    return;
  }
  const filePath = path.join(getKoraVideoStorageDirectory(), fileName);
  res.type(mimeType);
  res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) {
      const statusCode =
        "statusCode" in error && typeof error.statusCode === "number"
          ? error.statusCode
          : "code" in error && error.code === "ENOENT"
            ? 404
            : 500;
      res.status(statusCode).json({
        success: false,
        message: statusCode === 404 ? "Video file not found" : "Failed to load video",
      });
    }
  });
};

const isValidVideoContent = async (
  filePath: string,
  mimeType: string,
): Promise<boolean> => {
  if (!ffprobePath) {
    throw new Error("The video probe is unavailable on this platform");
  }
  const expectedFormat = mimeType === "video/mp4" ? "mp4" : "webm";

  return new Promise((resolve) => {
    const probe = spawn(
      ffprobePath,
      [
        "-v",
        "error",
        "-err_detect",
        "explode",
        "-protocol_whitelist",
        "file",
        "-probesize",
        "5000000",
        "-analyzeduration",
        "5000000",
        "-max_alloc",
        "67108864",
        "-count_packets",
        "-show_entries",
        "format=format_name:stream=codec_type,nb_read_packets",
        "-of",
        "json",
        filePath,
      ],
      { stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
    );
    let output = "";
    let outputBytes = 0;
    let settled = false;

    const finish = (isValid: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(isValid);
    };

    const timeout = setTimeout(() => {
      probe.kill();
      finish(false);
    }, PROBE_TIMEOUT_MS);

    probe.stdout.on("data", (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_PROBE_OUTPUT_BYTES) {
        probe.kill();
        finish(false);
        return;
      }
      output += chunk.toString("utf8");
    });

    probe.on("error", () => finish(false));
    probe.on("close", (code) => {
      if (code !== 0 || settled) {
        finish(false);
        return;
      }

      try {
        const result = JSON.parse(output) as {
          format?: { format_name?: string };
          streams?: Array<{ codec_type?: string; nb_read_packets?: string }>;
        };
        const formats = result.format?.format_name?.split(",") ?? [];
        const hasVideoStream = result.streams?.some(
          (stream) =>
            stream.codec_type === "video" &&
            Number(stream.nb_read_packets) > 0,
        );
        finish(formats.includes(expectedFormat) && Boolean(hasVideoStream));
      } catch {
        finish(false);
      }
    });
  });
};

router.get("/published", async (_req, res) => {
  try {
    const videos = await KoraVideo.find({
      published: true,
      deletion_pending: { $ne: true },
    })
      .sort({ created_at: -1 })
      .select("title caption category mime_type created_at");

    return res.status(200).json({
      success: true,
      videos: videos.map((video: IKoraVideo) => ({
        id: video.id,
        title: video.title,
        caption: video.caption,
        category: video.category,
        videoUrl: `/api/kora/videos/${video.id}/stream`,
        created_at: video.created_at,
      })),
    });
  } catch (error) {
    console.error("List published Kora videos error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load videos",
    });
  }
});

router.get("/:id/stream", async (req, res) => {
  try {
    const video = await KoraVideo.findOne({
      _id: req.params.id,
      published: true,
      deletion_pending: { $ne: true },
    }).select("file_name mime_type");

    if (!video) {
      return res.status(404).json({ success: false, message: "Video not found" });
    }

    return sendVideoFile(video.file_name, video.mime_type, res);
  } catch (error) {
    console.error("Stream published Kora video error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load video",
    });
  }
});

router.get("/", adminAuthMiddleware, async (_req, res) => {
  try {
    const videos = await KoraVideo.find({})
      .sort({ created_at: -1 })
      .select("title caption category mime_type published deletion_pending created_at updated_at");
    return res.status(200).json({
      success: true,
      videos: videos.map((video: IKoraVideo) => ({
        id: video.id,
        title: video.title,
        caption: video.caption,
        category: video.category,
        mime_type: video.mime_type,
        published: video.published,
        deletion_pending: video.deletion_pending ?? false,
        created_at: video.created_at,
        updated_at: video.updated_at,
        previewUrl: `/api/kora/videos/${video.id}/preview`,
      })),
    });
  } catch (error) {
    console.error("List admin Kora videos error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load videos",
    });
  }
});

router.get("/:id/preview", adminAuthMiddleware, async (req, res) => {
  try {
    const video = await KoraVideo.findById(req.params.id).select("file_name mime_type");
    if (!video) {
      return res.status(404).json({ success: false, message: "Video not found" });
    }
    return sendVideoFile(video.file_name, video.mime_type, res);
  } catch (error) {
    console.error("Preview admin Kora video error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load video",
    });
  }
});

router.post("/", adminAuthMiddleware, uploadSingleVideo, async (req, res) => {
  const uploadedFile = (
    req as Request & {
      file?: {
        path: string;
        mimetype: string;
        size: number;
        filename: string;
      };
    }
  ).file;
  try {
    if (!uploadedFile) {
      return res.status(400).json({ success: false, message: "A video file is required" });
    }
    if (!(await isValidVideoContent(uploadedFile.path, uploadedFile.mimetype))) {
      await unlink(uploadedFile.path);
      return res.status(400).json({
        success: false,
        message: "The uploaded file is not a valid MP4 or WebM video",
      });
    }
    const { title, caption = "", category } = req.body as Record<string, string>;
    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 80 ||
      typeof caption !== "string" ||
      caption.trim().length > 500 ||
      !CATEGORY_VALUES.includes(category as KoraVideoCategory)
    ) {
      await unlink(uploadedFile.path);
      return res.status(400).json({ success: false, message: "Invalid video metadata" });
    }

    const video = await KoraVideo.create({
      title: title.trim(),
      caption: caption.trim(),
      category,
      file_name: uploadedFile.filename,
      mime_type: uploadedFile.mimetype,
      published: false,
    });

    return res.status(201).json({
      success: true,
      video: {
        id: video.id,
        title: video.title,
        caption: video.caption,
        category: video.category,
        mime_type: video.mime_type,
        published: video.published,
        created_at: video.created_at,
        previewUrl: `/api/kora/videos/${video.id}/preview`,
      },
    });
  } catch (error) {
    if (uploadedFile) {
      await unlink(uploadedFile.path).catch((cleanupError) => {
        console.error("Failed to remove rejected Kora video upload:", cleanupError);
      });
    }
    console.error("Upload Kora video error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to upload video",
    });
  }
});

router.patch("/:id/publish", adminAuthMiddleware, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ success: false, message: "Video not found" });
    }
    if (typeof req.body.published !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "published must be a boolean",
      });
    }
    const video = await KoraVideo.findOneAndUpdate(
      { _id: req.params.id, deletion_pending: { $ne: true } },
      { $set: { published: req.body.published } },
      { new: true, runValidators: true },
    ).select("title caption category published created_at");
    if (!video) {
      return res.status(404).json({ success: false, message: "Video not found" });
    }
    return res.status(200).json({ success: true, video });
  } catch (error) {
    console.error("Update Kora video publication error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update video publication",
    });
  }
});

router.delete("/:id", adminAuthMiddleware, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ success: false, message: "Video not found" });
    }
    const video = await KoraVideo.findById(req.params.id).select("file_name");
    if (!video) {
      return res.status(200).json({ success: true, message: "Video already deleted" });
    }
    if (!STORED_FILE_PATTERN.test(video.file_name)) {
      return res.status(500).json({
        success: false,
        message: "Stored video filename is invalid",
      });
    }

    const pendingVideo = await KoraVideo.findByIdAndUpdate(
      req.params.id,
      { $set: { published: false, deletion_pending: true } },
      { new: true },
    ).select("file_name");
    if (!pendingVideo) {
      return res.status(200).json({ success: true, message: "Video already deleted" });
    }

    try {
      await unlink(path.join(getKoraVideoStorageDirectory(), pendingVideo.file_name));
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") {
        throw error;
      }
    }

    const deletion = await KoraVideo.deleteOne({
      _id: req.params.id,
      deletion_pending: true,
    });
    if (deletion.deletedCount === 0) {
      const remainingVideo = await KoraVideo.findById(req.params.id).select("_id");
      if (remainingVideo) {
        throw new Error("Kora video metadata could not be deleted");
      }
    }
    return res.status(200).json({ success: true, message: "Video deleted" });
  } catch (error) {
    console.error("Delete Kora video error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete video",
    });
  }
});

export default router;
