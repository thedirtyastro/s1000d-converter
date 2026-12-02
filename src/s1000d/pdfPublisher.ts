import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatDmc } from './dmc';
import type { DocumentBlock, NormalizedDocumentModel } from './types';

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const words = (text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function sanitizePdfText(str: string): string {
  // Standard PDF fonts (Helvetica/Times/Courier) use WinAnsi encoding; replace unsupported glyphs cleanly
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

export async function generateS1000dPublicationPdf(params: {
  model: NormalizedDocumentModel;
  approvedStylesheetName?: string | null;
}): Promise<Uint8Array> {
  const { model, approvedStylesheetName } = params;
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const marginX = 48;
  const contentWidth = pageWidth - marginX * 2;
  const dmcString = formatDmc(model.dmCode);
  const isApprovedStylesheet = Boolean(approvedStylesheetName);

  pdfDoc.setTitle(`${dmcString} — ${model.techName}`);
  pdfDoc.setAuthor(model.originator.enterpriseName || 'S1000D STUDIO');
  pdfDoc.setSubject(`S1000D Issue ${model.schemaVersion} ${model.dmType}`);

  const pages: PDFPage[] = [];
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  pages.push(page);
  let y = pageHeight - 86;

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < 68) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      pages.push(page);
      y = pageHeight - 86;
    }
  };

  // Title & DMC Identification Block on Page 1
  page.drawRectangle({
    x: marginX,
    y: y - 74,
    width: contentWidth,
    height: 78,
    borderColor: rgb(0.15, 0.23, 0.35),
    borderWidth: 1,
    color: rgb(0.96, 0.97, 0.99),
  });

  page.drawText(sanitizePdfText(model.techName || 'UNSPECIFIED SYSTEM'), {
    x: marginX + 12,
    y: y - 16,
    size: 14,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });

  page.drawText(sanitizePdfText(model.infoName || model.dmType.toUpperCase()), {
    x: marginX + 12,
    y: y - 32,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.25, 0.33, 0.44),
  });

  page.drawText(sanitizePdfText(`DMC: ${dmcString}`), {
    x: marginX + 12,
    y: y - 50,
    size: 8.5,
    font: fontMono,
    color: rgb(0.11, 0.31, 0.65),
  });

  const issueLabel = `Issue: ${model.issueInfo.issueNumber || '001'} (${model.issueInfo.inWork || '00'})  |  Date: ${model.issueDate.year}-${model.issueDate.month}-${model.issueDate.day}  |  Sec: ${model.security.securityClassification || '01'}`;
  page.drawText(sanitizePdfText(issueLabel), {
    x: marginX + 12,
    y: y - 64,
    size: 8,
    font: fontMono,
    color: rgb(0.35, 0.42, 0.52),
  });

  y -= 92;

  // Stylesheet compliance notice
  const bannerColor = isApprovedStylesheet ? rgb(0.92, 0.98, 0.94) : rgb(1, 0.97, 0.88);
  const bannerBorder = isApprovedStylesheet ? rgb(0.09, 0.64, 0.29) : rgb(0.85, 0.47, 0.02);
  page.drawRectangle({
    x: marginX,
    y: y - 20,
    width: contentWidth,
    height: 22,
    color: bannerColor,
    borderColor: bannerBorder,
    borderWidth: 0.75,
  });
  const bannerText = isApprovedStylesheet
    ? `PUBLICATION STYLESHEET: ${approvedStylesheetName}`
    : 'DEVELOPMENT PREVIEW RENDERER -- NON-APPROVED S1000D 4.2 FALLBACK STYLESHEET';
  page.drawText(sanitizePdfText(bannerText), {
    x: marginX + 10,
    y: y - 13,
    size: 7.5,
    font: fontBold,
    color: rgb(0.18, 0.2, 0.24),
  });
  y -= 34;

  // Table of Contents when headings or >= 3 steps exist
  const headings = model.blocks.filter((b): b is Extract<DocumentBlock, { type: 'heading' }> => b.type === 'heading');
  if (headings.length >= 2) {
    ensureSpace(26 + headings.length * 14);
    page.drawText('TABLE OF CONTENTS', {
      x: marginX,
      y,
      size: 9.5,
      font: fontBold,
      color: rgb(0.2, 0.25, 0.33),
    });
    y -= 15;
    headings.forEach((h, idx) => {
      page.drawText(sanitizePdfText(`${idx + 1}. ${h.title}`), {
        x: marginX + 10,
        y,
        size: 9,
        font: fontRegular,
        color: rgb(0.28, 0.34, 0.43),
      });
      y -= 13;
    });
    y -= 10;
  }

  // Render content blocks
  for (const blk of model.blocks) {
    if (blk.type === 'heading') {
      ensureSpace(28);
      y -= 6;
      page.drawText(sanitizePdfText(blk.title), {
        x: marginX,
        y,
        size: blk.level === 1 ? 12 : 10.5,
        font: fontBold,
        color: rgb(0.06, 0.09, 0.16),
      });
      y -= 6;
      page.drawLine({
        start: { x: marginX, y },
        end: { x: marginX + contentWidth, y },
        thickness: 0.5,
        color: rgb(0.82, 0.85, 0.9),
      });
      y -= 14;
    } else if (blk.type === 'paragraph') {
      const lines = wrapText(sanitizePdfText(blk.text), fontRegular, 9.5, contentWidth);
      ensureSpace(lines.length * 13 + 8);
      for (const line of lines) {
        page.drawText(line, { x: marginX, y, size: 9.5, font: fontRegular, color: rgb(0.12, 0.16, 0.23) });
        y -= 13;
      }
      y -= 6;
    } else if (blk.type === 'warning' || blk.type === 'caution' || blk.type === 'note') {
      const label = blk.type.toUpperCase();
      const lines = wrapText(sanitizePdfText(blk.text), fontRegular, 9, contentWidth - 24);
      const boxHeight = lines.length * 12.5 + 28;
      ensureSpace(boxHeight + 8);
      const borderColor =
        blk.type === 'warning'
          ? rgb(0.82, 0.13, 0.13)
          : blk.type === 'caution'
            ? rgb(0.85, 0.47, 0.02)
            : rgb(0.2, 0.4, 0.72);
      const bgColor =
        blk.type === 'warning'
          ? rgb(0.99, 0.94, 0.94)
          : blk.type === 'caution'
            ? rgb(1, 0.98, 0.91)
            : rgb(0.95, 0.97, 1);

      page.drawRectangle({
        x: marginX,
        y: y - boxHeight + 10,
        width: contentWidth,
        height: boxHeight,
        color: bgColor,
        borderColor,
        borderWidth: blk.type === 'warning' ? 1.5 : 1,
      });

      page.drawText(label, {
        x: marginX + 12,
        y: y - 4,
        size: 9,
        font: fontBold,
        color: borderColor,
      });
      let textY = y - 18;
      for (const line of lines) {
        page.drawText(line, { x: marginX + 12, y: textY, size: 9, font: fontRegular, color: rgb(0.1, 0.12, 0.16) });
        textY -= 12.5;
      }
      y -= boxHeight + 4;
    } else if (blk.type === 'procedureStep') {
      const prefix = `${blk.stepNumber}. `;
      const titleText = blk.title ? `${blk.title}: ` : '';
      const lines = wrapText(sanitizePdfText(`${prefix}${titleText}${blk.text}`), fontRegular, 9.5, contentWidth - 14);
      ensureSpace(lines.length * 13 + 10);
      lines.forEach((line, idx) => {
        page.drawText(line, {
          x: marginX + (idx === 0 ? 0 : 14),
          y,
          size: 9.5,
          font: idx === 0 && blk.title ? fontBold : fontRegular,
          color: rgb(0.1, 0.14, 0.2),
        });
        y -= 13;
      });
      if (blk.subSteps && blk.subSteps.length > 0) {
        for (let sIdx = 0; sIdx < blk.subSteps.length; sIdx++) {
          const subLines = wrapText(sanitizePdfText(`${blk.stepNumber}.${sIdx + 1} ${blk.subSteps[sIdx]}`), fontRegular, 9, contentWidth - 28);
          ensureSpace(subLines.length * 12 + 4);
          for (const sl of subLines) {
            page.drawText(sl, { x: marginX + 20, y, size: 9, font: fontRegular, color: rgb(0.2, 0.26, 0.34) });
            y -= 12;
          }
        }
      }
      y -= 5;
    } else if (blk.type === 'table') {
      const colCount = Math.max(blk.headers.length, 1);
      const colW = contentWidth / colCount;
      const rowH = 18;
      const totalH = (blk.rows.length + 1) * rowH + 16;
      ensureSpace(totalH);
      if (blk.title) {
        page.drawText(sanitizePdfText(blk.title), { x: marginX, y, size: 9, font: fontBold, color: rgb(0.15, 0.2, 0.28) });
        y -= 14;
      }
      // Header row
      page.drawRectangle({
        x: marginX,
        y: y - rowH + 5,
        width: contentWidth,
        height: rowH,
        color: rgb(0.92, 0.94, 0.97),
        borderColor: rgb(0.75, 0.8, 0.86),
        borderWidth: 0.75,
      });
      blk.headers.forEach((h, cIdx) => {
        page.drawText(sanitizePdfText(h).slice(0, 28), {
          x: marginX + cIdx * colW + 6,
          y: y - 8,
          size: 8.5,
          font: fontBold,
          color: rgb(0.1, 0.15, 0.22),
        });
      });
      y -= rowH;
      for (const row of blk.rows) {
        ensureSpace(rowH + 4);
        page.drawRectangle({
          x: marginX,
          y: y - rowH + 5,
          width: contentWidth,
          height: rowH,
          borderColor: rgb(0.82, 0.85, 0.9),
          borderWidth: 0.5,
        });
        row.slice(0, colCount).forEach((cell, cIdx) => {
          page.drawText(sanitizePdfText(cell).slice(0, 34), {
            x: marginX + cIdx * colW + 6,
            y: y - 8,
            size: 8.5,
            font: fontRegular,
            color: rgb(0.18, 0.22, 0.28),
          });
        });
        y -= rowH;
      }
      y -= 10;
    } else if (blk.type === 'figure') {
      ensureSpace(64);
      page.drawRectangle({
        x: marginX,
        y: y - 48,
        width: contentWidth,
        height: 52,
        borderColor: rgb(0.65, 0.72, 0.82),
        borderWidth: 0.75,
        color: rgb(0.97, 0.98, 0.99),
      });
      page.drawText(sanitizePdfText(`FIGURE: ${blk.title}`), {
        x: marginX + 12,
        y: y - 14,
        size: 9,
        font: fontBold,
        color: rgb(0.12, 0.16, 0.24),
      });
      page.drawText(sanitizePdfText(`ICN: ${blk.icn || 'UNASSIGNED'}  --  ${blk.caption}`), {
        x: marginX + 12,
        y: y - 32,
        size: 8,
        font: fontMono,
        color: rgb(0.35, 0.42, 0.52),
      });
      y -= 62;
    } else if (blk.type === 'list') {
      for (let i = 0; i < blk.items.length; i++) {
        const bullet = blk.ordered ? `${i + 1}. ` : '* ';
        const lines = wrapText(sanitizePdfText(`${bullet}${blk.items[i]}`), fontRegular, 9.5, contentWidth - 12);
        ensureSpace(lines.length * 13 + 4);
        for (const l of lines) {
          page.drawText(l, { x: marginX + 10, y, size: 9.5, font: fontRegular, color: rgb(0.14, 0.18, 0.24) });
          y -= 13;
        }
      }
      y -= 6;
    } else if (blk.type === 'reference') {
      ensureSpace(18);
      page.drawText(sanitizePdfText(`Reference [${blk.refType}]: ${blk.label} (${blk.targetId})`), {
        x: marginX,
        y,
        size: 9,
        font: fontMono,
        color: rgb(0.11, 0.31, 0.65),
      });
      y -= 16;
    } else if (blk.type === 'unsupportedXml') {
      ensureSpace(26);
      page.drawText(sanitizePdfText(`[Preserved S1000D Element <${blk.tagName}>]`), {
        x: marginX,
        y,
        size: 8.5,
        font: fontMono,
        color: rgb(0.38, 0.44, 0.54),
      });
      y -= 16;
    }
  }

  // Stamp running headers & footers on every page
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    // Header
    p.drawText(sanitizePdfText(`${dmcString}  |  ${model.techName}`), {
      x: marginX,
      y: pageHeight - 34,
      size: 7.5,
      font: fontMono,
      color: rgb(0.42, 0.48, 0.58),
    });
    p.drawLine({
      start: { x: marginX, y: pageHeight - 40 },
      end: { x: pageWidth - marginX, y: pageHeight - 40 },
      thickness: 0.5,
      color: rgb(0.82, 0.85, 0.9),
    });

    // Footer
    p.drawLine({
      start: { x: marginX, y: 46 },
      end: { x: pageWidth - marginX, y: 46 },
      thickness: 0.5,
      color: rgb(0.82, 0.85, 0.9),
    });
    const secText = `Security: ${model.security.securityClassification || '01'}  |  Originator: ${model.originator.enterpriseName || 'Unassigned'}`;
    p.drawText(sanitizePdfText(secText), {
      x: marginX,
      y: 32,
      size: 7.5,
      font: fontRegular,
      color: rgb(0.42, 0.48, 0.58),
    });
    const pageStr = `Page ${idx + 1} of ${totalPages}`;
    const pageStrW = fontMono.widthOfTextAtSize(pageStr, 7.5);
    p.drawText(pageStr, {
      x: pageWidth - marginX - pageStrW,
      y: 32,
      size: 7.5,
      font: fontMono,
      color: rgb(0.28, 0.34, 0.44),
    });
  });

  return pdfDoc.save();
}
