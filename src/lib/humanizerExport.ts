import { diffWords, diffLines } from 'diff';
import type { HumanizerPdfValidationReport } from '../types/humanizer';

export interface TextDocumentStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  paragraphs: number;
  sentences: number;
  readingTimeMinutes: number;
}

export function computeTextStats(text: string): TextDocumentStats {
  const normalized = text.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const characters = normalized.length;
  const charactersNoSpaces = normalized.replace(/\s+/g, '').length;
  const paragraphs = trimmed ? trimmed.split(/\n{2,}/).filter((p) => p.trim()).length : 0;
  const sentences = trimmed ? (trimmed.match(/[.!?]+(?:\s|$)/g) || []).length || 1 : 0;
  const readingTimeMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 225));
  return { words, characters, charactersNoSpaces, paragraphs, sentences, readingTimeMinutes };
}

export function sanitizeDownloadFilename(rawName: string, suffix: string, ext: string): string {
  const base = (rawName || 'document')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'document';
  const safeExt = ext.replace(/^\./, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'txt';
  return `${base}${suffix ? `-${suffix}` : ''}.${safeExt}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function downloadTextAsTxt(text: string, filename = 'aahora-humanized.txt'): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, sanitizeDownloadFilename(filename, '', 'txt'));
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a real, spec-compliant OOXML .docx archive using JSZip
 * that opens cleanly in Microsoft Word, Google Docs, and LibreOffice.
 */
export async function buildDocxBytes(text: string, title = 'AAHORA Humanized Document'): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const safeTitle = escapeXml(title.slice(0, 120));

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:color w:val="1A1625"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="090811"/></w:rPr>
  </w:style>
</w:styles>`;

  const nowIso = new Date().toISOString();
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:dcterms="http://purl.org/dc/terms/"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${safeTitle}</dc:title>
  <dc:creator>AAHORA Humanizer Studio</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`;

  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const bodyNodes: string[] = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      bodyNodes.push('<w:p><w:r><w:t></w:t></w:r></w:p>');
      continue;
    }
    const isMdHeading = /^#{1,3}\s+/.test(trimmed);
    const cleanText = isMdHeading ? trimmed.replace(/^#{1,3}\s+/, '') : trimmed;
    const pStyle = isMdHeading ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : '';
    bodyNodes.push(`<w:p>${pStyle}<w:r><w:t xml:space="preserve">${escapeXml(cleanText)}</w:t></w:r></w:p>`);
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyNodes.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('word/_rels/document.xml.rels', docRels);
  zip.file('word/styles.xml', stylesXml);
  zip.file('docProps/core.xml', coreXml);
  zip.file('word/document.xml', documentXml);

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function downloadTextAsDocx(text: string, filename = 'aahora-humanized.docx'): Promise<void> {
  const bytes = await buildDocxBytes(text, filename);
  const blob = new Blob([bytes.slice()], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  triggerBlobDownload(blob, sanitizeDownloadFilename(filename, '', 'docx'));
}

function sanitizePdfWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '');
}

export async function buildCleanTextPdfBytes(text: string, title = 'AAHORA Humanized Document'): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(title);
  pdfDoc.setProducer('AAHORA Humanizer Studio');
  pdfDoc.setCreator('AAHORA TECHNOLOGIES');

  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 56;
  const marginTop = 64;
  const marginBottom = 56;
  const maxWidth = pageWidth - marginX * 2;
  const fontSize = 11;
  const lineHeight = 16.5;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - marginTop;

  const drawHeader = () => {
    page.drawText(sanitizePdfWinAnsi(title), {
      x: marginX,
      y: pageHeight - 36,
      size: 9,
      font: boldFont,
      color: rgb(0.46, 0.33, 0.96),
    });
    page.drawLine({
      start: { x: marginX, y: pageHeight - 44 },
      end: { x: pageWidth - marginX, y: pageHeight - 44 },
      thickness: 0.6,
      color: rgb(0.88, 0.86, 0.94),
    });
  };

  drawHeader();

  const wrapLine = (line: string, font: typeof regularFont, size: number): string[] => {
    const clean = sanitizePdfWinAnsi(line);
    if (!clean.trim()) return [''];
    const words = clean.split(/\s+/);
    const wrapped: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) wrapped.push(current);
        current = w;
      }
    }
    if (current) wrapped.push(current);
    return wrapped;
  };

  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  for (const rawPara of paragraphs) {
    const isHeading = /^#{1,3}\s+/.test(rawPara.trim());
    const cleanText = isHeading ? rawPara.trim().replace(/^#{1,3}\s+/, '') : rawPara;
    const useFont = isHeading ? boldFont : regularFont;
    const useSize = isHeading ? 14 : fontSize;
    const useLineH = isHeading ? 21 : lineHeight;
    const lines = wrapLine(cleanText, useFont, useSize);

    for (const l of lines) {
      if (y - useLineH < marginBottom) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        drawHeader();
        y = pageHeight - marginTop;
      }
      if (l) {
        page.drawText(l, {
          x: marginX,
          y,
          size: useSize,
          font: useFont,
          color: rgb(0.08, 0.07, 0.14),
        });
      }
      y -= useLineH;
    }
    y -= 4;
  }

  const totalPages = pdfDoc.getPageCount();
  for (let i = 0; i < totalPages; i += 1) {
    const p = pdfDoc.getPage(i);
    const footer = `Page ${i + 1} of ${totalPages} · Generated by AAHORA Humanizer Studio`;
    p.drawText(footer, {
      x: marginX,
      y: 28,
      size: 8.5,
      font: regularFont,
      color: rgb(0.45, 0.43, 0.52),
    });
  }

  return pdfDoc.save();
}

export async function downloadTextAsPdf(text: string, filename = 'aahora-humanized.pdf'): Promise<void> {
  const bytes = await buildCleanTextPdfBytes(text, filename.replace(/\.pdf$/i, ''));
  const blob = new Blob([bytes.slice()], { type: 'application/pdf' });
  triggerBlobDownload(blob, sanitizeDownloadFilename(filename, '', 'pdf'));
}

export function buildPdfReportText(
  fileName: string,
  report: HumanizerPdfValidationReport
): string {
  const lines = [
    'AAHORA HUMANIZER STUDIO — PDF TRANSFORMATION REPORT',
    '====================================================',
    `Document: ${fileName}`,
    `Generated: ${new Date().toISOString()}`,
    `Overall Status: ${report.overallStatus.toUpperCase()}`,
    '',
    'SUMMARY',
    `Original Pages: ${report.originalPageCount}`,
    `Processed Pages: ${report.processedPageCount}`,
    `Pages Processed: ${report.pagesProcessed}`,
    `Pages Needing Review: ${report.pagesNeedingReview}`,
    `Scanned / OCR-Required Pages: ${report.scannedPages}`,
    `Text Blocks Transformed: ${report.blocksTransformed}`,
    `Text Blocks Skipped: ${report.blocksSkipped}`,
    `Reflow / Overflow Warnings: ${report.overflowCount}`,
    '',
    'QUALITY VALIDATION CHECKS',
    ...report.checks.map((c) => `[${c.passed ? 'PASS' : c.severity.toUpperCase()}] ${c.label}: ${c.detail}`),
  ];

  if (report.warnings.length) {
    lines.push('', 'WARNINGS', ...report.warnings.map((w) => `- ${w}`));
  }

  if (report.integrity) {
    lines.push(
      '',
      'TEXT INTEGRITY METRICS',
      `Original Words: ${report.integrity.originalWords}`,
      `Output Words: ${report.integrity.outputWords}`,
      `Length Ratio: ${Math.round(report.integrity.lengthRatio * 100)}%`,
      `Missing URLs: ${report.integrity.missingUrls.length}`,
      `Missing Citations: ${report.integrity.missingCitations.length}`,
      `Missing Numbers: ${report.integrity.missingNumbers.length}`,
      `Duplicate Paragraphs: ${report.integrity.duplicateParagraphs}`
    );
  }
  return lines.join('\n');
}

export interface WordDiffPart {
  value: string;
  added?: boolean;
  removed?: boolean;
}

export function computeWordDiff(original: string, transformed: string): WordDiffPart[] {
  return diffWords(original, transformed).map((p) => ({
    value: p.value,
    added: p.added,
    removed: p.removed,
  }));
}

export interface ParagraphDiffRow {
  index: number;
  original: string;
  transformed: string;
  changed: boolean;
}

export function computeParagraphDiff(original: string, transformed: string): ParagraphDiffRow[] {
  const origParas = original.replace(/\r\n/g, '\n').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const outParas = transformed.replace(/\r\n/g, '\n').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const maxLen = Math.max(origParas.length, outParas.length);
  const rows: ParagraphDiffRow[] = [];
  for (let i = 0; i < maxLen; i += 1) {
    const o = origParas[i] ?? '';
    const t = outParas[i] ?? '';
    rows.push({ index: i, original: o, transformed: t, changed: o !== t });
  }
  return rows;
}

export function computeLineDiffStats(original: string, transformed: string): { addedLines: number; removedLines: number } {
  let addedLines = 0;
  let removedLines = 0;
  for (const part of diffLines(original, transformed)) {
    const count = part.value.split('\n').filter(Boolean).length;
    if (part.added) addedLines += count;
    if (part.removed) removedLines += count;
  }
  return { addedLines, removedLines };
}
