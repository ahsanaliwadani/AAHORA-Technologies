import JSZip from 'jszip';

export interface ProcessedImageResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  mime: string;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export async function transformImage(
  file: File,
  options: {
    format?: 'image/png' | 'image/jpeg' | 'image/webp';
    quality?: number; // 0.1 - 1
    width?: number;
    height?: number;
    rotateDeg?: number;
    flipH?: boolean;
    flipV?: boolean;
    crop?: { x: number; y: number; width: number; height: number };
    background?: string;
  }
): Promise<ProcessedImageResult> {
  const srcUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(srcUrl);

  const sx = options.crop ? Math.max(0, options.crop.x) : 0;
  const sy = options.crop ? Math.max(0, options.crop.y) : 0;
  const sw = options.crop ? Math.max(1, Math.min(options.crop.width, img.naturalWidth - sx)) : img.naturalWidth;
  const sh = options.crop ? Math.max(1, Math.min(options.crop.height, img.naturalHeight - sy)) : img.naturalHeight;

  const targetW = options.width && options.width > 0 ? Math.round(options.width) : sw;
  const targetH = options.height && options.height > 0 ? Math.round(options.height) : sh;
  const rad = ((options.rotateDeg || 0) * Math.PI) / 180;
  const swapAxes = Math.abs((options.rotateDeg || 0) % 180) === 90;

  const canvas = document.createElement('canvas');
  canvas.width = swapAxes ? targetH : targetW;
  canvas.height = swapAxes ? targetW : targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const mime = options.format || (file.type === 'image/jpeg' ? 'image/jpeg' : file.type === 'image/webp' ? 'image/webp' : 'image/png');
  if (mime === 'image/jpeg') {
    ctx.fillStyle = options.background || '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);
  ctx.scale(options.flipH ? -1 : 1, options.flipV ? -1 : 1);
  ctx.drawImage(img, sx, sy, sw, sh, -targetW / 2, -targetH / 2, targetW, targetH);
  ctx.restore();

  const quality = Math.max(0.1, Math.min(1, options.quality ?? 0.85));
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) reject(new Error('Failed to encode output image.'));
        else resolve(b);
      },
      mime,
      mime === 'image/png' ? undefined : quality
    );
  });

  const dataUrl = canvas.toDataURL(mime, mime === 'image/png' ? undefined : quality);
  return {
    blob,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    sizeBytes: blob.size,
    mime,
  };
}

export async function generateFaviconZip(file: File): Promise<Blob> {
  const sizes = [16, 32, 48, 180, 192, 512];
  const srcUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(srcUrl);
  const zip = new JSZip();

  for (const size of sizes) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('Favicon encode failed'))), 'image/png')
    );
    const name =
      size === 180
        ? 'apple-touch-icon.png'
        : size === 192 || size === 512
          ? `android-chrome-${size}x${size}.png`
          : `favicon-${size}x${size}.png`;
    zip.file(name, blob);
  }

  zip.file(
    'site.webmanifest',
    JSON.stringify(
      {
        name: 'Website',
        short_name: 'Site',
        icons: [
          { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
        display: 'standalone',
      },
      null,
      2
    )
  );

  return zip.generateAsync({ type: 'blob' });
}
