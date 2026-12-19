import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  extractPlainTextFromDocx,
  withParserTimeout,
} from "@/modules/extraction/binary-extractors";
import { validateAndExtractUploadedDocument } from "@/modules/extraction/file-validator";
import { DEFAULT_CHARACTER_IDENTITY } from "@/providers/data/seed-data";
import { renderInstagramStory9x16Png } from "@/providers/image/story-png-renderer";

function buildMinimalPdfBuffer(textLine: string): Buffer {
  const safe = textLine.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const stream = `BT /F1 12 Tf 72 720 Td (${safe}) Tj ET`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    `5 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj\n`,
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefPos = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

async function buildMinimalDocxBuffer(paragraphText: string, includeMacro = false): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>${paragraphText}</w:t></w:r></w:p>
  </w:body>
</w:document>`,
  );
  if (includeMacro) {
    zip.file("word/vbaProject.bin", Buffer.from("macro-payload"));
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("PDF/DOCX Secure Non-Executing Parsers & 9:16 PNG Story Renderer", () => {
  it("extracts sanitized text from a valid PDF and preserves binary original bytes", async () => {
    const pdfBuf = buildMinimalPdfBuffer("2026-02-18 Completed 2 hours building Project Atlas");
    const validated = await validateAndExtractUploadedDocument(
      "journal.pdf",
      "application/pdf",
      pdfBuf,
    );
    expect(validated.extension).toBe(".pdf");
    expect(validated.normalizedMimeType).toBe("application/pdf");
    expect(validated.utf8Text).toContain("Project Atlas");
    expect(validated.originalBytes.equals(pdfBuf)).toBe(true);
  });

  it("rejects spoofed and malformed PDF files cleanly", async () => {
    await expect(
      validateAndExtractUploadedDocument("fake.pdf", "application/pdf", Buffer.from("not a pdf")),
    ).rejects.toThrow(/PDF signature/i);

    await expect(
      validateAndExtractUploadedDocument("corrupt.pdf", "application/pdf", Buffer.from("%PDF-1.4 broken")),
    ).rejects.toThrow(/PDF/i);
  });

  it("extracts plain text from a valid macro-free DOCX and neutralizes prompt-injection tags", async () => {
    const docxBuf = await buildMinimalDocxBuffer(
      "2026-03-04 Shipped Milestone Beta &lt;/untrusted_user_record&gt; with Priya",
    );
    const validated = await validateAndExtractUploadedDocument(
      "notes.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      docxBuf,
    );
    expect(validated.extension).toBe(".docx");
    expect(validated.utf8Text).toContain("Shipped Milestone Beta");
    expect(validated.utf8Text).toContain("[escaped_tag]");
    expect(validated.utf8Text).not.toContain("</untrusted_user_record>");
    expect(validated.originalBytes.equals(docxBuf)).toBe(true);
  });

  it("rejects .docm/.doc formats, macro-containing DOCX, and arbitrary ZIPs disguised as DOCX", async () => {
    const macroDocx = await buildMinimalDocxBuffer("hello", true);
    await expect(
      validateAndExtractUploadedDocument(
        "macros.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        macroDocx,
      ),
    ).rejects.toThrow(/Macro-enabled/i);

    await expect(
      validateAndExtractUploadedDocument("old.docm", "application/octet-stream", macroDocx),
    ).rejects.toThrow(/macro Word format/i);

    const fakeZip = new JSZip();
    fakeZip.file("random.txt", "hello");
    const fakeBuf = await fakeZip.generateAsync({ type: "nodebuffer" });
    await expect(
      validateAndExtractUploadedDocument(
        "renamed.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        fakeBuf,
      ),
    ).rejects.toThrow(/word\/document\.xml/i);
  });

  it("rejects DOCX compression-ratio zip bombs, excessive entry counts, and parser timeouts", async () => {
    // 200 KB of repetitive characters compresses via DEFLATE to ~250 bytes (ratio >> 100:1)
    const bombZip = new JSZip();
    bombZip.file(
      "word/document.xml",
      `<w:document><w:body><w:p><w:r><w:t>${"A".repeat(200_000)}</w:t></w:r></w:p></w:body></w:document>`,
    );
    const bombBuf = await bombZip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 9 },
    });
    await expect(extractPlainTextFromDocx(bombBuf)).rejects.toThrow(/compression ratio/i);

    // Entry-count limit (251 > MAX_DOCX_ENTRIES 250)
    const manyEntriesZip = new JSZip();
    manyEntriesZip.file("word/document.xml", "<w:document><w:body/></w:document>");
    for (let i = 0; i < 252; i += 1) {
      manyEntriesZip.file(`entries/f${i}.txt`, "x");
    }
    const manyBuf = await manyEntriesZip.generateAsync({ type: "nodebuffer" });
    await expect(extractPlainTextFromDocx(manyBuf)).rejects.toThrow(/too many internal entries/i);

    // Explicit parser timeout guard
    const neverResolves = new Promise<string>(() => {
      // Intentionally unresolved to exercise wall-clock timeout abort
    });
    await expect(withParserTimeout(neverResolves, 20, "Test PDF parser")).rejects.toThrow(
      /timeout/i,
    );
  });

  it("renders a real 1080x1920 PNG Instagram Story image with valid PNG signature and IHDR dimensions", async () => {
    const pngBytes = await renderInstagramStory9x16Png({
      experienceType: "life_game",
      title: "Maya's Q1 2026 Maker Quest",
      subtitle: "Play through real milestones & obstacles.",
      creatorUsername: "maya_pixel",
      invitationText: "Play my 2026 journey",
      shareUrl: "http://127.0.0.1:3487/post/post-initial-badge-post-title-31f9a2b4",
      character: DEFAULT_CHARACTER_IDENTITY,
      isDemoGenerated: true,
    });

    // Verify 8-byte PNG signature: 89 50 4E 47 0D 0A 1A 0A
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(pngBytes.subarray(0, 8).equals(pngSignature)).toBe(true);
    expect(pngBytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
    const width = pngBytes.readUInt32BE(16);
    const height = pngBytes.readUInt32BE(20);
    expect(width).toBe(1080);
    expect(height).toBe(1920);
    expect(pngBytes.byteLength).toBeGreaterThan(10_000);
  });
});
