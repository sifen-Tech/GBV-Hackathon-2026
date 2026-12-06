import fs from "fs/promises";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import type { RagFileType } from "../../models/RagDocument";
import { normalizeText } from "./languageService";

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedDocument {
  text: string;
  pages?: ExtractedPage[];
  pageCount?: number;
}

export async function extractStructuredFromBuffer(
  buffer: Buffer,
  fileType: RagFileType,
): Promise<ExtractedDocument> {
  if (!buffer || buffer.length === 0) {
    throw new Error("Uploaded file is empty.");
  }

  let raw = "";
  let extractedPages: ExtractedPage[] | undefined;
  let pageCount: number | undefined;

  if (fileType === "pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      if (Array.isArray(result.pages) && result.pages.length > 0) {
        const cleanedPages = result.pages
          .map((p: { num?: number; text?: string }, idx: number) => ({
            pageNumber: Number(p?.num) || idx + 1,
            text: normalizeText(p?.text || ""),
          }))
          .filter((p) => p.text.length > 0);
        if (cleanedPages.length > 0) {
          extractedPages = cleanedPages;
          pageCount = Number(result.total) || cleanedPages.length;
          raw = cleanedPages.map((p) => p.text).join("\n\n");
        }
      }
      if (!raw) {
        raw = (result.text || "").replace(/\n*--\s*\d+\s+of\s+\d+\s*--\n*/gi, "\n\n");
      }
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

  return {
    text: cleaned,
    pages: extractedPages,
    pageCount,
  };
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  fileType: RagFileType,
): Promise<string> {
  const result = await extractStructuredFromBuffer(buffer, fileType);
  return result.text;
}

export async function extractStructuredFromFile(
  filePath: string,
  fileType: RagFileType,
): Promise<ExtractedDocument> {
  const buffer = await fs.readFile(filePath);
  return extractStructuredFromBuffer(buffer, fileType);
}

export async function extractTextFromFile(
  filePath: string,
  fileType: RagFileType,
): Promise<string> {
  const buffer = await fs.readFile(filePath);
  return extractTextFromBuffer(buffer, fileType);
}
