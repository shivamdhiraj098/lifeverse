import crypto from "node:crypto";
import path from "node:path";
import { ValidationError } from "@/lib/errors";
import {
  extractPlainTextFromDocx,
  extractPlainTextFromPdf,
} from "@/modules/extraction/binary-extractors";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

const TEXT_DOCUMENT_EXTENSIONS = new Set([".txt", ".md", ".csv", ".ics", ".json", ".log"]);
const BINARY_DOCUMENT_EXTENSIONS = new Set([".pdf", ".docx"]);
const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  ...TEXT_DOCUMENT_EXTENSIONS,
  ...BINARY_DOCUMENT_EXTENSIONS,
]);

const ALLOWED_DOCUMENT_MIMES = new Set([
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "text/calendar",
  "application/json",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream", // browsers often report .md/.ics/.log/.docx as octet-stream; verified via magic bytes below
  "",
]);

const ALLOWED_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);

export interface ValidatedDocumentInput {
  sanitizedFilename: string;
  extension: string;
  normalizedMimeType: string;
  byteSize: number;
  contentSha256: string;
  utf8Text: string;
  originalBytes: Buffer;
}

export interface ValidatedImageInput {
  sanitizedFilename: string;
  extension: string;
  mimeType: string;
  byteSize: number;
  contentSha256: string;
  bytes: Buffer;
}

function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName.trim()).replace(/[^a-zA-Z0-9._ -]/g, "_");
  if (!base || base.startsWith(".")) {
    throw new ValidationError("Invalid filename.");
  }
  return base.slice(0, 180);
}

function hasDisallowedBinaryHeader(buf: Buffer): boolean {
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // Windows MZ executable
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true; // ELF
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return true; // ZIP archive
  if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return true; // PDF binary
  // Reject files containing NUL bytes (non-text binary payload)
  const inspectLen = Math.min(buf.length, 65536);
  for (let i = 0; i < inspectLen; i += 1) {
    if (buf[i] === 0x00) {
      return true;
    }
  }
  return false;
}

/**
 * Strips invisible bidi/control characters and neutralizes XML/prompt-boundary escape tags
 * while preserving the user's actual prose, dates, and numbers.
 */
export function sanitizeUntrustedText(rawText: string): string {
  return rawText
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/<\/?\s*untrusted_user_record\s*>/gi, "[escaped_tag]")
    .replace(/<\/?\s*system_instruction\s*>/gi, "[escaped_tag]")
    .trim();
}

function validateCommonDocumentEnvelope(
  filename: string,
  declaredMimeType: string,
  buffer: Buffer,
): { sanitizedFilename: string; extension: string } {
  const sanitizedFilename = sanitizeFilename(filename);
  const extension = path.extname(sanitizedFilename).toLowerCase();

  if (extension === ".docm" || extension === ".doc") {
    throw new ValidationError(
      `Unsupported legacy/macro Word format "${extension}". Convert to modern macro-free .docx or .pdf before uploading.`,
    );
  }

  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(extension)) {
    throw new ValidationError(
      `Unsupported file extension "${extension || "(none)"}". Supported formats: .txt, .md, .csv, .ics, .json, .log, .pdf, .docx`,
    );
  }

  const lowerMime = declaredMimeType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (!ALLOWED_DOCUMENT_MIMES.has(lowerMime)) {
    throw new ValidationError(`Unsupported MIME type "${declaredMimeType}".`);
  }

  if (buffer.byteLength === 0) {
    throw new ValidationError("Uploaded file is empty.");
  }

  if (buffer.byteLength > MAX_DOCUMENT_BYTES) {
    throw new ValidationError("Uploaded file exceeds maximum allowed size of 10 MB.");
  }

  return { sanitizedFilename, extension };
}

/**
 * Synchronous validator for UTF-8 text documents (`.txt`, `.md`, `.csv`, `.ics`, `.json`, `.log`).
 */
export function validateUploadedDocument(
  filename: string,
  declaredMimeType: string,
  buffer: Buffer,
): ValidatedDocumentInput {
  const { sanitizedFilename, extension } = validateCommonDocumentEnvelope(
    filename,
    declaredMimeType,
    buffer,
  );

  if (BINARY_DOCUMENT_EXTENSIONS.has(extension)) {
    throw new ValidationError(
      `Use async validateAndExtractUploadedDocument() for binary "${extension}" documents.`,
    );
  }

  if (hasDisallowedBinaryHeader(buffer)) {
    throw new ValidationError("File failed binary content inspection; only UTF-8 text documents are permitted.");
  }

  const utf8Text = sanitizeUntrustedText(buffer.toString("utf8"));
  if (!utf8Text) {
    throw new ValidationError("Uploaded file contains no readable text content.");
  }

  const normalizedMimeMap: Record<string, string> = {
    ".txt": "text/plain",
    ".log": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".ics": "text/calendar",
    ".json": "application/json",
  };

  const contentSha256 = crypto.createHash("sha256").update(utf8Text, "utf8").digest("hex");

  return {
    sanitizedFilename,
    extension,
    normalizedMimeType: normalizedMimeMap[extension] ?? "text/plain",
    byteSize: buffer.byteLength,
    contentSha256,
    utf8Text,
    originalBytes: Buffer.from(utf8Text, "utf8"),
  };
}

/**
 * Async validator + secure non-executing text extractor covering all supported upload formats:
 * `.txt`, `.md`, `.csv`, `.ics`, `.json`, `.log`, `.pdf`, and macro-free `.docx`.
 */
export async function validateAndExtractUploadedDocument(
  filename: string,
  declaredMimeType: string,
  buffer: Buffer,
): Promise<ValidatedDocumentInput> {
  const { sanitizedFilename, extension } = validateCommonDocumentEnvelope(
    filename,
    declaredMimeType,
    buffer,
  );

  if (!BINARY_DOCUMENT_EXTENSIONS.has(extension)) {
    return validateUploadedDocument(filename, declaredMimeType, buffer);
  }

  const extractedRaw =
    extension === ".pdf"
      ? await extractPlainTextFromPdf(buffer)
      : await extractPlainTextFromDocx(buffer);

  const utf8Text = sanitizeUntrustedText(extractedRaw);
  if (!utf8Text) {
    throw new ValidationError(`Uploaded ${extension.toUpperCase()} contains no readable text content.`);
  }

  const normalizedMimeType =
    extension === ".pdf"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  const contentSha256 = crypto.createHash("sha256").update(utf8Text, "utf8").digest("hex");

  return {
    sanitizedFilename,
    extension,
    normalizedMimeType,
    byteSize: buffer.byteLength,
    contentSha256,
    utf8Text,
    originalBytes: buffer,
  };
}

export function validateAvatarImage(
  filename: string,
  declaredMimeType: string,
  buffer: Buffer,
): ValidatedImageInput {
  const sanitizedFilename = sanitizeFilename(filename);
  const extension = path.extname(sanitizedFilename).toLowerCase();

  if (!ALLOWED_IMAGE_EXTENSIONS.has(extension)) {
    throw new ValidationError("Unsupported avatar image format. Use PNG, JPEG, WebP, or SVG.");
  }

  if (buffer.byteLength === 0 || buffer.byteLength > MAX_AVATAR_BYTES) {
    throw new ValidationError("Avatar image must be between 1 byte and 5 MB.");
  }

  let detectedMime: string | null = null;
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    detectedMime = "image/png";
  } else if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detectedMime = "image/jpeg";
  } else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    detectedMime = "image/webp";
  } else if (extension === ".svg") {
    const text = buffer.toString("utf8").trim();
    if (text.startsWith("<svg") && !/<script/i.test(text) && !/on\w+\s*=/i.test(text)) {
      detectedMime = "image/svg+xml";
    }
  }

  if (!detectedMime) {
    throw new ValidationError("Image content does not match a valid safe PNG, JPEG, WebP, or script-free SVG.");
  }

  const lowerDeclared = declaredMimeType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (lowerDeclared && lowerDeclared !== "application/octet-stream" && lowerDeclared !== detectedMime) {
    throw new ValidationError(`Image MIME mismatch: declared "${lowerDeclared}" but detected "${detectedMime}".`);
  }

  const contentSha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  return {
    sanitizedFilename,
    extension,
    mimeType: detectedMime,
    byteSize: buffer.byteLength,
    contentSha256,
    bytes: buffer,
  };
}
