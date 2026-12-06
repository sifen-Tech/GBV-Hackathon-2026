import fs from "fs/promises";
import path from "path";
import type { Response } from "express";
import { Admin } from "../models/Admin";
import RagChunk from "../models/RagChunk";
import RagDocument, {
  type RagCategory,
  type RagLanguage,
} from "../models/RagDocument";
import type { MulterFile } from "multer";
import type { AdminRequest as BaseAdminRequest } from "../middleware/adminAuthMiddleware";
import {
  isSupportedLanguage,
} from "../services/rag/languageService";
import {
  deleteRagDocumentAndChunks,
  isValidCategory,
  processRagDocument,
  resolveFileType,
  syncChunkMetadataForDocument,
} from "../services/rag/ragIngestionService";

type AdminRequest = BaseAdminRequest & {
  file?: MulterFile & { path: string };
};

function parseOptionalBoolean(val: unknown, fallback?: boolean): boolean | undefined {
  if (typeof val === "boolean") return val;
  if (val === "true") return true;
  if (val === "false") return false;
  return fallback;
}

async function resolveAdminIdentity(req: AdminRequest) {
  const adminId = req.admin?.admin_id || "ADMIN";
  const adminDoc = await Admin.findOne({ admin_id: adminId })
    .select("admin_id name email")
    .lean();
  return {
    adminId,
    adminName: adminDoc?.name || "Administrator",
    adminEmail: adminDoc?.email || "",
  };
}

export async function uploadRagDocument(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    if (!req.file) {
      res.status(400).json({
        success: false,
        message: "Please upload a PDF, DOCX, or TXT file.",
      });
      return;
    }

    const fileType = resolveFileType(req.file.originalname, req.file.mimetype);
    if (!fileType) {
      await fs.unlink(req.file.path).catch(() => {});
      res.status(400).json({
        success: false,
        message: "Only PDF, DOCX, and TXT files are supported.",
      });
      return;
    }

    const {
      title,
      description = "",
      language = "auto",
      category = "auto",
      approved,
      active,
    } = req.body ?? {};

    if (!title || typeof title !== "string" || !title.trim()) {
      await fs.unlink(req.file.path).catch(() => {});
      res.status(400).json({
        success: false,
        message: "Document title is required.",
      });
      return;
    }

    if (language !== "auto" && !isSupportedLanguage(language)) {
      await fs.unlink(req.file.path).catch(() => {});
      res.status(400).json({
        success: false,
        message: "Language must be en, am, om, ti, or auto.",
      });
      return;
    }

    if (category !== "auto" && !isValidCategory(category)) {
      await fs.unlink(req.file.path).catch(() => {});
      res.status(400).json({
        success: false,
        message:
          "Category must be legal, psychological, medical, safety, general_support, or auto.",
      });
      return;
    }

    const adminInfo = await resolveAdminIdentity(req);
    const initialLang: RagLanguage =
      language !== "auto" && isSupportedLanguage(language) ? language : "en";
    const initialCategory: RagCategory =
      category !== "auto" && isValidCategory(category)
        ? category
        : "general_support";

    const doc = await RagDocument.create({
      title: title.trim(),
      description: typeof description === "string" ? description.trim() : "",
      originalFileName: req.file.originalname,
      fileType,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      filePath: req.file.path,
      language: initialLang,
      detectedLanguage: initialLang,
      languageSource: language === "auto" ? "auto" : "manual",
      category: initialCategory,
      detectedCategory: initialCategory,
      categorySource: category === "auto" ? "auto" : "manual",
      status: "processing",
      approved: parseOptionalBoolean(approved, true) ?? true,
      active: parseOptionalBoolean(active, true) ?? true,
      uploadedByAdminId: adminInfo.adminId,
      uploadedByAdminName: adminInfo.adminName,
      uploadedByAdminEmail: adminInfo.adminEmail,
    });

    const processed = await processRagDocument(doc, {
      requestedLanguage: language,
      requestedCategory: category,
    });

    res.status(processed.status === "ready" ? 201 : 422).json({
      success: processed.status === "ready",
      message:
        processed.status === "ready"
          ? "Document uploaded and indexed successfully."
          : processed.errorMessage || "Document uploaded but processing failed.",
      document: processed,
    });
  } catch (error) {
    if (req.file?.path) {
      await fs.unlink(req.file.path).catch(() => {});
    }
    console.error("Upload RAG document error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to upload RAG document.",
    });
  }
}

export async function listRagDocuments(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const { status, category, language, active, approved, search } = req.query;
    const query: Record<string, unknown> = {};

    if (typeof status === "string" && ["processing", "ready", "failed"].includes(status)) {
      query.status = status;
    }
    if (typeof category === "string" && isValidCategory(category)) {
      query.category = category;
    }
    if (typeof language === "string" && isSupportedLanguage(language)) {
      query.language = language;
    }
    if (active === "true" || active === "false") {
      query.active = active === "true";
    }
    if (approved === "true" || approved === "false") {
      query.approved = approved === "true";
    }
    if (typeof search === "string" && search.trim()) {
      const regex = { $regex: search.trim(), $options: "i" };
      query.$or = [
        { title: regex },
        { description: regex },
        { originalFileName: regex },
        { uploadedByAdminName: regex },
      ];
    }

    const [documents, totalCount, readyCount, failedCount, activeApprovedCount, totalChunks] =
      await Promise.all([
        RagDocument.find(query).sort({ createdAt: -1 }).lean(),
        RagDocument.countDocuments(),
        RagDocument.countDocuments({ status: "ready" }),
        RagDocument.countDocuments({ status: "failed" }),
        RagDocument.countDocuments({
          status: "ready",
          active: true,
          approved: true,
        }),
        RagChunk.countDocuments(),
      ]);

    res.status(200).json({
      success: true,
      documents,
      summary: {
        total: totalCount,
        ready: readyCount,
        failed: failedCount,
        processing: Math.max(0, totalCount - readyCount - failedCount),
        retrievable: activeApprovedCount,
        totalChunks,
      },
    });
  } catch (error) {
    console.error("List RAG documents error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load RAG documents.",
    });
  }
}

export async function getRagDocument(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const id = String(req.params.id || "").trim();
    const document = await RagDocument.findById(id).lean();
    if (!document) {
      res.status(404).json({
        success: false,
        message: "RAG document not found.",
      });
      return;
    }

    const chunks = await RagChunk.find({ documentId: document._id })
      .select(
        "chunkIndex sectionTitle topic content language category approved active charCount tokenEstimate embeddingModel embeddingDimensions metadata",
      )
      .sort({ chunkIndex: 1 })
      .limit(50)
      .lean();

    res.status(200).json({
      success: true,
      document,
      chunks,
    });
  } catch (error) {
    console.error("Get RAG document error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load RAG document.",
    });
  }
}

export async function updateRagDocument(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const id = String(req.params.id || "").trim();
    const document = await RagDocument.findById(id);

    if (!document) {
      if (req.file?.path) {
        await fs.unlink(req.file.path).catch(() => {});
      }
      res.status(404).json({
        success: false,
        message: "RAG document not found.",
      });
      return;
    }

    const { title, description, language, category, approved, active } =
      req.body ?? {};

    if (typeof title === "string" && title.trim()) {
      document.title = title.trim();
    }
    if (typeof description === "string") {
      document.description = description.trim();
    }

    let requestedLanguage: string | undefined;
    if (typeof language === "string") {
      if (language === "auto") {
        document.languageSource = "auto";
        requestedLanguage = "auto";
      } else if (isSupportedLanguage(language)) {
        document.language = language;
        document.languageSource = "manual";
        requestedLanguage = language;
      } else {
        if (req.file?.path) await fs.unlink(req.file.path).catch(() => {});
        res.status(400).json({
          success: false,
          message: "Language must be en, am, om, ti, or auto.",
        });
        return;
      }
    }

    let requestedCategory: string | undefined;
    if (typeof category === "string") {
      if (category === "auto") {
        document.categorySource = "auto";
        requestedCategory = "auto";
      } else if (isValidCategory(category)) {
        document.category = category;
        document.categorySource = "manual";
        requestedCategory = category;
      } else {
        if (req.file?.path) await fs.unlink(req.file.path).catch(() => {});
        res.status(400).json({
          success: false,
          message: "Invalid document category.",
        });
        return;
      }
    }

    const parsedApproved = parseOptionalBoolean(approved);
    if (parsedApproved !== undefined) {
      document.approved = parsedApproved;
    }
    const parsedActive = parseOptionalBoolean(active);
    if (parsedActive !== undefined) {
      document.active = parsedActive;
    }

    if (req.file) {
      const fileType = resolveFileType(req.file.originalname, req.file.mimetype);
      if (!fileType) {
        await fs.unlink(req.file.path).catch(() => {});
        res.status(400).json({
          success: false,
          message: "Only PDF, DOCX, and TXT files are supported.",
        });
        return;
      }

      const oldPath = document.filePath;
      document.originalFileName = req.file.originalname;
      document.fileType = fileType;
      document.mimeType = req.file.mimetype;
      document.fileSizeBytes = req.file.size;
      document.filePath = req.file.path;

      const adminInfo = await resolveAdminIdentity(req);
      document.uploadedByAdminId = adminInfo.adminId;
      document.uploadedByAdminName = adminInfo.adminName;
      document.uploadedByAdminEmail = adminInfo.adminEmail;

      await document.save();
      if (oldPath && oldPath !== req.file.path) {
        await fs.unlink(oldPath).catch(() => {});
      }

      const reprocessed = await processRagDocument(document, {
        requestedLanguage,
        requestedCategory,
      });

      res.status(reprocessed.status === "ready" ? 200 : 422).json({
        success: reprocessed.status === "ready",
        message:
          reprocessed.status === "ready"
            ? "Document replaced and re-indexed successfully."
            : reprocessed.errorMessage || "Document replacement processing failed.",
        document: reprocessed,
      });
      return;
    }

    await document.save();
    await syncChunkMetadataForDocument(document);

    res.status(200).json({
      success: true,
      message: "Document updated successfully.",
      document,
    });
  } catch (error) {
    if (req.file?.path) {
      await fs.unlink(req.file.path).catch(() => {});
    }
    console.error("Update RAG document error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update RAG document.",
    });
  }
}

export async function toggleRagDocumentActive(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const id = String(req.params.id || "").trim();
    const document = await RagDocument.findById(id);
    if (!document) {
      res.status(404).json({ success: false, message: "RAG document not found." });
      return;
    }

    const nextActive = parseOptionalBoolean(req.body?.active, !document.active);
    document.active = Boolean(nextActive);
    await document.save();
    await syncChunkMetadataForDocument(document);

    res.status(200).json({
      success: true,
      message: `Document ${document.active ? "activated" : "deactivated"} successfully.`,
      document,
    });
  } catch (error) {
    console.error("Toggle RAG document active error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to toggle document active state.",
    });
  }
}

export async function toggleRagDocumentApproved(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const id = String(req.params.id || "").trim();
    const document = await RagDocument.findById(id);
    if (!document) {
      res.status(404).json({ success: false, message: "RAG document not found." });
      return;
    }

    const nextApproved = parseOptionalBoolean(
      req.body?.approved,
      !document.approved,
    );
    document.approved = Boolean(nextApproved);
    await document.save();
    await syncChunkMetadataForDocument(document);

    res.status(200).json({
      success: true,
      message: `Document ${document.approved ? "approved" : "unapproved"} successfully.`,
      document,
    });
  } catch (error) {
    console.error("Toggle RAG document approval error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update document approval status.",
    });
  }
}

export async function reprocessRagDocument(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const id = String(req.params.id || "").trim();
    const document = await RagDocument.findById(id);
    if (!document) {
      res.status(404).json({ success: false, message: "RAG document not found." });
      return;
    }

    const reprocessed = await processRagDocument(document);
    res.status(reprocessed.status === "ready" ? 200 : 422).json({
      success: reprocessed.status === "ready",
      message:
        reprocessed.status === "ready"
          ? "Document reprocessed successfully."
          : reprocessed.errorMessage || "Document reprocessing failed.",
      document: reprocessed,
    });
  } catch (error) {
    console.error("Reprocess RAG document error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to reprocess document.",
    });
  }
}

export async function deleteRagDocument(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const id = String(req.params.id || "").trim();
    const document = await RagDocument.findById(id);
    if (!document) {
      res.status(404).json({ success: false, message: "RAG document not found." });
      return;
    }

    await deleteRagDocumentAndChunks(document);

    res.status(200).json({
      success: true,
      message: "Document and associated vector chunks deleted successfully.",
    });
  } catch (error) {
    console.error("Delete RAG document error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete RAG document.",
    });
  }
}

export async function viewRagDocumentFile(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const id = String(req.params.id || "").trim();
    const document = await RagDocument.findById(id).lean();
    if (!document || !document.filePath) {
      res.status(404).json({ success: false, message: "Document file not found." });
      return;
    }

    const resolved = path.resolve(document.filePath);
    res.sendFile(resolved, (err) => {
      if (err && !res.headersSent) {
        res.status(404).json({
          success: false,
          message: "Stored document file could not be found on disk.",
        });
      }
    });
  } catch (error) {
    console.error("View RAG document file error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load document file.",
    });
  }
}
