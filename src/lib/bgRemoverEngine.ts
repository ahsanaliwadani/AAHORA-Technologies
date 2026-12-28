import type { BackgroundRemovalPipeline } from '@huggingface/transformers';

export type BgModelProfile = 'general' | 'portrait';

export interface BgStageProgress {
  phase: 'preparing' | 'analyzing' | 'refining';
  progress: number; // 0 - 100
  message: string;
}

export interface DecodedSourceImage {
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  wasDownscaledForMemory: boolean;
  rgba: Uint8ClampedArray;
  previewDataUrl: string;
}

export interface CutoutAdjustments {
  edgeShift: number; // -10 to +10 px
  edgeSmooth: number; // 0 to 10
  feather: number; // 0 to 24 px
  edgeCleanup: number; // 0 to 100 %
  decontaminate: boolean;
  bgType: 'transparent' | 'white' | 'black' | 'color' | 'image';
  bgColor: string;
  bgImageFit: 'cover' | 'contain';
  bgImageBlur: number; // 0 to 24 px
}

export const DEFAULT_ADJUSTMENTS: CutoutAdjustments = {
  edgeShift: 0,
  edgeSmooth: 1,
  feather: 1,
  edgeCleanup: 10,
  decontaminate: true,
  bgType: 'transparent',
  bgColor: '#7654F6',
  bgImageFit: 'cover',
  bgImageBlur: 0,
};

const MODEL_IDS: Record<BgModelProfile, string> = {
  // Apache-2.0 licensed general salient segmentation & matting model (IS-Net based)
  general: 'onnx-community/ormbg-ONNX',
  // Apache-2.0 licensed fast portrait matting model (MODNet)
  portrait: 'Xenova/modnet',
};

const MAX_INFERENCE_DIM = 1280;

function getSafeMaxOutputDim(): number {
  if (typeof navigator === 'undefined') return 2560;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory;
  const isSmallViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  if (isSmallViewport || (typeof mem === 'number' && mem <= 4)) {
    return 2048;
  }
  return 3200;
}

const pipelineCache = new Map<string, BackgroundRemovalPipeline>();
const pipelineLoadPromises = new Map<string, Promise<BackgroundRemovalPipeline>>();
let webGpuUnsupported = false;
let activeAbortController: AbortController | null = null;
let fetchPatched = false;

async function hasWorkingWebGpu(): Promise<boolean> {
  if (webGpuUnsupported) return false;
  try {
    const nav = navigator as Navigator & {
      gpu?: { requestAdapter?: () => Promise<unknown | null> };
    };
    if (!nav.gpu?.requestAdapter) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function getOrCreateSegmenter(
  profile: BgModelProfile,
  onProgress: (p: BgStageProgress) => void,
  signal: AbortSignal
): Promise<{ segmenter: BackgroundRemovalPipeline; backendKey: string }> {
  const transformers = await import('@huggingface/transformers');
  const { env, LogLevel, pipeline } = transformers;

  env.allowLocalModels = false;
  env.useBrowserCache = true;
  env.useWasmCache = true;
  env.logLevel = LogLevel.ERROR;

  if (env.backends?.onnx?.wasm) {
    env.backends.onnx.wasm.numThreads = globalThis.crossOriginIsolated
      ? Math.min(4, navigator.hardwareConcurrency || 2)
      : 1;
  }

  if (!fetchPatched) {
    const baseFetch = globalThis.fetch.bind(globalThis);
    env.fetch = (input: string | URL, init?: RequestInit) => {
      const mergedInit: RequestInit = { ...(init || {}) };
      if (activeAbortController && !mergedInit.signal) {
        mergedInit.signal = activeAbortController.signal;
      }
      return baseFetch(input, mergedInit);
    };
    fetchPatched = true;
  }

  const useWebGpu = await hasWorkingWebGpu();
  const devicePriority: Array<'webgpu' | 'wasm'> = useWebGpu ? ['webgpu', 'wasm'] : ['wasm'];
  const modelId = MODEL_IDS[profile];

  let lastErr: unknown = null;

  for (const device of devicePriority) {
    if (signal.aborted) {
      throw new DOMException('Cancelled by user.', 'AbortError');
    }

    const cacheKey = `${profile}:${device}`;
    const existing = pipelineCache.get(cacheKey);
    if (existing) {
      onProgress({ phase: 'analyzing', progress: 74, message: 'Detecting main subject...' });
      return { segmenter: existing, backendKey: cacheKey };
    }

    const fileProgress = new Map<string, { loaded: number; total: number }>();

    try {
      activeAbortController = new AbortController();
      const abortListener = () => activeAbortController?.abort();
      signal.addEventListener('abort', abortListener, { once: true });

      const loadPromise =
        pipelineLoadPromises.get(cacheKey) ||
        (async () => {
          onProgress({
            phase: 'preparing',
            progress: 6,
            message: 'Preparing AI cutout studio...',
          });

          const created = (await pipeline('background-removal', modelId, {
            device,
            dtype: 'q8',
            progress_callback: (info: Record<string, unknown>) => {
              if (signal.aborted) return;
              const status = String(info.status || '');
              const file = String(info.file || 'model');
              if (status === 'initiate') {
                fileProgress.set(file, { loaded: 0, total: Number(info.total) || 1 });
              } else if (status === 'progress') {
                const loaded = Number(info.loaded) || 0;
                const total = Math.max(1, Number(info.total) || 1);
                fileProgress.set(file, { loaded, total });
                let sumLoaded = 0;
                let sumTotal = 0;
                for (const entry of fileProgress.values()) {
                  sumLoaded += entry.loaded;
                  sumTotal += entry.total;
                }
                const ratio = sumTotal > 0 ? Math.min(1, sumLoaded / sumTotal) : 0;
                const pct = Math.max(8, Math.min(72, Math.round(8 + ratio * 64)));
                onProgress({
                  phase: 'preparing',
                  progress: pct,
                  message: `Loading cutout model (${Math.round(ratio * 100)}%)...`,
                });
              } else if (status === 'done') {
                const prev = fileProgress.get(file);
                if (prev) {
                  fileProgress.set(file, { loaded: prev.total, total: prev.total });
                }
              } else if (status === 'ready') {
                onProgress({
                  phase: 'analyzing',
                  progress: 74,
                  message: 'Detecting main subject...',
                });
              }
            },
          })) as unknown as BackgroundRemovalPipeline;

          return created;
        })();

      pipelineLoadPromises.set(cacheKey, loadPromise);
      const segmenter = await loadPromise.finally(() => {
        signal.removeEventListener('abort', abortListener);
        activeAbortController = null;
        pipelineLoadPromises.delete(cacheKey);
      });

      if (signal.aborted) {
        throw new DOMException('Cancelled by user.', 'AbortError');
      }

      pipelineCache.set(cacheKey, segmenter);
      return { segmenter, backendKey: cacheKey };
    } catch (err) {
      lastErr = err;
      if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw new DOMException('Cancelled by user.', 'AbortError');
      }
      if (device === 'webgpu') {
        webGpuUnsupported = true;
        continue;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Unable to initialize the cutout engine. Please check your connection and try again.');
}

export async function decodeImageFile(file: File | Blob): Promise<DecodedSourceImage> {
  const maxDim = getSafeMaxOutputDim();
  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;
  let objectUrl = '';

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
    }
  } catch {
    bitmap = null;
  }

  let origW = 0;
  let origH = 0;

  if (bitmap) {
    origW = bitmap.width;
    origH = bitmap.height;
  } else {
    objectUrl = URL.createObjectURL(file);
    imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode this image file. It may be corrupted or unsupported.'));
      img.src = objectUrl;
    });
    origW = imgEl.naturalWidth;
    origH = imgEl.naturalHeight;
  }

  try {
    if (!origW || !origH) {
      throw new Error('Image has invalid dimensions.');
    }

    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const width = Math.max(1, Math.round(origW * scale));
    const height = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Device graphics context is unavailable.');
    }

    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, width, height);
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, width, height);
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    const previewDataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;

    return {
      width,
      height,
      originalWidth: origW,
      originalHeight: origH,
      wasDownscaledForMemory: scale < 1,
      rgba: imageData.data,
      previewDataUrl,
    };
  } finally {
    if (bitmap) bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export async function runAiSegmentation(
  source: DecodedSourceImage,
  profile: BgModelProfile,
  onProgress: (p: BgStageProgress) => void,
  signal: AbortSignal
): Promise<Uint8ClampedArray> {
  if (signal.aborted) {
    throw new DOMException('Cancelled by user.', 'AbortError');
  }

  const { RawImage } = await import('@huggingface/transformers');
  const { segmenter, backendKey } = await getOrCreateSegmenter(profile, onProgress, signal);

  if (signal.aborted) {
    throw new DOMException('Cancelled by user.', 'AbortError');
  }

  onProgress({ phase: 'analyzing', progress: 80, message: 'Analyzing subject & edges...' });

  // Build memory-optimized working canvas for inference
  const workScale = Math.min(1, MAX_INFERENCE_DIM / Math.max(source.width, source.height));
  const workW = Math.max(1, Math.round(source.width * workScale));
  const workH = Math.max(1, Math.round(source.height * workScale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = source.width;
  srcCanvas.height = source.height;
  const srcCtx = srcCanvas.getContext('2d')!;
  srcCtx.putImageData(new ImageData(new Uint8ClampedArray(source.rgba), source.width, source.height), 0, 0);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const workCtx = workCanvas.getContext('2d')!;
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';
  workCtx.drawImage(srcCanvas, 0, 0, workW, workH);

  // Release source temp canvas promptly
  srcCanvas.width = 0;
  srcCanvas.height = 0;

  let outputRaw: Awaited<ReturnType<BackgroundRemovalPipeline>>;
  try {
    const rawInput = RawImage.fromCanvas(workCanvas);
    try {
      outputRaw = await segmenter(rawInput);
    } catch (err) {
      if (backendKey.endsWith(':webgpu')) {
        webGpuUnsupported = true;
        pipelineCache.delete(backendKey);
        const fallback = await getOrCreateSegmenter(profile, onProgress, signal);
        outputRaw = await fallback.segmenter(rawInput);
      } else {
        throw err;
      }
    }
  } finally {
    workCanvas.width = 0;
    workCanvas.height = 0;
  }

  if (signal.aborted) {
    throw new DOMException('Cancelled by user.', 'AbortError');
  }

  onProgress({ phase: 'refining', progress: 93, message: 'Refining cutout matte...' });

  // Extract alpha mask into full output resolution
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = outputRaw.width;
  maskCanvas.height = outputRaw.height;
  const maskCtx = maskCanvas.getContext('2d')!;
  const maskImg = maskCtx.createImageData(outputRaw.width, outputRaw.height);
  const srcData = outputRaw.data;
  const ch = outputRaw.channels;

  for (let i = 0, p = 0; i < maskImg.data.length; i += 4, p += ch) {
    const alpha = ch === 4 ? srcData[p + 3] : srcData[p];
    maskImg.data[i] = alpha;
    maskImg.data[i + 1] = alpha;
    maskImg.data[i + 2] = alpha;
    maskImg.data[i + 3] = 255;
  }
  maskCtx.putImageData(maskImg, 0, 0);

  const fullMaskCanvas = document.createElement('canvas');
  fullMaskCanvas.width = source.width;
  fullMaskCanvas.height = source.height;
  const fullMaskCtx = fullMaskCanvas.getContext('2d', { willReadFrequently: true })!;
  fullMaskCtx.imageSmoothingEnabled = true;
  fullMaskCtx.imageSmoothingQuality = 'high';
  fullMaskCtx.drawImage(maskCanvas, 0, 0, source.width, source.height);

  const fullMaskData = fullMaskCtx.getImageData(0, 0, source.width, source.height).data;
  const alphaOut = new Uint8ClampedArray(source.width * source.height);
  for (let i = 0, j = 0; i < alphaOut.length; i++, j += 4) {
    alphaOut[i] = fullMaskData[j];
  }

  maskCanvas.width = 0;
  maskCanvas.height = 0;
  fullMaskCanvas.width = 0;
  fullMaskCanvas.height = 0;

  onProgress({ phase: 'refining', progress: 100, message: 'Complete' });
  return alphaOut;
}

function morphAlpha1Pass(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number,
  mode: 'erode' | 'dilate'
): Uint8ClampedArray {
  if (radius <= 0) return src;
  const r = Math.min(12, Math.round(radius));
  const temp = new Uint8ClampedArray(w * h);
  const dst = new Uint8ClampedArray(w * h);

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      let best = mode === 'erode' ? 255 : 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let xx = x0; xx <= x1; xx++) {
        const v = src[rowOffset + xx];
        if (mode === 'erode' ? v < best : v > best) best = v;
      }
      temp[rowOffset + x] = best;
    }
  }

  // Vertical pass
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      let best = mode === 'erode' ? 255 : 0;
      for (let yy = y0; yy <= y1; yy++) {
        const v = temp[yy * w + x];
        if (mode === 'erode' ? v < best : v > best) best = v;
      }
      dst[rowOffset + x] = best;
    }
  }
  return dst;
}

function blurAlphaSeparable(src: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const r = Math.min(24, Math.round(radius));
  if (r <= 0) return src;
  const temp = new Uint8ClampedArray(w * h);
  const dst = new Uint8ClampedArray(w * h);

  // Two-pass box blur approximates Gaussian cleanly in O(W*H) independent of radius using sliding window
  const runH = (input: Uint8ClampedArray, output: Uint8ClampedArray) => {
    const win = r * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        sum += input[row + Math.max(0, Math.min(w - 1, k))];
      }
      output[row] = Math.round(sum / win);
      for (let x = 1; x < w; x++) {
        const outIdx = Math.max(0, x - r - 1);
        const inIdx = Math.min(w - 1, x + r);
        sum += input[row + inIdx] - input[row + outIdx];
        output[row + x] = Math.round(sum / win);
      }
    }
  };

  const runV = (input: Uint8ClampedArray, output: Uint8ClampedArray) => {
    const win = r * 2 + 1;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        sum += input[Math.max(0, Math.min(h - 1, k)) * w + x];
      }
      output[x] = Math.round(sum / win);
      for (let y = 1; y < h; y++) {
        const outY = Math.max(0, y - r - 1);
        const inY = Math.min(h - 1, y + r);
        sum += input[inY * w + x] - input[outY * w + x];
        output[y * w + x] = Math.round(sum / win);
      }
    }
  };

  runH(src, temp);
  runV(temp, dst);
  return dst;
}

export function buildRefinedAlpha(
  baseAlpha: Uint8ClampedArray,
  w: number,
  h: number,
  adjustments: CutoutAdjustments,
  brushDelta?: Int16Array | null
): Uint8ClampedArray {
  let alpha: Uint8ClampedArray = new Uint8ClampedArray(baseAlpha);

  if (brushDelta && brushDelta.length === alpha.length) {
    for (let i = 0; i < alpha.length; i++) {
      const d = brushDelta[i];
      if (d !== 0) {
        alpha[i] = Math.max(0, Math.min(255, alpha[i] + d));
      }
    }
  }

  // 1. Edge Shift (erode or dilate)
  if (adjustments.edgeShift < 0) {
    alpha = morphAlpha1Pass(alpha, w, h, Math.abs(adjustments.edgeShift), 'erode');
  } else if (adjustments.edgeShift > 0) {
    alpha = morphAlpha1Pass(alpha, w, h, adjustments.edgeShift, 'dilate');
  }

  // 2. Soft edge smoothing localized to transition band so solid interiors stay crisp
  if (adjustments.edgeSmooth > 0) {
    const smoothed = blurAlphaSeparable(alpha, w, h, Math.max(1, Math.round(adjustments.edgeSmooth * 0.7)));
    for (let i = 0; i < alpha.length; i++) {
      const a = alpha[i];
      if (a > 2 && a < 252) {
        alpha[i] = smoothed[i];
      } else if (Math.abs(smoothed[i] - a) > 14 && (a === 0 || a === 255)) {
        alpha[i] = Math.round(a * 0.45 + smoothed[i] * 0.55);
      }
    }
  }

  // 3. Edge contrast cleanup (reduces faint halo remnants)
  if (adjustments.edgeCleanup > 0) {
    const strength = adjustments.edgeCleanup / 100; // 0..1
    const lowCut = Math.round(strength * 68);
    const highCut = Math.round(255 - strength * 52);
    const span = Math.max(1, highCut - lowCut);
    for (let i = 0; i < alpha.length; i++) {
      const v = alpha[i];
      if (v <= lowCut) alpha[i] = 0;
      else if (v >= highCut) alpha[i] = 255;
      else alpha[i] = Math.round(((v - lowCut) / span) * 255);
    }
  }

  // 4. Feathering
  if (adjustments.feather > 0) {
    const feathered = blurAlphaSeparable(alpha, w, h, adjustments.feather);
    for (let i = 0; i < alpha.length; i++) {
      // Keep completely background pixels clean unless edge bleed naturally softens
      alpha[i] = alpha[i] === 0 && feathered[i] < 10 ? 0 : feathered[i];
    }
  }

  return alpha;
}

const NEIGHBOR_OFFSETS: Array<[number, number]> = [
  [-2, 0], [2, 0], [0, -2], [0, 2],
  [-4, -4], [4, -4], [-4, 4], [4, 4],
  [-7, 0], [7, 0], [0, -7], [0, 7],
  [-11, -11], [11, -11], [-11, 11], [11, 11],
];

export function renderCutoutToCanvas(
  targetCanvas: HTMLCanvasElement,
  source: DecodedSourceImage,
  refinedAlpha: Uint8ClampedArray,
  adjustments: CutoutAdjustments,
  customBgImage?: HTMLImageElement | null,
  options?: { matteOnly?: boolean; skipBackground?: boolean }
): void {
  const { width: w, height: h, rgba } = source;
  if (targetCanvas.width !== w) targetCanvas.width = w;
  if (targetCanvas.height !== h) targetCanvas.height = h;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  if (options?.matteOnly) {
    const out = ctx.createImageData(w, h);
    for (let i = 0, p = 0; i < refinedAlpha.length; i++, p += 4) {
      const v = refinedAlpha[i];
      out.data[p] = v;
      out.data[p + 1] = v;
      out.data[p + 2] = v;
      out.data[p + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
    return;
  }

  // Draw optional solid/image background first
  if (!options?.skipBackground && adjustments.bgType !== 'transparent') {
    if (adjustments.bgType === 'white') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    } else if (adjustments.bgType === 'black') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
    } else if (adjustments.bgType === 'color') {
      ctx.fillStyle = adjustments.bgColor || '#7654F6';
      ctx.fillRect(0, 0, w, h);
    } else if (adjustments.bgType === 'image' && customBgImage && customBgImage.naturalWidth > 0) {
      ctx.save();
      if (adjustments.bgImageBlur > 0) {
        ctx.filter = `blur(${adjustments.bgImageBlur}px)`;
      }
      const iw = customBgImage.naturalWidth;
      const ih = customBgImage.naturalHeight;
      const ratio =
        adjustments.bgImageFit === 'contain'
          ? Math.min(w / iw, h / ih)
          : Math.max(w / iw, h / ih);
      const dw = iw * ratio;
      const dh = ih * ratio;
      const dx = (w - dw) / 2;
      const dy = (h - dh) / 2;
      // Slightly overdraw when blurred to avoid soft edge vignette
      const pad = adjustments.bgImageBlur > 0 ? adjustments.bgImageBlur * 2 : 0;
      ctx.drawImage(customBgImage, dx - pad, dy - pad, dw + pad * 2, dh + pad * 2);
      ctx.restore();
    }
  }

  // Build foreground RGBA buffer (with optional edge color decontamination)
  const fgCanvas = document.createElement('canvas');
  fgCanvas.width = w;
  fgCanvas.height = h;
  const fgCtx = fgCanvas.getContext('2d')!;
  const fgData = fgCtx.createImageData(w, h);
  const out = fgData.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const a = refinedAlpha[idx];
      if (a === 0) {
        out[p + 3] = 0;
        continue;
      }

      let r = rgba[p];
      let g = rgba[p + 1];
      let b = rgba[p + 2];

      // Real foreground edge decontamination to remove halo color spill
      if (adjustments.decontaminate && a > 6 && a < 236) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let hits = 0;
        for (let n = 0; n < NEIGHBOR_OFFSETS.length; n++) {
          const nx = x + NEIGHBOR_OFFSETS[n][0];
          const ny = y + NEIGHBOR_OFFSETS[n][1];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const nIdx = ny * w + nx;
          if (refinedAlpha[nIdx] >= 238) {
            const np = nIdx * 4;
            sumR += rgba[np];
            sumG += rgba[np + 1];
            sumB += rgba[np + 2];
            hits++;
            if (hits >= 4) break;
          }
        }
        if (hits > 0) {
          const avgR = sumR / hits;
          const avgG = sumG / hits;
          const avgB = sumB / hits;
          const blend = 1 - a / 255;
          r = Math.round(r * (1 - blend) + avgR * blend);
          g = Math.round(g * (1 - blend) + avgG * blend);
          b = Math.round(b * (1 - blend) + avgB * blend);
        }
      }

      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = a;
    }
  }

  fgCtx.putImageData(fgData, 0, 0);
  ctx.drawImage(fgCanvas, 0, 0);
  fgCanvas.width = 0;
  fgCanvas.height = 0;
}

export async function exportCanvasAsPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Failed to encode PNG output.'));
      else resolve(blob);
    }, 'image/png');
  });
}
