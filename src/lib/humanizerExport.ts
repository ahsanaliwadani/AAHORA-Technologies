import { diffWords, diffLines } from 'diff';
import type { HumanizerPdfValidationReport } from '../types/humanizer';
import { importWithChunkRetry } from '../components/ErrorBoundary';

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
  const { default: JSZip } = await importWithChunkRetry(() => import('jszip'));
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
  const { PDFDocument, StandardFonts, rgb } = await importWithChunkRetry(() => import('pdf-lib'));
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

function formatReportBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatReportDuration(ms?: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function buildPdfReportText(
  fileName: string,
  report: HumanizerPdfValidationReport
): string {
  const lines = [
    'AAHORA HUMANIZER STUDIO — EXECUTIVE PDF TRANSFORMATION REPORT',
    '==============================================================',
    `Document: ${fileName}`,
    `Generated: ${report.generatedAt || new Date().toISOString()}`,
    `Overall Status: ${report.overallStatus.replace(/_/g, ' ').toUpperCase()}`,
    `Writing Mode: ${report.mode ? report.mode.replace(/_/g, ' ') : '—'}`,
    `Engine: ${report.providerLabel || 'AAHORA Built-In Engine (Free)'}`,
    `Processing Duration: ${formatReportDuration(report.durationMs)}`,
    `Quality Preservation: ${report.qualityMode || 'Lossless Original Media & Vector Layout (Full HD)'}`,
    `Original File Size: ${formatReportBytes(report.originalSizeBytes)}`,
    `Output File Size: ${formatReportBytes(report.outputSizeBytes)}`,
    '',
    'DOCUMENT SUMMARY',
    `Original Pages: ${report.originalPageCount}`,
    `Processed Pages: ${report.processedPageCount}`,
    `Pages Modified: ${report.pagesProcessed}`,
    `Pages Needing Review: ${report.pagesNeedingReview}`,
    `Scanned / OCR-Required Pages: ${report.scannedPages}`,
    `Total Text Blocks Detected: ${report.totalBlocks ?? report.blocksTransformed + report.blocksSkipped}`,
    `Text Blocks Transformed: ${report.blocksTransformed}`,
    `Text Blocks Preserved: ${report.blocksSkipped}`,
    `Reflow / Overflow Notes: ${report.overflowCount}`,
    '',
    'QUALITY VALIDATION CHECKS',
    ...report.checks.map((c) => `[${c.passed ? 'PASS' : c.severity.toUpperCase()}] ${c.label}: ${c.detail}`),
  ];

  if (report.integrity) {
    lines.push(
      '',
      'CONTENT & FACTUAL INTEGRITY',
      `Status: ${report.integrity.status.toUpperCase()}`,
      `Original Words: ${report.integrity.originalWords}`,
      `Output Words: ${report.integrity.outputWords}`,
      `Length Ratio: ${Math.round(report.integrity.lengthRatio * 100)}%`,
      `Paragraph Count Match: ${report.integrity.paragraphCountMatch ? 'Yes' : 'No'} (${report.integrity.originalParagraphs} -> ${report.integrity.outputParagraphs})`,
      `Missing URLs: ${report.integrity.missingUrls.length}${report.integrity.missingUrls.length ? ` (${report.integrity.missingUrls.join(', ')})` : ''}`,
      `Missing Citations: ${report.integrity.missingCitations.length}${report.integrity.missingCitations.length ? ` (${report.integrity.missingCitations.join(', ')})` : ''}`,
      `Missing Numbers: ${report.integrity.missingNumbers.length}${report.integrity.missingNumbers.length ? ` (${report.integrity.missingNumbers.slice(0, 10).join(', ')})` : ''}`,
      `Duplicate Paragraphs: ${report.integrity.duplicateParagraphs}`
    );
  }

  if (report.pageBreakdown?.length) {
    lines.push('', 'PAGE-BY-PAGE BREAKDOWN');
    for (const p of report.pageBreakdown) {
      const noteText = p.notes.length ? ` | Notes: ${p.notes.join('; ')}` : '';
      lines.push(
        `Page ${p.pageNumber} (${p.widthPt}x${p.heightPt}pt) | Status: ${p.status.toUpperCase()} | Transformed: ${p.transformedBlocks}/${p.totalBlocks} | Preserved: ${p.preservedBlocks} | Reflow: ${p.overflowBlocks}${noteText}`
      );
    }
  }

  if (report.warnings.length) {
    lines.push('', 'WARNINGS & REVIEW NOTES', ...report.warnings.map((w) => `- ${w}`));
  }

  lines.push('', 'Generated by AAHORA Humanizer Studio · https://aahora.ahsanali.bond');
  return lines.join('\n');
}

export async function buildPdfReportPdfBytes(
  fileName: string,
  report: HumanizerPdfValidationReport
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await importWithChunkRetry(() => import('pdf-lib'));
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`AAHORA Report - ${fileName}`);
  pdfDoc.setProducer('AAHORA Humanizer Studio');
  pdfDoc.setCreator('AAHORA TECHNOLOGIES');

  const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 612;
  const pageH = 792;
  const mX = 44;
  const contentW = pageW - mX * 2;
  const bottomLimit = 52;

  const colBrand = rgb(0.463, 0.329, 0.965); // #7654F6
  const colDark = rgb(0.06, 0.05, 0.11);
  const colMuted = rgb(0.38, 0.36, 0.46);
  const colLine = rgb(0.87, 0.85, 0.93);
  const colSurface = rgb(0.965, 0.96, 0.99);
  const colOk = rgb(0.06, 0.55, 0.36);
  const colWarn = rgb(0.75, 0.44, 0.05);
  const colErr = rgb(0.78, 0.16, 0.22);

  let page = pdfDoc.addPage([pageW, pageH]);
  let y = pageH - 44;

  const addNewPage = () => {
    page = pdfDoc.addPage([pageW, pageH]);
    page.drawRectangle({ x: 0, y: pageH - 6, width: pageW, height: 6, color: colBrand });
    page.drawText('AAHORA HUMANIZER STUDIO · PDF VALIDATION REPORT', {
      x: mX,
      y: pageH - 28,
      size: 7.5,
      font: bold,
      color: colBrand,
    });
    page.drawText(sanitizePdfWinAnsi(fileName).slice(0, 56), {
      x: pageW - mX - reg.widthOfTextAtSize(sanitizePdfWinAnsi(fileName).slice(0, 56), 7.5),
      y: pageH - 28,
      size: 7.5,
      font: reg,
      color: colMuted,
    });
    page.drawLine({ start: { x: mX, y: pageH - 34 }, end: { x: pageW - mX, y: pageH - 34 }, thickness: 0.5, color: colLine });
    y = pageH - 54;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < bottomLimit) addNewPage();
  };

  const wrap = (text: string, maxW: number, font = reg, size = 8.5): string[] => {
    const clean = sanitizePdfWinAnsi(text);
    if (!clean.trim()) return [''];
    const words = clean.split(/\s+/);
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(cand, size) <= maxW) {
        cur = cand;
      } else {
        if (cur) out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
    return out;
  };

  // Top Header Banner
  page.drawRectangle({ x: 0, y: pageH - 96, width: pageW, height: 96, color: colDark });
  page.drawRectangle({ x: 0, y: pageH - 98, width: pageW, height: 2.5, color: colBrand });
  page.drawText('AAHORA HUMANIZER STUDIO', { x: mX, y: pageH - 34, size: 9, font: bold, color: rgb(0.655, 0.545, 0.98) });
  page.drawText('PDF Transformation & Quality Report', { x: mX, y: pageH - 56, size: 17, font: bold, color: rgb(0.97, 0.97, 1) });
  const metaLine = `${sanitizePdfWinAnsi(fileName).slice(0, 62)}  |  ${new Date(report.generatedAt || Date.now()).toLocaleString()}`;
  page.drawText(metaLine, { x: mX, y: pageH - 76, size: 8, font: reg, color: rgb(0.75, 0.73, 0.85) });

  const statusText = report.overallStatus.replace(/_/g, ' ').toUpperCase();
  const statusColor =
    report.overallStatus === 'verified' ? colOk : report.overallStatus === 'failed' ? colErr : colWarn;
  const badgeW = bold.widthOfTextAtSize(statusText, 8) + 20;
  page.drawRectangle({ x: pageW - mX - badgeW, y: pageH - 58, width: badgeW, height: 20, color: statusColor });
  page.drawText(statusText, { x: pageW - mX - badgeW + 10, y: pageH - 51, size: 8, font: bold, color: rgb(1, 1, 1) });

  y = pageH - 122;

  // KPI Grid (4 columns)
  const kpis: Array<[string, string, string]> = [
    ['PAGES PRESERVED', `${report.processedPageCount} / ${report.originalPageCount}`, `${report.pagesProcessed} modified`],
    ['BLOCKS TRANSFORMED', `${report.blocksTransformed}`, `of ${report.totalBlocks ?? report.blocksTransformed + report.blocksSkipped} blocks`],
    ['FILE SIZE', formatReportBytes(report.outputSizeBytes), `orig ${formatReportBytes(report.originalSizeBytes)}`],
    ['WORD RATIO', report.integrity ? `${Math.round(report.integrity.lengthRatio * 100)}%` : '—', report.integrity ? `${report.integrity.originalWords} -> ${report.integrity.outputWords} words` : 'no text edits'],
  ];
  const gap = 8;
  const cardW = (contentW - gap * 3) / 4;
  kpis.forEach(([label, val, sub], idx) => {
    const x = mX + idx * (cardW + gap);
    page.drawRectangle({ x, y: y - 50, width: cardW, height: 50, color: colSurface, borderColor: colLine, borderWidth: 0.7 });
    page.drawText(label, { x: x + 10, y: y - 14, size: 6.5, font: bold, color: colMuted });
    page.drawText(val, { x: x + 10, y: y - 31, size: 13.5, font: bold, color: colDark });
    page.drawText(sanitizePdfWinAnsi(sub), { x: x + 10, y: y - 43, size: 6.8, font: reg, color: colMuted });
  });
  y -= 66;

  // Document Metadata Strip
  const metaRows: Array<[string, string]> = [
    ['Writing Mode', report.mode ? report.mode.replace(/_/g, ' ') : '—'],
    ['Processing Engine', report.providerLabel || 'AAHORA Built-In Engine (Free)'],
    ['Quality Mode', report.qualityMode || 'Lossless Original Media & Vector Layout'],
    ['Processing Time', formatReportDuration(report.durationMs)],
  ];
  page.drawText('PROCESSING PROFILE', { x: mX, y, size: 8, font: bold, color: colBrand });
  y -= 10;
  for (let i = 0; i < metaRows.length; i += 2) {
    const [k1, v1] = metaRows[i];
    const [k2, v2] = metaRows[i + 1] || ['', ''];
    page.drawText(`${k1}:`, { x: mX, y, size: 8, font: bold, color: colMuted });
    page.drawText(sanitizePdfWinAnsi(v1).slice(0, 38), { x: mX + 86, y, size: 8, font: reg, color: colDark });
    if (k2) {
      page.drawText(`${k2}:`, { x: mX + contentW / 2 + 6, y, size: 8, font: bold, color: colMuted });
      page.drawText(sanitizePdfWinAnsi(v2).slice(0, 38), { x: mX + contentW / 2 + 92, y, size: 8, font: reg, color: colDark });
    }
    y -= 14;
  }
  y -= 8;

  // Quality Validation Checks
  ensureSpace(40);
  page.drawText('QUALITY VALIDATION CHECKS', { x: mX, y, size: 8, font: bold, color: colBrand });
  y -= 12;
  for (const chk of report.checks) {
    const detailLines = wrap(chk.detail, contentW - 190, reg, 7.8);
    const rowH = Math.max(20, detailLines.length * 10 + 8);
    ensureSpace(rowH + 4);
    const badge = chk.passed ? 'PASS' : chk.severity === 'error' ? 'FAIL' : 'WARN';
    const bCol = chk.passed ? colOk : chk.severity === 'error' ? colErr : colWarn;
    page.drawRectangle({ x: mX, y: y - rowH, width: contentW, height: rowH, color: colSurface, borderColor: colLine, borderWidth: 0.5 });
    page.drawText(badge, { x: mX + 8, y: y - 13, size: 7, font: bold, color: bCol });
    page.drawText(sanitizePdfWinAnsi(chk.label).slice(0, 36), { x: mX + 42, y: y - 13, size: 8, font: bold, color: colDark });
    detailLines.forEach((dl, di) => {
      page.drawText(dl, { x: mX + 186, y: y - 13 - di * 10, size: 7.8, font: reg, color: colMuted });
    });
    y -= rowH + 4;
  }
  y -= 10;

  // Content Integrity Audit
  if (report.integrity) {
    ensureSpace(64);
    page.drawText('CONTENT & FACTUAL INTEGRITY AUDIT', { x: mX, y, size: 8, font: bold, color: colBrand });
    y -= 12;
    const intItems: Array<[string, string]> = [
      ['Missing URLs', String(report.integrity.missingUrls.length)],
      ['Missing Citations', String(report.integrity.missingCitations.length)],
      ['Missing Numbers', String(report.integrity.missingNumbers.length)],
      ['Duplicate Paragraphs', String(report.integrity.duplicateParagraphs)],
      ['Paragraph Match', report.integrity.paragraphCountMatch ? 'Matched' : `${report.integrity.originalParagraphs} -> ${report.integrity.outputParagraphs}`],
    ];
    const iw = contentW / intItems.length;
    page.drawRectangle({ x: mX, y: y - 34, width: contentW, height: 34, color: colSurface, borderColor: colLine, borderWidth: 0.6 });
    intItems.forEach(([lbl, val], idx) => {
      const ix = mX + idx * iw + 8;
      page.drawText(lbl, { x: ix, y: y - 12, size: 6.8, font: bold, color: colMuted });
      page.drawText(val, { x: ix, y: y - 26, size: 9.5, font: bold, color: colDark });
    });
    y -= 48;
  }

  // Page-by-Page Breakdown Table
  if (report.pageBreakdown?.length) {
    ensureSpace(44);
    page.drawText('PAGE-BY-PAGE BREAKDOWN', { x: mX, y, size: 8, font: bold, color: colBrand });
    y -= 12;
    const drawTableHeader = () => {
      page.drawRectangle({ x: mX, y: y - 18, width: contentW, height: 18, color: colDark });
      page.drawText('PAGE', { x: mX + 8, y: y - 12, size: 6.8, font: bold, color: rgb(1, 1, 1) });
      page.drawText('SIZE (PT)', { x: mX + 54, y: y - 12, size: 6.8, font: bold, color: rgb(1, 1, 1) });
      page.drawText('MODIFIED', { x: mX + 120, y: y - 12, size: 6.8, font: bold, color: rgb(1, 1, 1) });
      page.drawText('PRESERVED', { x: mX + 180, y: y - 12, size: 6.8, font: bold, color: rgb(1, 1, 1) });
      page.drawText('REFLOW', { x: mX + 244, y: y - 12, size: 6.8, font: bold, color: rgb(1, 1, 1) });
      page.drawText('STATUS', { x: mX + 294, y: y - 12, size: 6.8, font: bold, color: rgb(1, 1, 1) });
      page.drawText('NOTES', { x: mX + 372, y: y - 12, size: 6.8, font: bold, color: rgb(1, 1, 1) });
      y -= 18;
    };
    drawTableHeader();

    for (const row of report.pageBreakdown) {
      if (y - 20 < bottomLimit) {
        addNewPage();
        drawTableHeader();
      }
      const note = sanitizePdfWinAnsi(row.notes[0] || (row.isScannedLike ? 'Scanned page preserved' : 'OK')).slice(0, 34);
      const stLabel = row.status.replace(/_/g, ' ').toUpperCase();
      const stCol = row.status === 'processed' ? colOk : row.status === 'needs_review' ? colWarn : colMuted;
      page.drawRectangle({
        x: mX,
        y: y - 18,
        width: contentW,
        height: 18,
        color: row.pageNumber % 2 === 0 ? colSurface : rgb(1, 1, 1),
        borderColor: colLine,
        borderWidth: 0.4,
      });
      page.drawText(`#${row.pageNumber}`, { x: mX + 8, y: y - 12, size: 7.5, font: bold, color: colDark });
      page.drawText(`${row.widthPt}x${row.heightPt}`, { x: mX + 54, y: y - 12, size: 7.3, font: reg, color: colMuted });
      page.drawText(`${row.transformedBlocks}/${row.totalBlocks}`, { x: mX + 120, y: y - 12, size: 7.5, font: reg, color: colDark });
      page.drawText(`${row.preservedBlocks}`, { x: mX + 180, y: y - 12, size: 7.5, font: reg, color: colMuted });
      page.drawText(`${row.overflowBlocks}`, { x: mX + 244, y: y - 12, size: 7.5, font: reg, color: row.overflowBlocks > 0 ? colWarn : colMuted });
      page.drawText(stLabel, { x: mX + 294, y: y - 12, size: 6.8, font: bold, color: stCol });
      page.drawText(note, { x: mX + 372, y: y - 12, size: 7.0, font: reg, color: colMuted });
      y -= 18;
    }
    y -= 12;
  }

  // Warnings & Review Notes
  if (report.warnings.length) {
    ensureSpace(34);
    page.drawText('WARNINGS & REVIEW NOTES', { x: mX, y, size: 8, font: bold, color: colWarn });
    y -= 12;
    for (const w of report.warnings) {
      const wLines = wrap(`- ${w}`, contentW - 12, reg, 7.8);
      ensureSpace(wLines.length * 10 + 6);
      wLines.forEach((wl) => {
        page.drawText(wl, { x: mX + 4, y, size: 7.8, font: reg, color: colDark });
        y -= 10;
      });
      y -= 2;
    }
  }

  // Footers across all pages
  const allPages = pdfDoc.getPages();
  allPages.forEach((p, idx) => {
    const f = `Page ${idx + 1} of ${allPages.length}  ·  AAHORA Humanizer Studio  ·  https://aahora.ahsanali.bond`;
    p.drawLine({ start: { x: mX, y: 36 }, end: { x: pageW - mX, y: 36 }, thickness: 0.4, color: colLine });
    p.drawText(f, { x: mX, y: 24, size: 7.2, font: reg, color: colMuted });
  });

  return pdfDoc.save({ useObjectStreams: true });
}

export async function downloadPdfReportAsPdf(
  fileName: string,
  report: HumanizerPdfValidationReport
): Promise<void> {
  const bytes = await buildPdfReportPdfBytes(fileName, report);
  const blob = new Blob([bytes.slice()], { type: 'application/pdf' });
  triggerBlobDownload(blob, sanitizeDownloadFilename(fileName, 'report', 'pdf'));
}

export function downloadPdfReportAsJson(
  fileName: string,
  report: HumanizerPdfValidationReport
): void {
  const payload = JSON.stringify({ document: fileName, report }, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, sanitizeDownloadFilename(fileName, 'report', 'json'));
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
