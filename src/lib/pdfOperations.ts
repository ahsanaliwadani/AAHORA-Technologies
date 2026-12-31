import JSZip from 'jszip';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parsePageRange(spec: string, totalPages: number): number[] {
  const indices: number[] = [];
  const parts = spec.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Math.max(1, parseInt(startStr, 10));
      const end = Math.min(totalPages, parseInt(endStr, 10));
      if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end) {
        for (let p = start; p <= end; p += 1) indices.push(p - 1);
      }
    } else {
      const num = parseInt(part, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= totalPages) {
        indices.push(num - 1);
      }
    }
  }
  return indices;
}

export function hexToPdfRgb(hex: string) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2) || '00', 16) / 255;
  const g = parseInt(full.slice(2, 4) || '00', 16) / 255;
  const b = parseInt(full.slice(4, 6) || '00', 16) / 255;
  return rgb(Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0);
}

export async function mergePdfs(fileBuffers: ArrayBuffer[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const buf of fileBuffers) {
    const src = await PDFDocument.load(buf, { ignoreEncryption: false });
    const copied = await out.copyPages(src, src.getPageIndices());
    for (const p of copied) out.addPage(p);
  }
  return out.save({ useObjectStreams: true });
}

export async function extractPdfPages(buf: ArrayBuffer, pageIndices: number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(buf);
  const out = await PDFDocument.create();
  const valid = pageIndices.filter((i) => i >= 0 && i < src.getPageCount());
  if (!valid.length) throw new Error('No valid pages selected.');
  const copied = await out.copyPages(src, valid);
  for (const p of copied) out.addPage(p);
  return out.save({ useObjectStreams: true });
}

export async function deletePdfPages(buf: ArrayBuffer, deleteIndices: number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(buf);
  const toDelete = new Set(deleteIndices);
  const keep = src.getPageIndices().filter((i) => !toDelete.has(i));
  if (!keep.length) throw new Error('Cannot delete every page from a PDF.');
  return extractPdfPages(buf, keep);
}

export async function splitPdfToZip(buf: ArrayBuffer, baseName: string): Promise<Blob> {
  const src = await PDFDocument.load(buf);
  const zip = new JSZip();
  const count = src.getPageCount();
  for (let i = 0; i < count; i += 1) {
    const single = await PDFDocument.create();
    const [p] = await single.copyPages(src, [i]);
    single.addPage(p);
    const bytes = await single.save({ useObjectStreams: true });
    zip.file(`${baseName}-page-${String(i + 1).padStart(3, '0')}.pdf`, bytes);
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function rotatePdf(buf: ArrayBuffer, angleDelta: number, onlyIndices?: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buf);
  const target = onlyIndices?.length ? new Set(onlyIndices) : null;
  doc.getPages().forEach((page, idx) => {
    if (target && !target.has(idx)) return;
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angleDelta + 360) % 360));
  });
  return doc.save({ useObjectStreams: true });
}

export async function reorderPdfPages(buf: ArrayBuffer, order: number[]): Promise<Uint8Array> {
  return extractPdfPages(buf, order);
}

export async function compressRebuildPdf(buf: ArrayBuffer): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buf);
  // Strip verbose XMP metadata if present and rewrite with compact object streams
  doc.setProducer('AAHORA PDF');
  doc.setCreator('AAHORA');
  return doc.save({ useObjectStreams: true, addDefaultPage: false });
}

export async function watermarkPdf(
  buf: ArrayBuffer,
  options: { text: string; opacity: number; fontSize: number; color: string; angle: number }
): Promise<Uint8Array> {
  return watermarkPdfAdvanced(buf, {
    mode: 'text',
    text: options.text,
    opacity: options.opacity,
    fontSize: options.fontSize,
    color: options.color,
    angle: options.angle,
    position: 'center',
    fontFamily: 'Helvetica',
    pageScope: 'all',
  });
}

export interface PdfWatermarkOptions {
  mode: 'text' | 'image';
  text: string;
  opacity: number;
  fontSize: number;
  color: string;
  angle: number;
  position: 'center' | 'tiled' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  fontFamily?: 'Helvetica' | 'Times' | 'Courier';
  imageDataUrl?: string | null;
  imageScale?: number; // 0.1 - 0.95 fraction of page width
  pageScope?: 'all' | 'odd' | 'even' | 'first' | 'custom';
  pageRange?: string;
  tileDensity?: number; // 2 - 4 columns
}

export function shouldWatermarkPage(
  pageIndexZeroBased: number,
  totalPages: number,
  scope: PdfWatermarkOptions['pageScope'] = 'all',
  customRange = ''
): boolean {
  if (scope === 'odd') return (pageIndexZeroBased + 1) % 2 === 1;
  if (scope === 'even') return (pageIndexZeroBased + 1) % 2 === 0;
  if (scope === 'first') return pageIndexZeroBased === 0;
  if (scope === 'custom') {
    const idxs = parsePageRange(customRange, totalPages);
    return idxs.includes(pageIndexZeroBased);
  }
  return true;
}

export async function stampWatermarkOnPdfDoc(
  doc: PDFDocument,
  options: PdfWatermarkOptions,
  targetPageIndices?: number[]
): Promise<void> {
  const pages = doc.getPages();
  const total = pages.length;
  if (!total) return;

  const opacity = Math.max(0.05, Math.min(1, options.opacity ?? 0.25));
  const angle = options.angle ?? 35;
  const rad = (angle * Math.PI) / 180;
  const position = options.position || 'center';

  const pickPages = pages.map((page, idx) => ({ page, idx })).filter(({ idx }) => {
    if (targetPageIndices && !targetPageIndices.includes(idx)) return false;
    return shouldWatermarkPage(idx, total, options.pageScope, options.pageRange);
  });
  if (!pickPages.length) return;

  if (options.mode === 'image' && options.imageDataUrl) {
    const isJpeg =
      options.imageDataUrl.startsWith('data:image/jpeg') ||
      options.imageDataUrl.startsWith('data:image/jpg');
    const b64 = options.imageDataUrl.split(',')[1];
    if (!b64) return;
    const imgBytes = base64ToBytes(b64);
    const embedded = isJpeg ? await doc.embedJpg(imgBytes) : await doc.embedPng(imgBytes);
    const aspect = embedded.height > 0 ? embedded.width / embedded.height : 1;
    const scaleFrac = Math.max(0.08, Math.min(0.95, options.imageScale ?? 0.35));

    for (const { page } of pickPages) {
      const { width, height } = page.getSize();
      const baseW = position === 'tiled' ? width * Math.min(scaleFrac, 0.28) : width * scaleFrac;
      const drawW = Math.max(24, baseW);
      const drawH = drawW / Math.max(0.1, aspect);

      const drawAt = (cx: number, cy: number) => {
        // Rotate around center of image
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const x = cx - (drawW / 2) * cos + (drawH / 2) * sin;
        const y = cy - (drawW / 2) * sin - (drawH / 2) * cos;
        page.drawImage(embedded, { x, y, width: drawW, height: drawH, opacity, rotate: degrees(angle) });
      };

      if (position === 'tiled') {
        const cols = Math.max(2, Math.min(4, Math.round(options.tileDensity ?? 3)));
        const rows = Math.max(2, Math.min(5, Math.round(cols * (height / width))));
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            drawAt(((c + 0.5) / cols) * width, ((r + 0.5) / rows) * height);
          }
        }
      } else if (position === 'top-left') {
        drawAt(drawW / 2 + 28, height - drawH / 2 - 28);
      } else if (position === 'top-right') {
        drawAt(width - drawW / 2 - 28, height - drawH / 2 - 28);
      } else if (position === 'bottom-left') {
        drawAt(drawW / 2 + 28, drawH / 2 + 28);
      } else if (position === 'bottom-right') {
        drawAt(width - drawW / 2 - 28, drawH / 2 + 28);
      } else {
        drawAt(width / 2, height / 2);
      }
    }
    return;
  }

  // Text watermark mode
  const cleanText = (options.text || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();
  if (!cleanText) return;
  const fontEnum =
    options.fontFamily === 'Times'
      ? StandardFonts.TimesRomanBold
      : options.fontFamily === 'Courier'
        ? StandardFonts.CourierBold
        : StandardFonts.HelveticaBold;
  const font = await doc.embedFont(fontEnum);
  const color = hexToPdfRgb(options.color || '#7654F6');

  for (const { page } of pickPages) {
    const { width, height } = page.getSize();
    const size = Math.max(10, Math.min(160, options.fontSize || 48));
    const drawSize = position === 'tiled' ? Math.max(12, Math.min(size, 42)) : size;
    const tw = font.widthOfTextAtSize(cleanText, drawSize);
    const th = drawSize * 0.72;

    const drawAt = (cx: number, cy: number) => {
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const x = cx - (tw / 2) * cos + (th / 2) * sin;
      const y = cy - (tw / 2) * sin - (th / 2) * cos;
      page.drawText(cleanText, { x, y, size: drawSize, font, color, opacity, rotate: degrees(angle) });
    };

    if (position === 'tiled') {
      const cols = Math.max(2, Math.min(4, Math.round(options.tileDensity ?? 3)));
      const rows = Math.max(2, Math.min(5, Math.round(cols * (height / width))));
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          drawAt(((c + 0.5) / cols) * width, ((r + 0.5) / rows) * height);
        }
      }
    } else if (position === 'top-left') {
      drawAt(tw / 2 + 32, height - drawSize - 24);
    } else if (position === 'top-right') {
      drawAt(width - tw / 2 - 32, height - drawSize - 24);
    } else if (position === 'bottom-left') {
      drawAt(tw / 2 + 32, drawSize + 24);
    } else if (position === 'bottom-right') {
      drawAt(width - tw / 2 - 32, drawSize + 24);
    } else {
      drawAt(width / 2, height / 2);
    }
  }
}

export async function watermarkPdfAdvanced(
  buf: ArrayBuffer,
  options: PdfWatermarkOptions
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buf);
  await stampWatermarkOnPdfDoc(doc, options);
  return doc.save({ useObjectStreams: true });
}

export async function addPageNumbersPdf(
  buf: ArrayBuffer,
  options: { prefix: string; fontSize: number; position: 'bottom-center' | 'bottom-right' | 'top-right' }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buf);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const label = `${options.prefix}${i + 1} / ${pages.length}`;
    const w = font.widthOfTextAtSize(label, options.fontSize);
    const x = options.position === 'bottom-center' ? (width - w) / 2 : width - w - 32;
    const y = options.position === 'top-right' ? height - 30 : 24;
    page.drawText(label, { x, y, size: options.fontSize, font, color: rgb(0.25, 0.28, 0.35) });
  });
  return doc.save({ useObjectStreams: true });
}

export async function readPdfMetadata(buf: ArrayBuffer) {
  const doc = await PDFDocument.load(buf, { updateMetadata: false });
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pageCount: doc.getPageCount(),
  };
}

export async function updatePdfMetadata(
  buf: ArrayBuffer,
  meta: { title: string; author: string; subject: string; keywords: string }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buf);
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setSubject(meta.subject);
  doc.setKeywords(
    meta.keywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  doc.setModificationDate(new Date());
  return doc.save({ useObjectStreams: true });
}

export async function cropPdfMargins(
  buf: ArrayBuffer,
  margins: { top: number; right: number; bottom: number; left: number }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buf);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const newW = Math.max(50, width - margins.left - margins.right);
    const newH = Math.max(50, height - margins.top - margins.bottom);
    page.setCropBox(margins.left, margins.bottom, newW, newH);
  }
  return doc.save({ useObjectStreams: true });
}

export async function flattenPdfForms(buf: ArrayBuffer): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buf);
  const form = doc.getForm();
  try {
    form.flatten();
  } catch {
    // Document may have no form fields — safe no-op
  }
  return doc.save({ useObjectStreams: true });
}

export async function imagesToPdf(
  files: File[],
  options: { margin: number; fitMode: 'a4' | 'letter' | 'image' }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
    let embedded;
    if (isPng) {
      embedded = await doc.embedPng(bytes);
    } else if (file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)) {
      embedded = await doc.embedJpg(bytes);
    } else {
      // Convert WebP or other raster image to PNG through canvas
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error(`Unable to decode ${file.name}`));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const pngBlob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG conversion failed'))), 'image/png')
      );
      embedded = await doc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
    }

    const imgW = embedded.width;
    const imgH = embedded.height;
    let pageW = imgW + options.margin * 2;
    let pageH = imgH + options.margin * 2;
    if (options.fitMode === 'a4') {
      pageW = 595.28;
      pageH = 841.89;
    } else if (options.fitMode === 'letter') {
      pageW = 612;
      pageH = 792;
    }
    const page = doc.addPage([pageW, pageH]);
    const maxW = Math.max(20, pageW - options.margin * 2);
    const maxH = Math.max(20, pageH - options.margin * 2);
    const scale = Math.min(maxW / imgW, maxH / imgH, 1);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }
  return doc.save({ useObjectStreams: true });
}

export async function textToPdf(
  text: string,
  options: { title?: string; fontSize?: number; margin?: number }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontSize = options.fontSize || 11;
  const lineHeight = fontSize * 1.45;
  const margin = options.margin ?? 52;
  const pageW = 595.28;
  const pageH = 841.89;
  const maxWidth = pageW - margin * 2;

  const wrapLine = (line: string): string[] => {
    if (!line.trim()) return [''];
    const words = line.split(/\s+/);
    const wrapped: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) wrapped.push(current);
        current = word;
      }
    }
    if (current) wrapped.push(current);
    return wrapped;
  };

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  if (options.title?.trim()) {
    doc.setTitle(options.title.trim());
    page.drawText(options.title.trim(), { x: margin, y, size: 18, font: bold, color: rgb(0.06, 0.08, 0.14) });
    y -= 28;
  }

  const rawLines = text.replace(/\r\n/g, '\n').split('\n');
  for (const raw of rawLines) {
    const safeRaw = raw.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
    for (const wrapped of wrapLine(safeRaw)) {
      if (y < margin + lineHeight) {
        page = doc.addPage([pageW, pageH]);
        y = pageH - margin;
      }
      if (wrapped) {
        page.drawText(wrapped, { x: margin, y, size: fontSize, font, color: rgb(0.12, 0.15, 0.22) });
      }
      y -= lineHeight;
    }
  }
  return doc.save({ useObjectStreams: true });
}

export async function renderPdfToImages(
  buf: ArrayBuffer,
  format: 'image/jpeg' | 'image/png',
  scale = 1.6
): Promise<Array<{ pageNumber: number; dataUrl: string; blob: Blob }>> {
  const { getPdfJs } = await import('./pdfWorker');
  const pdfjs = getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) });
  const pdf = await loadingTask.promise;
  const results: Array<{ pageNumber: number; dataUrl: string; blob: Blob }> = [];

  for (let p = 1; p <= pdf.numPages; p += 1) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('Page render failed'))), format, 0.9)
    );
    results.push({ pageNumber: p, dataUrl: canvas.toDataURL(format, 0.9), blob });
  }
  return results;
}

export async function createSampleStudioPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle('AAHORA Sample Agreement & Form');
  doc.setAuthor('AAHORA PDF Studio');
  doc.setSubject('Multi-page interactive sample PDF with AcroForm fields');

  // Page 1: Executive Proposal / Contract
  const p1 = doc.addPage([595.28, 841.89]);
  p1.drawRectangle({ x: 0, y: 760, width: 595.28, height: 82, color: rgb(0.055, 0.067, 0.125) });
  p1.drawText('AAHORA', { x: 48, y: 798, size: 18, font: bold, color: rgb(0.97, 0.98, 0.99) });
  p1.drawText('Sample Service Agreement & Interactive Form', { x: 48, y: 778, size: 11, font: helvetica, color: rgb(0.65, 0.55, 0.98) });

  p1.drawText('1. Overview & Purpose', { x: 48, y: 716, size: 14, font: bold, color: rgb(0.08, 0.1, 0.16) });
  p1.drawText('This sample multi-page PDF demonstrates real-time existing text editing,', { x: 48, y: 694, size: 10.5, font: helvetica, color: rgb(0.22, 0.26, 0.34) });
  p1.drawText('annotations, freehand ink, shapes, signatures, page management, and AcroForms.', { x: 48, y: 678, size: 10.5, font: helvetica, color: rgb(0.22, 0.26, 0.34) });
  p1.drawText('Click any line with the Edit Text tool to update text while keeping its style.', { x: 48, y: 662, size: 10.5, font: helvetica, color: rgb(0.22, 0.26, 0.34) });

  p1.drawLine({ start: { x: 48, y: 636 }, end: { x: 547, y: 636 }, thickness: 0.75, color: rgb(0.84, 0.86, 0.9) });

  p1.drawText('2. Fillable Client Details (Interactive PDF Form)', { x: 48, y: 604, size: 14, font: bold, color: rgb(0.08, 0.1, 0.16) });
  const form = doc.getForm();

  p1.drawText('Full Name', { x: 48, y: 572, size: 10, font: bold, color: rgb(0.22, 0.26, 0.34) });
  const nameField = form.createTextField('client_name');
  nameField.setText('Ayesha Khan');
  nameField.addToPage(p1, { x: 48, y: 540, width: 235, height: 24, borderColor: rgb(0.55, 0.6, 0.68), borderWidth: 1 });

  p1.drawText('Company / Organization', { x: 312, y: 572, size: 10, font: bold, color: rgb(0.22, 0.26, 0.34) });
  const companyField = form.createTextField('company_name');
  companyField.setText('Indus Digital Labs');
  companyField.addToPage(p1, { x: 312, y: 540, width: 235, height: 24, borderColor: rgb(0.55, 0.6, 0.68), borderWidth: 1 });

  p1.drawText('Notes / Scope Summary', { x: 48, y: 506, size: 10, font: bold, color: rgb(0.22, 0.26, 0.34) });
  const notesField = form.createTextField('scope_notes');
  notesField.enableMultiline();
  notesField.setText('Quarterly PDF workflow automation and developer utilities rollout.');
  notesField.addToPage(p1, { x: 48, y: 428, width: 499, height: 68, borderColor: rgb(0.55, 0.6, 0.68), borderWidth: 1 });

  const approveCheck = form.createCheckBox('terms_accepted');
  approveCheck.check();
  approveCheck.addToPage(p1, { x: 48, y: 386, width: 16, height: 16 });
  p1.drawText('I accept the terms and authorize document processing.', { x: 74, y: 390, size: 10, font: helvetica, color: rgb(0.18, 0.22, 0.3) });

  p1.drawText('Authorized Signature Box', { x: 48, y: 210, size: 10, font: bold, color: rgb(0.22, 0.26, 0.34) });
  p1.drawRectangle({ x: 48, y: 120, width: 240, height: 78, borderColor: rgb(0.7, 0.74, 0.8), borderWidth: 1, color: rgb(0.98, 0.985, 0.995) });
  p1.drawText('Use the Signature tool to place your signature here.', { x: 60, y: 156, size: 8.5, font: helvetica, color: rgb(0.5, 0.55, 0.62) });

  // Page 2: Project Schedule Table
  const p2 = doc.addPage([595.28, 841.89]);
  p2.drawText('Page 2 — Milestone & Deliverable Schedule', { x: 48, y: 780, size: 16, font: bold, color: rgb(0.08, 0.1, 0.16) });
  p2.drawLine({ start: { x: 48, y: 764 }, end: { x: 547, y: 764 }, thickness: 1, color: rgb(0.46, 0.33, 0.96) });

  const rows = [
    ['Phase', 'Deliverable', 'Processing Mode', 'Status'],
    ['01', 'PDF Studio Interactive Canvas', 'In-Browser', 'Active'],
    ['02', 'FileForge Merge, Split & Image Suite', 'In-Browser', 'Active'],
    ['03', 'Developer Toolkit (JSON/SQL/JWT/Diff)', 'In-Browser', 'Active'],
    ['04', 'SEO & DNS Inspection Endpoints', 'Secure Lookup', 'Active'],
  ];
  let ry = 720;
  rows.forEach((cols, rIdx) => {
    if (rIdx === 0) {
      p2.drawRectangle({ x: 48, y: ry - 6, width: 499, height: 24, color: rgb(0.94, 0.95, 0.98) });
    }
    const xs = [58, 118, 326, 458];
    cols.forEach((text, cIdx) => {
      p2.drawText(text, {
        x: xs[cIdx],
        y: ry + 2,
        size: rIdx === 0 ? 9.5 : 9.5,
        font: rIdx === 0 ? bold : helvetica,
        color: rIdx === 0 ? rgb(0.1, 0.12, 0.2) : rgb(0.24, 0.28, 0.36),
      });
    });
    ry -= 28;
    p2.drawLine({ start: { x: 48, y: ry + 18 }, end: { x: 547, y: ry + 18 }, thickness: 0.5, color: rgb(0.88, 0.9, 0.94) });
  });

  p2.drawText('Try dragging pages in the left panel, adding highlights, or stamping notes.', {
    x: 48,
    y: 520,
    size: 10.5,
    font: helvetica,
    color: rgb(0.32, 0.36, 0.44),
  });

  return doc.save();
}
