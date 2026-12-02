import crypto from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { ExtractedBlock, ExtractionReport } from './types';

// Ensure Node fake-worker resolves cleanly in ESM without browser Worker global
if (typeof window === 'undefined') {
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs-dist/legacy/build/pdf.worker.mjs';
  } catch {
    // Ignore if already configured
  }
}

const MEASUREMENT_REGEX =
  /\b\d+(?:\.\d+)?\s*(?:psi|kPa|MPa|bar|Nm|N·m|ft-lb|in-lb|°C|°F|VDC|VAC|Hz|kHz|MHz|mm|cm|in|kg|lb|rpm|L\/min|GPM|A|mA|V|Ω)\b/g;

interface RawSpan {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName: string;
}

function detectRawCategory(
  text: string,
  fontSize: number,
  isHeaderOrFooter: boolean,
  pageHeight: number,
  y: number
): ExtractedBlock['rawCategory'] {
  if (isHeaderOrFooter) {
    return y > pageHeight * 0.5 ? 'header' : 'footer';
  }
  if (/^WARNING\s*[:\-–]?/i.test(text)) return 'warning';
  if (/^CAUTION\s*[:\-–]?/i.test(text)) return 'caution';
  if (/^NOTE\s*[:\-–]?/i.test(text)) return 'note';
  if (/^(?:Fig\.|Figure)\s*\d+/i.test(text)) return 'figure';
  if (/^(?:Ref\.|Reference|ATA\s+\d{2}|DMC-)/i.test(text)) return 'reference';
  if (/^Table\s+\d+/i.test(text) || (text.includes('  ') && text.split(/\s{2,}/).length >= 3)) return 'table';
  if (/^(\d+(?:\.\d+)*[.)]\s+)/.test(text)) return 'procedure';
  if (/^[-•*]\s+/.test(text)) return 'list';
  if (fontSize >= 12.5 && text.length < 110) return 'heading';
  return 'paragraph';
}

export async function extractDigitalPdf(
  pdfBytes: Uint8Array,
  filename: string
): Promise<{
  report: ExtractionReport;
  blocks: ExtractedBlock[];
}> {
  const checksumSha256 = crypto.createHash('sha256').update(pdfBytes).digest('hex');
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBytes),
    verbosity: 0,
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;

  let pdfTitle: string | null = null;
  let pdfAuthor: string | null = null;
  let pdfCreationDate: string | null = null;
  try {
    const meta = await pdf.getMetadata();
    const info = (meta?.info || {}) as Record<string, unknown>;
    pdfTitle = typeof info.Title === 'string' && info.Title.trim() ? info.Title.trim() : null;
    pdfAuthor = typeof info.Author === 'string' && info.Author.trim() ? info.Author.trim() : null;
    pdfCreationDate = typeof info.CreationDate === 'string' && info.CreationDate.trim() ? info.CreationDate.trim() : null;
  } catch {
    // Metadata optional
  }

  const pageLines: Array<{
    pageNumber: number;
    pageWidth: number;
    pageHeight: number;
    lines: Array<{ text: string; x: number; y: number; width: number; height: number; fontSize: number; col: number }>;
  }> = [];

  let totalSelectableChars = 0;

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    const spans: RawSpan[] = [];
    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      if (!str || !str.trim()) continue;
      totalSelectableChars += str.trim().length;
      const tx = item.transform;
      const x = Number(tx[4] || 0);
      const y = Number(tx[5] || 0);
      const height = Math.abs(Number(tx[3] || item.height || 10));
      const width = Number(item.width || str.length * height * 0.5);
      spans.push({ str, x, y, width, height, fontName: item.fontName || '' });
    }

    // Detect if page has 2 columns by checking X distribution in body region
    const bodySpans = spans.filter((s) => s.y > 70 && s.y < viewport.height - 70);
    const leftCount = bodySpans.filter((s) => s.x < viewport.width * 0.45).length;
    const rightCount = bodySpans.filter((s) => s.x >= viewport.width * 0.52).length;
    const isMultiColumn = leftCount >= 4 && rightCount >= 4;

    const assignCol = (x: number) => (isMultiColumn && x >= viewport.width * 0.48 ? 1 : 0);

    // Group spans into lines within the same column and Y tolerance
    spans.sort((a, b) => {
      const colDiff = assignCol(a.x) - assignCol(b.x);
      if (colDiff !== 0) return colDiff;
      if (Math.abs(b.y - a.y) > 3.5) return b.y - a.y;
      return a.x - b.x;
    });

    const lines: Array<{ text: string; x: number; y: number; width: number; height: number; fontSize: number; col: number }> = [];
    for (const sp of spans) {
      const col = assignCol(sp.x);
      const prev = lines[lines.length - 1];
      if (prev && prev.col === col && Math.abs(prev.y - sp.y) <= 3.5) {
        const gap = sp.x - (prev.x + prev.width);
        const sep = gap > 14 ? '  ' : gap > 1.5 ? ' ' : '';
        prev.text += sep + sp.str.trim();
        prev.width = Math.max(prev.width, sp.x + sp.width - prev.x);
        prev.fontSize = Math.max(prev.fontSize, sp.height);
      } else {
        lines.push({
          text: sp.str.trim(),
          x: sp.x,
          y: sp.y,
          width: sp.width,
          height: sp.height,
          fontSize: sp.height,
          col,
        });
      }
    }

    pageLines.push({ pageNumber: p, pageWidth: viewport.width, pageHeight: viewport.height, lines });
  }

  // Image-only PDF check: never silently produce empty S1000D output
  if (totalSelectableChars < 25) {
    const report: ExtractionReport = {
      filename,
      fileSizeBytes: pdfBytes.byteLength,
      checksumSha256,
      pageCount: pdf.numPages,
      pdfTitle,
      pdfAuthor,
      pdfCreationDate,
      ocrRequired: true,
      ocrWarning:
        'Image-only or scanned PDF detected (fewer than 25 selectable text characters across document). OCR preprocessing is required before S1000D conversion.',
      totalBlocks: 0,
      categoryCounts: {},
      unresolvedBlockIds: [],
      repeatedHeadersFootersCount: 0,
    };
    return { report, blocks: [] };
  }

  // Detect repeated headers/footers across multi-page documents
  const lineFreq = new Map<string, Set<number>>();
  for (const pl of pageLines) {
    for (const l of pl.lines) {
      if (l.y > pl.pageHeight - 75 || l.y < 75) {
        const normalized = l.text.replace(/\bPage\s+\d+(?:\s+of\s+\d+)?/gi, 'Page #').trim();
        if (!lineFreq.has(normalized)) lineFreq.set(normalized, new Set());
        lineFreq.get(normalized)!.add(pl.pageNumber);
      }
    }
  }

  const repeatedTexts = new Set<string>();
  if (pdf.numPages >= 2) {
    for (const [norm, pagesSet] of lineFreq.entries()) {
      if (pagesSet.size >= 2) repeatedTexts.add(norm);
    }
  }

  // Merge adjacent paragraph lines in same column/font size into semantic blocks
  const blocks: ExtractedBlock[] = [];
  let readingOrder = 0;
  let repeatedHeadersFootersCount = 0;

  for (const pl of pageLines) {
    let buffer: {
      text: string;
      x: number;
      y: number;
      width: number;
      height: number;
      fontSize: number;
      col: number;
      isHeaderOrFooter: boolean;
    } | null = null;

    const flush = () => {
      if (!buffer) return;
      readingOrder += 1;
      const text = buffer.text.trim();
      const rawCategory = detectRawCategory(text, buffer.fontSize, buffer.isHeaderOrFooter, pl.pageHeight, buffer.y);
      const measurements = Array.from(new Set(text.match(MEASUREMENT_REGEX) || []));
      blocks.push({
        id: `ext-${pl.pageNumber}-${readingOrder}`,
        pageNumber: pl.pageNumber,
        readingOrder,
        bbox: {
          x: Math.round(buffer.x),
          y: Math.round(pl.pageHeight - buffer.y - buffer.height),
          width: Math.round(buffer.width),
          height: Math.round(buffer.height),
        },
        originalText: text,
        rawCategory,
        confidence: buffer.isHeaderOrFooter ? 0.94 : rawCategory === 'paragraph' ? 0.85 : 0.9,
        fontSize: Math.round(buffer.fontSize * 10) / 10,
        isBold: buffer.fontSize >= 12,
        columnIndex: buffer.col,
        isHeaderOrFooter: buffer.isHeaderOrFooter,
        measurements,
      });
      buffer = null;
    };

    for (const l of pl.lines) {
      const normalized = l.text.replace(/\bPage\s+\d+(?:\s+of\s+\d+)?/gi, 'Page #').trim();
      const isHF = repeatedTexts.has(normalized);
      if (isHF) repeatedHeadersFootersCount += 1;

      const startsNewSpecial =
        isHF ||
        /^(WARNING|CAUTION|NOTE|Fig\.|Figure|Table|\d+(?:\.\d+)*[.)]\s+|[-•*]\s+)/i.test(l.text) ||
        l.fontSize >= 12.5;

      const canMerge =
        buffer &&
        !buffer.isHeaderOrFooter &&
        !startsNewSpecial &&
        buffer.col === l.col &&
        Math.abs(buffer.fontSize - l.fontSize) < 1.5 &&
        buffer.y - l.y <= buffer.fontSize * 1.9 &&
        buffer.y - l.y > 0 &&
        !buffer.text.includes('  ');

      if (canMerge && buffer) {
        buffer.text += ' ' + l.text;
        buffer.width = Math.max(buffer.width, l.width);
        buffer.height += buffer.y - l.y;
        buffer.y = l.y;
      } else {
        flush();
        buffer = {
          text: l.text,
          x: l.x,
          y: l.y,
          width: l.width,
          height: l.height,
          fontSize: l.fontSize,
          col: l.col,
          isHeaderOrFooter: isHF,
        };
      }
    }
    flush();
  }

  const categoryCounts: Record<string, number> = {};
  for (const b of blocks) {
    categoryCounts[b.rawCategory] = (categoryCounts[b.rawCategory] || 0) + 1;
  }

  const report: ExtractionReport = {
    filename,
    fileSizeBytes: pdfBytes.byteLength,
    checksumSha256,
    pageCount: pdf.numPages,
    pdfTitle,
    pdfAuthor,
    pdfCreationDate,
    ocrRequired: false,
    ocrWarning: null,
    totalBlocks: blocks.length,
    categoryCounts,
    unresolvedBlockIds: blocks.filter((b) => b.confidence < 0.75).map((b) => b.id),
    repeatedHeadersFootersCount,
  };

  return { report, blocks };
}

export async function generateSampleTechnicalPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  doc.setTitle('ATA 29-11-00 Main Hydraulic Actuator Maintenance Manual');
  doc.setAuthor('AeroTech Publications Engineering');

  const p1 = doc.addPage([595, 842]);
  p1.drawText('AEROTECH PUBLICATIONS -- ATA 29-11-00 HYDRAULIC ACTUATOR', { x: 48, y: 808, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
  p1.drawText('1. System Description and Removal Procedure', { x: 48, y: 760, size: 15, font: bold, color: rgb(0.08, 0.12, 0.2) });
  p1.drawText(
    'The main landing gear hydraulic actuator assembly converts hydraulic fluid pressure at 3000 psi into linear mechanical motion.',
    { x: 48, y: 730, size: 10.5, font, maxWidth: 495, lineHeight: 14 }
  );
  p1.drawText('WARNING: Depressurize hydraulic system to 0 psi before disconnecting any fluid lines.', {
    x: 48,
    y: 685,
    size: 10,
    font: bold,
    color: rgb(0.75, 0.1, 0.1),
  });
  p1.drawText('CAUTION: Cap all open hydraulic ports immediately to prevent MIL-PRF-83282 fluid contamination.', {
    x: 48,
    y: 655,
    size: 10,
    font: bold,
    color: rgb(0.7, 0.4, 0.05),
  });
  p1.drawText('NOTE: Ambient operating temperature range is -54 C to +135 C (-65 F to +275 F).', {
    x: 48,
    y: 625,
    size: 10,
    font,
    color: rgb(0.15, 0.3, 0.6),
  });
  p1.drawText('1. Disconnect electrical bonding jumper from actuator clevis lug.', { x: 48, y: 585, size: 10.5, font });
  p1.drawText('2. Remove four mounting bolts and torque washers from primary bulkhead bracket.', { x: 48, y: 565, size: 10.5, font });
  p1.drawText('3. Inspect actuator piston rod chrome surface for scoring exceeding 0.05 mm depth.', { x: 48, y: 545, size: 10.5, font });
  p1.drawText('4. Install protective shipping sleeve over exposed rod threads and record serial number.', { x: 48, y: 525, size: 10.5, font });
  p1.drawText('Page 1 of 2', { x: 48, y: 36, size: 8, font, color: rgb(0.4, 0.4, 0.4) });

  const p2 = doc.addPage([595, 842]);
  p2.drawText('AEROTECH PUBLICATIONS -- ATA 29-11-00 HYDRAULIC ACTUATOR', { x: 48, y: 808, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
  p2.drawText('2. Technical Specifications', { x: 48, y: 760, size: 14, font: bold, color: rgb(0.08, 0.12, 0.2) });
  p2.drawText('1. Rated operating pressure: 3000 psi (20.7 MPa)', { x: 48, y: 730, size: 10.5, font });
  p2.drawText('2. Proof test pressure: 4500 psi (31.0 MPa)', { x: 48, y: 710, size: 10.5, font });
  p2.drawText('3. Mounting bolt torque specification: 45 Nm (33.2 ft-lb)', { x: 48, y: 690, size: 10.5, font });
  p2.drawText('Figure 1: Hydraulic Actuator Assembly Cross-Section (ICN-AERO-29-11-0001)', { x: 48, y: 650, size: 10, font });
  p2.drawText('Page 2 of 2', { x: 48, y: 36, size: 8, font, color: rgb(0.4, 0.4, 0.4) });

  return doc.save();
}

export async function generateImageOnlyTestPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  // Draw vector rectangles only (no text operators) to simulate scanned image-only PDF
  page.drawRectangle({ x: 50, y: 600, width: 495, height: 150, color: rgb(0.9, 0.9, 0.9) });
  return doc.save();
}
