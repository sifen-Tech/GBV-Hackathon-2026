import fs from "fs/promises";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import type { RagFileType } from "../../models/RagDocument";
import { normalizeText } from "./languageService";

export async function extractTextFromBuffer(
  buffer: Buffer,
  fileType: RagFileType,
): Promise<string> {
  if (!buffer || buffer.length === 0) {
    throw new Error("Uploaded file is empty.");
  }

  let raw = "";

  if (fileType === "pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      raw = result.text || "";
    } finally {
      await parser.destroy().catch(() => {});
    }
  } else if (fileType === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    raw = result.value || "";
  } else if (fileType === "txt") {
    raw = buffer.toString("utf8").replace(/^\uFEFF/, "");
  } else {
    throw new Error("Unsupported file type. Only PDF, DOCX, and TXT are supported.");
  }

  const cleaned = normalizeText(raw);
  if (!cleaned) {
    throw new Error(
      "No readable text could be extracted from the uploaded file.",
    );
  }

  return cleaned;
}

export async function extractTextFromFile(
  filePath: string,
  fileType: RagFileType,
): Promise<string> {
  const buffer = await fs.readFile(filePath);
  return extractTextFromBuffer(buffer, fileType);
}
