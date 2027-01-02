import type { StudioTextEdit } from '../types/toolnova';

export interface ExtractedPdfTextRun {
  key: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  baselineOffset: number;
  fontFamily: 'Helvetica' | 'Times' | 'Courier';
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  bgColor: string;
  bgIsUniform: boolean;
}

interface RawSpan {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  baselineY: number;
  fontSize: number;
  fontFamily: 'Helvetica' | 'Times' | 'Courier';
  bold: boolean;
  italic: boolean;
}

type Rgb = [number, number, number];

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function colorDist(a: Rgb, b: Rgb): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function medianRgb(samples: Rgb[]): Rgb {
  if (!samples.length) return [255, 255, 255];
  const rs = samples.map((s) => s[0]).sort((a, b) => a - b);
  const gs = samples.map((s) => s[1]).sort((a, b) => a - b);
  const bs = samples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return [rs[mid], gs[mid], bs[mid]];
}

// Find the dominant background cluster so adjacent dark rules/text never corrupt bgColor.
function dominantBgCluster(samples: Rgb[]): { rgb: Rgb; spread: number } {
  if (!samples.length) return { rgb: [255, 255, 255], spread: 0 };

  const buckets = new Map<string, { count: number; sum: Rgb; pixels: Rgb[] }>();
  for (const s of samples) {
    const key = `${s[0] >> 4}_${s[1] >> 4}_${s[2] >> 4}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.sum[0] += s[0];
      existing.sum[1] += s[1];
      existing.sum[2] += s[2];
      existing.pixels.push(s);
    } else {
      buckets.set(key, { count: 1, sum: [s[0], s[1], s[2]], pixels: [s] });
    }
  }

  let best = { count: 0, sum: [255, 255, 255] as Rgb, pixels: [] as Rgb[] };
  for (const b of buckets.values()) {
    if (b.count > best.count) best = b;
  }

  const center: Rgb = best.count
    ? [best.sum[0] / best.count, best.sum[1] / best.count, best.sum[2] / best.count]
    : medianRgb(samples);

  // Compute robust spread: ignore extreme 15% outliers (borders/neighbor lines)
  const dists = samples.map((s) => colorDist(s, center)).sort((a, b) => a - b);
  const p85 = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.85))] ?? 0;

  return { rgb: medianRgb(best.pixels.length ? best.pixels : samples), spread: p85 };
}

function detectFontStyle(
  fontName: string,
  styleFamily: string | undefined,
  rawName: string | undefined
): { fontFamily: 'Helvetica' | 'Times' | 'Courier'; bold: boolean; italic: boolean } {
  const hint = `${rawName || ''} ${styleFamily || ''} ${fontName || ''}`.toLowerCase();

  let fontFamily: 'Helvetica' | 'Times' | 'Courier' = 'Helvetica';
  if (/courier|mono|consolas|menlo|inconsolata|code|fixed|typewriter/.test(hint)) {
    fontFamily = 'Courier';
  } else if (
    /times|serif|georgia|garamond|cambria|palatino|baskerville|book|minion|caslon|roman/.test(hint) &&
    !/sans-serif|sans/.test(hint)
  ) {
    fontFamily = 'Times';
  }

  const bold = /bold|black|heavy|semibold|demi|extrabold|ultrabold|\b700\b|\b800\b|\b900\b|-bd\b|\b_b\b/.test(hint);
  const italic = /italic|oblique|slant|\b-it\b|\b_i\b/.test(hint);

  return { fontFamily, bold, italic };
}

function sampleColorsFromBuffer(
  imgData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  scaleX: number,
  scaleY: number,
  box: { x: number; y: number; width: number; height: number }
): { bgColor: string; color: string; bgIsUniform: boolean } {
  try {
    const px = Math.floor(box.x * scaleX);
    const py = Math.floor(box.y * scaleY);
    const pw = Math.max(4, Math.ceil(box.width * scaleX));
    const ph = Math.max(4, Math.ceil(box.height * scaleY));

    const padX = Math.max(2, Math.round(scaleX * 2.2));
    const padY = Math.max(2, Math.round(scaleY * 2.0));
    const rx = Math.max(0, px - padX);
    const ry = Math.max(0, py - padY);
    const rw = Math.min(canvasW - rx, pw + padX * 2);
    const rh = Math.min(canvasH - ry, ph + padY * 2);
    if (rw <= 3 || rh <= 3) return { bgColor: '#FFFFFF', color: '#111827', bgIsUniform: true };

    const readPixel = (lx: number, ly: number): Rgb => {
      const gx = rx + lx;
      const gy = ry + ly;
      const idx = (gy * canvasW + gx) * 4;
      return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
    };

    // Sample clean outer perimeter ring (just outside glyph box)
    const bgSamples: Rgb[] = [];
    const stepX = Math.max(1, Math.floor(rw / 20));
    for (let lx = 0; lx < rw; lx += stepX) {
      bgSamples.push(readPixel(lx, 0));
      bgSamples.push(readPixel(lx, rh - 1));
    }
    const stepY = Math.max(1, Math.floor(rh / 8));
    for (let ly = 1; ly < rh - 1; ly += stepY) {
      bgSamples.push(readPixel(0, ly));
      bgSamples.push(readPixel(rw - 1, ly));
    }
    const { rgb: bgRgb, spread } = dominantBgCluster(bgSamples);
    const bgIsUniform = spread < 16;

    // Sample interior for strongest contrasting ink pixels relative to local background
    const scored: Array<{ rgb: Rgb; dist: number }> = [];
    const innerLeft = Math.min(rw - 1, px - rx);
    const innerTop = Math.min(rh - 1, py - ry);
    const innerRight = Math.min(rw - 1, innerLeft + pw);
    const innerBottom = Math.min(rh - 1, innerTop + ph);
    const ixStep = Math.max(1, Math.floor((innerRight - innerLeft) / 40));
    const iyStep = Math.max(1, Math.floor((innerBottom - innerTop) / 10));

    for (let ly = innerTop; ly <= innerBottom; ly += iyStep) {
      const leftPx = readPixel(0, ly);
      const rightPx = readPixel(rw - 1, ly);
      for (let lx = innerLeft; lx <= innerRight; lx += ixStep) {
        const p = readPixel(lx, ly);
        let localBg = bgRgb;
        if (!bgIsUniform) {
          const tx = (lx - innerLeft) / Math.max(1, innerRight - innerLeft);
          localBg = [
            leftPx[0] * (1 - tx) + rightPx[0] * tx,
            leftPx[1] * (1 - tx) + rightPx[1] * tx,
            leftPx[2] * (1 - tx) + rightPx[2] * tx,
          ];
        }
        const dist = colorDist(p, localBg);
        if (dist > 34) scored.push({ rgb: p, dist });
      }
    }

    if (!scored.length) {
      const luma = 0.299 * bgRgb[0] + 0.587 * bgRgb[1] + 0.114 * bgRgb[2];
      return {
        bgColor: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
        color: luma < 128 ? '#F8FAFC' : '#111827',
        bgIsUniform,
      };
    }

    scored.sort((a, b) => b.dist - a.dist);
    const topCount = Math.max(3, Math.min(scored.length, Math.ceil(scored.length * 0.25)));
    const fgRgb = medianRgb(scored.slice(0, topCount).map((s) => s.rgb));

    return {
      bgColor: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
      color: rgbToHex(fgRgb[0], fgRgb[1], fgRgb[2]),
      bgIsUniform,
    };
  } catch {
    return { bgColor: '#FFFFFF', color: '#111827', bgIsUniform: true };
  }
}

function fastMedian3(a: Rgb, b: Rgb, c: Rgb): Rgb {
  const med = (x: number, y: number, z: number) =>
    x > y ? (y > z ? y : x > z ? z : x) : x > z ? x : y > z ? z : y;
  return [med(a[0], b[0], c[0]), med(a[1], b[1], c[1]), med(a[2], b[2], c[2])];
}

/**
 * Fast background reconstruction from a pre-captured page ImageData buffer.
 * Uses a compact (max 64x32) 4-edge harmonic gradient patch so smooth gradients/tinted
 * cards preserve cleanly at ~100x faster speed and tiny PDF size.
 */
export function captureBgPatchFromImageData(
  pageImg: ImageData,
  pageDisplayW: number,
  pageDisplayH: number,
  box: { x: number; y: number; width: number; height: number },
  padPt = 0.8
): { bgPatchDataUrl?: string; bgColor: string; bgIsUniform: boolean } {
  const { data: srcData, width: canvasW, height: canvasH } = pageImg;
  if (canvasW <= 0 || canvasH <= 0) {
    return { bgColor: '#FFFFFF', bgIsUniform: true };
  }

  const scaleX = canvasW / Math.max(1, pageDisplayW);
  const scaleY = canvasH / Math.max(1, pageDisplayH);

  const bx = Math.max(0, Math.floor((box.x - padPt) * scaleX));
  const by = Math.max(0, Math.floor((box.y - padPt) * scaleY));
  const bw = Math.min(canvasW - bx, Math.max(4, Math.ceil((box.width + padPt * 2) * scaleX)));
  const bh = Math.min(canvasH - by, Math.max(4, Math.ceil((box.height + padPt * 2) * scaleY)));

  if (bw <= 4 || bh <= 4) return { bgColor: '#FFFFFF', bgIsUniform: true };

  try {
    const readGlobal = (gx: number, gy: number): Rgb => {
      const cx = Math.max(0, Math.min(canvasW - 1, Math.round(gx)));
      const cy = Math.max(0, Math.min(canvasH - 1, Math.round(gy)));
      const idx = (cy * canvasW + cx) * 4;
      return [srcData[idx], srcData[idx + 1], srcData[idx + 2]];
    };

    const topY = Math.max(0, by - 1);
    const botY = Math.min(canvasH - 1, by + bh);
    const leftX = Math.max(0, bx - 1);
    const rightX = Math.min(canvasW - 1, bx + bw);

    // Compact HD gradient patch (up to 192x96) preserves smooth gradients sharply without bloating PDF size
    const patchW = Math.max(8, Math.min(192, bw));
    const patchH = Math.max(6, Math.min(96, bh));

    const topStrip: Rgb[] = [];
    const botStrip: Rgb[] = [];
    const allSamples: Rgb[] = [];
    for (let i = 0; i < patchW; i += 1) {
      const gx = bx + (i / Math.max(1, patchW - 1)) * (bw - 1);
      const t = readGlobal(gx, topY);
      const b = readGlobal(gx, botY);
      topStrip.push(t);
      botStrip.push(b);
      if (i % 4 === 0) allSamples.push(t, b);
    }

    const leftStrip: Rgb[] = [];
    const rightStrip: Rgb[] = [];
    for (let j = 0; j < patchH; j += 1) {
      const gy = by + (j / Math.max(1, patchH - 1)) * (bh - 1);
      const l = readGlobal(leftX, gy);
      const r = readGlobal(rightX, gy);
      leftStrip.push(l);
      rightStrip.push(r);
      if (j % 3 === 0) allSamples.push(l, r);
    }

    const { rgb: dominantRgb, spread } = dominantBgCluster(allSamples);
    const bgColor = rgbToHex(dominantRgb[0], dominantRgb[1], dominantRgb[2]);
    const bgIsUniform = spread < 12;

    if (bgIsUniform) {
      return { bgColor, bgIsUniform: true };
    }

    const cleanStrip = (strip: Rgb[]): Rgb[] => {
      if (strip.length < 3) return strip;
      return strip.map((px, i) => {
        const prev = strip[Math.max(0, i - 1)];
        const next = strip[Math.min(strip.length - 1, i + 1)];
        const med = fastMedian3(prev, px, next);
        return colorDist(px, med) > 28 ? med : px;
      });
    };

    const topClean = cleanStrip(topStrip);
    const botClean = cleanStrip(botStrip);
    const leftClean = cleanStrip(leftStrip);
    const rightClean = cleanStrip(rightStrip);

    const patchCanvas = document.createElement('canvas');
    patchCanvas.width = patchW;
    patchCanvas.height = patchH;
    const pCtx = patchCanvas.getContext('2d');
    if (!pCtx) return { bgColor, bgIsUniform: false };

    const outImg = pCtx.createImageData(patchW, patchH);
    const out = outImg.data;
    const eps = 1.0;

    for (let y = 0; y < patchH; y += 1) {
      const l = leftClean[y];
      const r = rightClean[y];
      const dTop = y + eps;
      const dBot = patchH - 1 - y + eps;
      const wTop = 1 / (dTop * dTop);
      const wBot = 1 / (dBot * dBot);

      for (let x = 0; x < patchW; x += 1) {
        const t = topClean[x];
        const b = botClean[x];
        const dLeft = x + eps;
        const dRight = patchW - 1 - x + eps;
        const wLeft = 1 / (dLeft * dLeft);
        const wRight = 1 / (dRight * dRight);

        const wSum = wTop + wBot + wLeft + wRight;
        const idx = (y * patchW + x) * 4;
        out[idx] = Math.round((t[0] * wTop + b[0] * wBot + l[0] * wLeft + r[0] * wRight) / wSum);
        out[idx + 1] = Math.round((t[1] * wTop + b[1] * wBot + l[1] * wLeft + r[1] * wRight) / wSum);
        out[idx + 2] = Math.round((t[2] * wTop + b[2] * wBot + l[2] * wLeft + r[2] * wRight) / wSum);
        out[idx + 3] = 255;
      }
    }

    pCtx.putImageData(outImg, 0, 0);
    return {
      bgPatchDataUrl: patchCanvas.toDataURL('image/png'),
      bgColor,
      bgIsUniform: false,
    };
  } catch {
    return { bgColor: '#FFFFFF', bgIsUniform: true };
  }
}

export function captureBgPatchFromCanvas(
  canvas: HTMLCanvasElement,
  pageDisplayW: number,
  pageDisplayH: number,
  box: { x: number; y: number; width: number; height: number },
  padPt = 0.8
): { bgPatchDataUrl?: string; bgColor: string; bgIsUniform: boolean } {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
    return { bgColor: '#FFFFFF', bgIsUniform: true };
  }
  try {
    const pageImg = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return captureBgPatchFromImageData(pageImg, pageDisplayW, pageDisplayH, box, padPt);
  } catch {
    return { bgColor: '#FFFFFF', bgIsUniform: true };
  }
}

export async function extractPdfTextRuns(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfPage: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfjs: any,
  canvas: HTMLCanvasElement,
  rotation: number,
  preCapturedImageData?: ImageData
): Promise<ExtractedPdfTextRun[]> {
  const vp = pdfPage.getViewport({ scale: 1, rotation });
  const content = await pdfPage.getTextContent();
  const styles = (content.styles || {}) as Record<string, { fontFamily?: string; ascent?: number; descent?: number }>;

  const rawSpans: RawSpan[] = [];
  for (const item of content.items || []) {
    if (!('str' in item) || !item.str || !item.str.trim()) continue;
    const tx = pdfjs.Util.transform(vp.transform, item.transform);
    const fontSize = Math.max(5.5, Number(Math.hypot(tx[2], tx[3]).toFixed(1)));
    const baselineX = tx[4];
    const baselineY = tx[5];
    const width = Math.max(6, Number((item.width || fontSize * item.str.length * 0.52).toFixed(1)));

    const styleMeta = styles[item.fontName];
    const rawAscent = typeof styleMeta?.ascent === 'number' && styleMeta.ascent > 0.3 && styleMeta.ascent < 1.3 ? styleMeta.ascent : 0.85;
    const rawDescent = typeof styleMeta?.descent === 'number' && styleMeta.descent < 0 && styleMeta.descent > -0.6 ? styleMeta.descent : -0.22;

    const y = baselineY - fontSize * rawAscent;
    const height = Math.max(fontSize * (rawAscent - rawDescent + 0.04), fontSize * 1.08);

    let rawFontName: string | undefined;
    try {
      const resolvedObj = pdfPage.commonObjs?.has?.(item.fontName) ? pdfPage.commonObjs.get(item.fontName) : null;
      if (resolvedObj?.name) rawFontName = String(resolvedObj.name);
    } catch {
      // Optional internal font lookup
    }
    const { fontFamily, bold, italic } = detectFontStyle(item.fontName, styleMeta?.fontFamily, rawFontName);

    rawSpans.push({
      str: item.str,
      x: baselineX,
      y,
      width,
      height,
      baselineY,
      fontSize,
      fontFamily,
      bold,
      italic,
    });
  }

  // Sort top-to-bottom, left-to-right
  rawSpans.sort((a, b) => {
    const dy = a.baselineY - b.baselineY;
    if (Math.abs(dy) > Math.max(2, Math.min(a.fontSize, b.fontSize) * 0.35)) return dy;
    return a.x - b.x;
  });

  // Merge adjacent inline fragments on the same baseline with matching typography
  const grouped: RawSpan[] = [];
  for (const span of rawSpans) {
    const prev = grouped[grouped.length - 1];
    if (prev) {
      const sameLine = Math.abs(prev.baselineY - span.baselineY) <= Math.min(prev.fontSize, span.fontSize) * 0.28;
      const sameSize = Math.abs(prev.fontSize - span.fontSize) <= 1.2;
      const sameStyle = prev.fontFamily === span.fontFamily && prev.bold === span.bold && prev.italic === span.italic;
      const gap = span.x - (prev.x + prev.width);
      // Merge only natural word spacing; keep table columns / distant labels separate
      if (sameLine && sameSize && sameStyle && gap >= -prev.fontSize * 0.35 && gap <= prev.fontSize * 1.15) {
        const needsSpace = gap > prev.fontSize * 0.18 && !prev.str.endsWith(' ') && !span.str.startsWith(' ');
        prev.str = prev.str + (needsSpace ? ' ' : '') + span.str;
        const rightEdge = Math.max(prev.x + prev.width, span.x + span.width);
        prev.width = rightEdge - prev.x;
        prev.y = Math.min(prev.y, span.y);
        prev.height = Math.max(prev.height, span.height);
        continue;
      }
    }
    grouped.push({ ...span });
  }

  let pageImg: ImageData | null = preCapturedImageData || null;
  if (!pageImg) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      try {
        pageImg = ctx.getImageData(0, 0, canvas.width, canvas.height);
      } catch {
        pageImg = null;
      }
    }
  }
  const scaleX = canvas.width / Math.max(1, vp.width);
  const scaleY = canvas.height / Math.max(1, vp.height);

  return grouped.map((g, idx) => {
    const sampled = pageImg
      ? sampleColorsFromBuffer(pageImg.data, pageImg.width, pageImg.height, scaleX, scaleY, {
          x: g.x,
          y: g.y,
          width: g.width,
          height: g.height,
        })
      : { bgColor: '#FFFFFF', color: '#111827', bgIsUniform: true };

    return {
      key: `${Math.round(g.x)}_${Math.round(g.y)}_${idx}`,
      text: g.str,
      x: Number(g.x.toFixed(2)),
      y: Number(g.y.toFixed(2)),
      width: Number(g.width.toFixed(2)),
      height: Number(g.height.toFixed(2)),
      baselineOffset: Number((g.baselineY - g.y).toFixed(2)),
      fontFamily: g.fontFamily,
      fontSize: Number(g.fontSize.toFixed(1)),
      bold: g.bold,
      italic: g.italic,
      color: sampled.color,
      bgColor: sampled.bgColor,
      bgIsUniform: sampled.bgIsUniform,
    };
  });
}

export function cssFontFamily(family: 'Helvetica' | 'Times' | 'Courier'): string {
  if (family === 'Times') return 'Georgia, "Times New Roman", Times, serif';
  if (family === 'Courier') return '"Courier New", Courier, monospace';
  return 'Helvetica, Arial, "Liberation Sans", sans-serif';
}

export function buildTextEditPayload(
  pageId: string,
  run: ExtractedPdfTextRun,
  canvas?: HTMLCanvasElement | null,
  pageDisplaySize?: { w: number; h: number }
): Omit<StudioTextEdit, 'id'> {
  let bgColor = run.bgColor;
  let bgPatchDataUrl: string | undefined;

  if (canvas && pageDisplaySize) {
    const patch = captureBgPatchFromCanvas(canvas, pageDisplaySize.w, pageDisplaySize.h, {
      x: run.x,
      y: run.y,
      width: run.width,
      height: run.height,
    });
    bgColor = patch.bgColor;
    bgPatchDataUrl = patch.bgPatchDataUrl;
  }

  return {
    pageId,
    origText: run.text,
    text: run.text,
    x: run.x,
    y: run.y,
    origX: run.x,
    origY: run.y,
    width: run.width,
    height: run.height,
    origWidth: run.width,
    origHeight: run.height,
    baselineOffset: run.baselineOffset,
    fontFamily: run.fontFamily,
    fontSize: run.fontSize,
    bold: run.bold,
    italic: run.italic,
    color: run.color,
    bgColor,
    bgPatchDataUrl,
    bgMode: 'auto',
  };
}
