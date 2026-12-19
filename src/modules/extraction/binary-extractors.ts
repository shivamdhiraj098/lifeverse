import JSZip from "jszip";
import mammoth from "mammoth";
import { extractText, getMeta } from "unpdf";
import { ValidationError } from "@/lib/errors";

export const MAX_PDF_PAGES = 100;
export const MAX_EXTRACTED_CHARS = 500_000;
export const DEFAULT_PARSER_TIMEOUT_MS = 15_000;
export const MAX_DOCX_COMPRESSION_RATIO = 100;
const MAX_DOCX_ENTRIES = 250;
const MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB zip-bomb guard

export interface BinaryParserOptions {
  timeoutMs?: number;
}

/**
 * Enforces an explicit wall-clock timeout around potentially expensive binary parsing
 * operations and always clears its timer so no dangling handles leak.
 */
export async function withParserTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const safeTimeoutMs = Math.max(1, timeoutMs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new ValidationError(
              `${label} exceeded safe parsing timeout (${safeTimeoutMs}ms) and was aborted.`,
            ),
          );
        }, safeTimeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function measureZipEntryBounded(entry: JSZip.JSZipObject, remainingBytes: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    let bytesRead = 0;
    let settled = false;
    const stream = entry.nodeStream("nodebuffer");

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      if ("destroy" in stream && typeof stream.destroy === "function") {
        stream.destroy();
      }
      reject(err);
    };

    stream.on("data", (chunk: Buffer | Uint8Array) => {
      bytesRead += chunk.byteLength;
      if (bytesRead > remainingBytes) {
        fail(
          new ValidationError("DOCX archive exceeds safe uncompressed size limit (25 MB)."),
        );
      }
    });
    stream.on("error", () => {
      fail(new ValidationError("Malformed or corrupted DOCX archive entry."));
    });
    stream.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(bytesRead);
    });
  });
}

export function isPdfMagicHeader(buffer: Buffer): boolean {
  return (
    buffer.byteLength >= 5 &&
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d // -
  );
}

export function isZipMagicHeader(buffer: Buffer): boolean {
  return (
    buffer.byteLength >= 4 &&
    buffer[0] === 0x50 && // P
    buffer[1] === 0x4b && // K
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

/**
 * Extracts plain text from a PDF buffer using `unpdf` (serverless pure-JS PDF.js build).
 * Executes NO embedded scripts/actions, validates PDF magic bytes, blocks encrypted files,
 * enforces an explicit parser timeout, and caps page count & output length.
 */
export async function extractPlainTextFromPdf(
  buffer: Buffer,
  options: BinaryParserOptions = {},
): Promise<string> {
  if (!isPdfMagicHeader(buffer)) {
    throw new ValidationError("File failed PDF signature check (%PDF- header missing).");
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_PARSER_TIMEOUT_MS;

  try {
    return await withParserTimeout(
      (async () => {
        const uint8Copy = new Uint8Array(buffer);
        const meta = await getMeta(new Uint8Array(buffer)).catch(() => null);
        if (meta?.info?.EncryptFilterName) {
          throw new ValidationError("Encrypted or password-protected PDFs are not supported.");
        }

        const result = await extractText(uint8Copy, { mergePages: false });
        if (result.totalPages > MAX_PDF_PAGES) {
          throw new ValidationError(
            `PDF exceeds maximum allowed page count (${MAX_PDF_PAGES} pages). Split the file and upload incrementally.`,
          );
        }

        const merged = result.text
          .map((pageText) => pageText.trim())
          .filter(Boolean)
          .join("\n\n");

        if (!merged) {
          throw new ValidationError(
            "No extractable text found in PDF (scanned image-only PDFs require OCR before upload).",
          );
        }

        return merged.slice(0, MAX_EXTRACTED_CHARS);
      })(),
      timeoutMs,
      "PDF parser",
    );
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError("Malformed or unreadable PDF document.");
  }
}

/**
 * Safely validates and extracts plain text from an OOXML `.docx` archive:
 * 1. Verifies ZIP magic header (`PK\x03\x04`).
 * 2. Inspects archive entries with `jszip` BEFORE calling `mammoth`:
 *    - Enforces entry-count, bounded streaming decompression, total uncompressed size (25 MB),
 *      and compression-ratio limits (zip-bomb defense even against spoofed ZIP headers).
 *    - Rejects any macro payloads (`vbaProject.bin`, `vbaData.xml`).
 *    - Requires `word/document.xml` (rejects arbitrary ZIP archives renamed to `.docx`).
 * 3. Wraps archive inspection and `mammoth.extractRawText` inside an explicit parser timeout.
 * 4. Extracts raw plain text only (no HTML/script rendering).
 */
export async function extractPlainTextFromDocx(
  buffer: Buffer,
  options: BinaryParserOptions = {},
): Promise<string> {
  if (!isZipMagicHeader(buffer)) {
    throw new ValidationError("File failed DOCX archive signature check.");
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_PARSER_TIMEOUT_MS;

  try {
    return await withParserTimeout(
      (async () => {
        let zip: JSZip;
        try {
          zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
        } catch {
          throw new ValidationError("Malformed or corrupted DOCX archive.");
        }

        const entries = Object.values(zip.files);
        if (entries.length > MAX_DOCX_ENTRIES) {
          throw new ValidationError(
            "DOCX archive contains too many internal entries and was rejected for safety.",
          );
        }

        let hasWordDocument = false;
        let totalUncompressedBytes = 0;

        for (const entry of entries) {
          const lowerName = entry.name.toLowerCase();
          if (lowerName.includes("vbaproject.bin") || lowerName.includes("vbadata.xml")) {
            throw new ValidationError("Macro-enabled Word documents are not permitted.");
          }
          if (lowerName === "word/document.xml") {
            hasWordDocument = true;
          }
          if (!entry.dir) {
            const internalMeta = (
              entry as { _data?: { compressedSize?: number; uncompressedSize?: number } }
            )._data;
            const compressedSize = internalMeta?.compressedSize;
            const declaredUncompressed = internalMeta?.uncompressedSize;

            if (
              typeof compressedSize === "number" &&
              compressedSize > 0 &&
              typeof declaredUncompressed === "number" &&
              declaredUncompressed > 1024 &&
              declaredUncompressed / compressedSize > MAX_DOCX_COMPRESSION_RATIO
            ) {
              throw new ValidationError(
                "DOCX entry exceeded safe compression ratio limit (possible zip bomb).",
              );
            }

            const remaining = MAX_DOCX_UNCOMPRESSED_BYTES - totalUncompressedBytes;
            if (remaining <= 0) {
              throw new ValidationError("DOCX archive exceeds safe uncompressed size limit (25 MB).");
            }

            // Stream-count inflated bytes so spoofed ZIP header sizes cannot bypass limits.
            const actualBytes = await measureZipEntryBounded(entry, remaining);
            if (
              typeof compressedSize === "number" &&
              compressedSize > 0 &&
              actualBytes > 1024 &&
              actualBytes / compressedSize > MAX_DOCX_COMPRESSION_RATIO
            ) {
              throw new ValidationError(
                "DOCX entry exceeded safe compression ratio limit (possible zip bomb).",
              );
            }

            totalUncompressedBytes += actualBytes;
            if (totalUncompressedBytes > MAX_DOCX_UNCOMPRESSED_BYTES) {
              throw new ValidationError("DOCX archive exceeds safe uncompressed size limit (25 MB).");
            }
          }
        }

        if (!hasWordDocument) {
          throw new ValidationError(
            "Archive is not a valid DOCX document (missing word/document.xml).",
          );
        }

        const extracted = await mammoth.extractRawText({ buffer });
        const raw = extracted.value.trim();
        if (!raw) {
          throw new ValidationError("DOCX document contains no readable text content.");
        }
        return raw.slice(0, MAX_EXTRACTED_CHARS);
      })(),
      timeoutMs,
      "DOCX parser",
    );
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError("Unable to extract text from DOCX document.");
  }
}
