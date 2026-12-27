import { useState } from 'react';
import JSZip from 'jszip';
import { ArrowDown, ArrowUp, Download, Trash2, Upload } from 'lucide-react';
import { computeHashes, downloadBlob, downloadText, formatBytes, hexToRgb, rgbToHsl } from '../../lib/devUtils';
import { readFileAsDataUrl, transformImage, type ProcessedImageResult } from '../../lib/imageUtils';
import {
  addPageNumbersPdf,
  compressRebuildPdf,
  cropPdfMargins,
  deletePdfPages,
  extractPdfPages,
  flattenPdfForms,
  imagesToPdf,
  mergePdfs,
  parsePageRange,
  readPdfMetadata,
  renderPdfToImages,
  reorderPdfPages,
  rotatePdf,
  splitPdfToZip,
  textToPdf,
  updatePdfMetadata,
  watermarkPdf,
} from '../../lib/pdfOperations';
import { CopyButton } from './DevToolViews';

export function FileForgeToolView({ toolId }: { toolId: string }) {
  if (
    [
      'merge-pdf',
      'split-pdf',
      'extract-pdf-pages',
      'delete-pdf-pages',
      'rotate-pdf',
      'reorder-pdf',
      'compress-pdf',
      'pdf-to-jpg',
      'pdf-to-png',
      'jpg-to-pdf',
      'watermark-pdf',
      'pdf-page-numbers',
      'pdf-metadata',
      'pdf-crop',
      'pdf-flatten',
    ].includes(toolId)
  ) {
    return <PdfUtilityView toolId={toolId} />;
  }

  if (
    [
      'image-converter',
      'image-compressor',
      'image-resizer',
      'image-cropper',
      'image-rotator',
      'svg-to-png',
      'image-metadata',
      'image-color-picker',
    ].includes(toolId)
  ) {
    return <ImageUtilityView toolId={toolId} />;
  }

  if (toolId === 'txt-to-pdf') return <TxtToPdfView />;
  if (toolId === 'text-file-merger') return <TextFileMergerView />;
  if (toolId === 'file-size-converter') return <FileSizeConverterView />;
  return <FileMetadataView />;
}

function PdfUtilityView({ toolId }: { toolId: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [rangeSpec, setRangeSpec] = useState('1');
  const [rotateAngle, setRotateAngle] = useState(90);
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmSize, setWmSize] = useState(48);
  const [wmColor, setWmColor] = useState('#7654F6');
  const [numPrefix, setNumPrefix] = useState('Page ');
  const [numPos, setNumPos] = useState<'bottom-center' | 'bottom-right' | 'top-right'>('bottom-center');
  const [cropMargin, setCropMargin] = useState(24);
  const [meta, setMeta] = useState({ title: '', author: '', subject: '', keywords: '', pageCount: 0 });
  const [imgFit, setImgFit] = useState<'a4' | 'letter' | 'image'>('a4');
  const [imgMargin, setImgMargin] = useState(24);
  const [dpiScale, setDpiScale] = useState(1.6);
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [renderedImages, setRenderedImages] = useState<Array<{ pageNumber: number; dataUrl: string; blob: Blob }>>([]);

  const handleFiles = async (incoming: FileList | null) => {
    if (!incoming?.length) return;
    setError('');
    setStatusMsg('');
    setRenderedImages([]);
    const list = Array.from(incoming);
    setFiles((prev) => (toolId === 'merge-pdf' || toolId === 'jpg-to-pdf' ? [...prev, ...list] : [list[0]]));

    const first = list[0];
    if (first && (toolId === 'pdf-metadata' || toolId === 'reorder-pdf')) {
      try {
        const info = await readPdfMetadata(await first.arrayBuffer());
        setMeta(info);
        setPageOrder(Array.from({ length: info.pageCount }, (_, i) => i));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to read PDF.');
      }
    }
  };

  const runAction = async () => {
    if (!files.length) {
      setError('Please select at least one file first.');
      return;
    }
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      if (toolId === 'merge-pdf') {
        if (files.length < 2) throw new Error('Select at least 2 PDF files to merge.');
        const buffers = await Promise.all(files.map((f) => f.arrayBuffer()));
        const out = await mergePdfs(buffers);
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), 'aahora-merged.pdf');
        setStatusMsg(`Merged ${files.length} PDFs (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'split-pdf') {
        const zipBlob = await splitPdfToZip(await files[0].arrayBuffer(), files[0].name.replace(/\.pdf$/i, ''));
        downloadBlob(zipBlob, `${files[0].name.replace(/\.pdf$/i, '')}-pages.zip`);
        setStatusMsg(`Exported split pages archive (${formatBytes(zipBlob.size)}).`);
      } else if (toolId === 'extract-pdf-pages') {
        const buf = await files[0].arrayBuffer();
        const info = await readPdfMetadata(buf);
        const idxs = parsePageRange(rangeSpec, info.pageCount);
        const out = await extractPdfPages(buf, idxs);
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `extracted-${files[0].name}`);
        setStatusMsg(`Extracted ${idxs.length} page(s) (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'delete-pdf-pages') {
        const buf = await files[0].arrayBuffer();
        const info = await readPdfMetadata(buf);
        const idxs = parsePageRange(rangeSpec, info.pageCount);
        const out = await deletePdfPages(buf, idxs);
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `trimmed-${files[0].name}`);
        setStatusMsg(`Removed ${idxs.length} page(s) (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'rotate-pdf') {
        const out = await rotatePdf(await files[0].arrayBuffer(), rotateAngle);
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `rotated-${files[0].name}`);
        setStatusMsg(`Rotated all pages by ${rotateAngle}° (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'reorder-pdf') {
        const out = await reorderPdfPages(await files[0].arrayBuffer(), pageOrder);
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `reordered-${files[0].name}`);
        setStatusMsg(`Saved reordered PDF (${pageOrder.length} pages).`);
      } else if (toolId === 'compress-pdf') {
        const origSize = files[0].size;
        const out = await compressRebuildPdf(await files[0].arrayBuffer());
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `rebuilt-${files[0].name}`);
        const diff = origSize - out.byteLength;
        setStatusMsg(
          `Rebuilt PDF: ${formatBytes(origSize)} → ${formatBytes(out.byteLength)} (${diff >= 0 ? `saved ${formatBytes(diff)}` : 'already compact'}).`
        );
      } else if (toolId === 'watermark-pdf') {
        const out = await watermarkPdf(await files[0].arrayBuffer(), {
          text: wmText,
          opacity: wmOpacity,
          fontSize: wmSize,
          color: wmColor,
          angle: 35,
        });
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `watermarked-${files[0].name}`);
        setStatusMsg(`Applied watermark "${wmText}" (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'pdf-page-numbers') {
        const out = await addPageNumbersPdf(await files[0].arrayBuffer(), {
          prefix: numPrefix,
          fontSize: 10,
          position: numPos,
        });
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `numbered-${files[0].name}`);
        setStatusMsg(`Added page numbers (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'pdf-metadata') {
        const out = await updatePdfMetadata(await files[0].arrayBuffer(), meta);
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `metadata-${files[0].name}`);
        setStatusMsg(`Updated PDF metadata (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'pdf-crop') {
        const out = await cropPdfMargins(await files[0].arrayBuffer(), {
          top: cropMargin,
          right: cropMargin,
          bottom: cropMargin,
          left: cropMargin,
        });
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `cropped-${files[0].name}`);
        setStatusMsg(`Cropped ${cropMargin}pt margin from all sides.`);
      } else if (toolId === 'pdf-flatten') {
        const out = await flattenPdfForms(await files[0].arrayBuffer());
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `flattened-${files[0].name}`);
        setStatusMsg(`Flattened interactive AcroForm fields (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'jpg-to-pdf') {
        const out = await imagesToPdf(files, { margin: imgMargin, fitMode: imgFit });
        downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), 'aahora-images.pdf');
        setStatusMsg(`Combined ${files.length} image(s) into PDF (${formatBytes(out.byteLength)}).`);
      } else if (toolId === 'pdf-to-jpg' || toolId === 'pdf-to-png') {
        const fmt = toolId === 'pdf-to-jpg' ? 'image/jpeg' : 'image/png';
        const imgs = await renderPdfToImages(await files[0].arrayBuffer(), fmt, dpiScale);
        setRenderedImages(imgs);
        setStatusMsg(`Rendered ${imgs.length} page(s) to ${toolId === 'pdf-to-jpg' ? 'JPG' : 'PNG'}. Download individually or as ZIP.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadImagesZip = async () => {
    const zip = new JSZip();
    const ext = toolId === 'pdf-to-jpg' ? 'jpg' : 'png';
    renderedImages.forEach((img) => {
      zip.file(`page-${String(img.pageNumber).padStart(3, '0')}.${ext}`, img.blob);
    });
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `${files[0]?.name.replace(/\.pdf$/i, '') || 'pdf'}-${ext}.zip`);
  };

  const moveFile = (idx: number, dir: -1 | 1) => {
    const next = [...files];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setFiles(next);
  };

  const moveOrder = (idx: number, dir: -1 | 1) => {
    const next = [...pageOrder];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setPageOrder(next);
  };

  return (
    <div className="space-y-5">
      <label className="flex flex-col items-center justify-center p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-[#7654F6] transition-colors cursor-pointer text-center">
        <Upload className="w-6 h-6 text-[#7654F6] dark:text-[#A78BFA] mb-2" />
        <div className="text-sm font-medium text-slate-900 dark:text-white">
          {toolId === 'jpg-to-pdf'
            ? 'Select JPG, PNG, or WebP images'
            : toolId === 'merge-pdf'
              ? 'Select multiple PDF files to merge'
              : 'Select a PDF file'}
        </div>
        <div className="text-xs text-slate-500 mt-1">Processed locally in your browser. Files never leave your device.</div>
        <input
          type="file"
          accept={toolId === 'jpg-to-pdf' ? 'image/*' : 'application/pdf,.pdf'}
          multiple={toolId === 'merge-pdf' || toolId === 'jpg-to-pdf'}
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />
      </label>

      {files.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800">
          {files.map((f, idx) => (
            <div key={`${f.name}-${idx}`} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0 truncate">
                <span className="font-medium text-slate-900 dark:text-white">{f.name}</span>
                <span className="ml-2 text-xs text-slate-500 tabular-nums">{formatBytes(f.size)}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {(toolId === 'merge-pdf' || toolId === 'jpg-to-pdf') && (
                  <>
                    <button onClick={() => moveFile(idx, -1)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button onClick={() => moveFile(idx, 1)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                  </>
                )}
                <button onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))} className="p-1 rounded text-red-500 hover:bg-red-500/10 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tool-specific controls */}
      {(toolId === 'extract-pdf-pages' || toolId === 'delete-pdf-pages') && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-500">Pages (e.g. 1,3-5)</label>
          <input value={rangeSpec} onChange={(e) => setRangeSpec(e.target.value)} className="w-48 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        </div>
      )}

      {toolId === 'rotate-pdf' && (
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-slate-500">Rotation angle</label>
          <select value={rotateAngle} onChange={(e) => setRotateAngle(Number(e.target.value))} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm">
            <option value={90}>90° Clockwise</option>
            <option value={180}>180° Flip</option>
            <option value={270}>270° Counter-clockwise</option>
          </select>
        </div>
      )}

      {toolId === 'reorder-pdf' && pageOrder.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {pageOrder.map((origIdx, idx) => (
            <div key={`${origIdx}-${idx}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-mono">
              <span>Page {origIdx + 1}</span>
              <button onClick={() => moveOrder(idx, -1)} className="hover:text-[#7654F6] cursor-pointer">←</button>
              <button onClick={() => moveOrder(idx, 1)} className="hover:text-[#7654F6] cursor-pointer">→</button>
            </div>
          ))}
        </div>
      )}

      {toolId === 'watermark-pdf' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input value={wmText} onChange={(e) => setWmText(e.target.value)} placeholder="Watermark text" className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          <input type="number" min={12} max={120} value={wmSize} onChange={(e) => setWmSize(Number(e.target.value))} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          <input type="range" min={0.05} max={0.9} step={0.05} value={wmOpacity} onChange={(e) => setWmOpacity(Number(e.target.value))} className="accent-[#7654F6]" />
          <input type="color" value={wmColor} onChange={(e) => setWmColor(e.target.value)} className="h-9 w-full rounded cursor-pointer" />
        </div>
      )}

      {toolId === 'pdf-page-numbers' && (
        <div className="flex flex-wrap gap-3">
          <input value={numPrefix} onChange={(e) => setNumPrefix(e.target.value)} placeholder="Prefix" className="w-40 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          <select value={numPos} onChange={(e) => setNumPos(e.target.value as typeof numPos)} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm">
            <option value="bottom-center">Bottom Center</option>
            <option value="bottom-right">Bottom Right</option>
            <option value="top-right">Top Right</option>
          </select>
        </div>
      )}

      {toolId === 'pdf-metadata' && files.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} placeholder="Document Title" className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          <input value={meta.author} onChange={(e) => setMeta({ ...meta, author: e.target.value })} placeholder="Author" className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          <input value={meta.subject} onChange={(e) => setMeta({ ...meta, subject: e.target.value })} placeholder="Subject" className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          <input value={meta.keywords} onChange={(e) => setMeta({ ...meta, keywords: e.target.value })} placeholder="Keywords (comma separated)" className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        </div>
      )}

      {toolId === 'pdf-crop' && (
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-slate-500">Uniform Margin (pt)</label>
          <input type="number" min={0} max={200} value={cropMargin} onChange={(e) => setCropMargin(Number(e.target.value))} className="w-24 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm tabular-nums" />
        </div>
      )}

      {toolId === 'jpg-to-pdf' && (
        <div className="flex flex-wrap gap-3">
          <select value={imgFit} onChange={(e) => setImgFit(e.target.value as typeof imgFit)} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm">
            <option value="a4">A4 Page Size</option>
            <option value="letter">US Letter</option>
            <option value="image">Fit to Image</option>
          </select>
          <input type="number" min={0} max={100} value={imgMargin} onChange={(e) => setImgMargin(Number(e.target.value))} className="w-28 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" placeholder="Margin pt" />
        </div>
      )}

      {(toolId === 'pdf-to-jpg' || toolId === 'pdf-to-png') && (
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-slate-500">Render Scale</label>
          <select value={dpiScale} onChange={(e) => setDpiScale(Number(e.target.value))} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm">
            <option value={1}>1x (Fast / 72 DPI)</option>
            <option value={1.6}>1.6x (Balanced)</option>
            <option value={2.2}>2.2x (High Resolution)</option>
          </select>
        </div>
      )}

      {error && <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-500 text-xs">{error}</div>}
      {statusMsg && <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">{statusMsg}</div>}

      <div className="flex flex-wrap gap-3">
        <button
          onClick={runAction}
          disabled={busy || !files.length}
          className="px-5 py-2.5 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Processing...' : 'Process & Download'}
        </button>
        {renderedImages.length > 0 && (
          <button
            onClick={downloadImagesZip}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download All as ZIP
          </button>
        )}
      </div>

      {renderedImages.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {renderedImages.map((img) => (
            <div key={img.pageNumber} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <img src={img.dataUrl} alt={`Page ${img.pageNumber}`} className="w-full h-44 object-contain bg-slate-100 dark:bg-[#0B0E18]" />
              <div className="px-3 py-2 flex items-center justify-between text-xs">
                <span className="tabular-nums">Page {img.pageNumber}</span>
                <button
                  onClick={() => downloadBlob(img.blob, `page-${img.pageNumber}.${toolId === 'pdf-to-jpg' ? 'jpg' : 'png'}`)}
                  className="text-[#7654F6] dark:text-[#A78BFA] font-medium cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ImageUtilityView({ toolId }: { toolId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewSrc, setPreviewSrc] = useState('');
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [format, setFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>(
    toolId === 'image-compressor' ? 'image/jpeg' : toolId === 'svg-to-png' ? 'image/png' : 'image/webp'
  );
  const [quality, setQuality] = useState(0.8);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [lockRatio, setLockRatio] = useState(true);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [cropPreset, setCropPreset] = useState<'full' | '1:1' | '16:9' | '4:3'>('full');
  const [result, setResult] = useState<ProcessedImageResult | null>(null);
  const [pickedColor, setPickedColor] = useState('#7654F6');
  const [error, setError] = useState('');

  const handleFile = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    setResult(null);
    setFile(f);
    const dataUrl = await readFileAsDataUrl(f);
    setPreviewSrc(dataUrl);
    const img = new Image();
    img.onload = () => {
      setNatural({ w: img.naturalWidth, h: img.naturalHeight });
      setWidth(img.naturalWidth);
      setHeight(img.naturalHeight);
    };
    img.src = dataUrl;
  };

  const process = async () => {
    if (!file) return;
    setError('');
    try {
      let crop: { x: number; y: number; width: number; height: number } | undefined;
      if (toolId === 'image-cropper' && cropPreset !== 'full' && natural.w && natural.h) {
        const targetRatio = cropPreset === '1:1' ? 1 : cropPreset === '16:9' ? 16 / 9 : 4 / 3;
        const curRatio = natural.w / natural.h;
        if (curRatio > targetRatio) {
          const cw = natural.h * targetRatio;
          crop = { x: (natural.w - cw) / 2, y: 0, width: cw, height: natural.h };
        } else {
          const ch = natural.w / targetRatio;
          crop = { x: 0, y: (natural.h - ch) / 2, width: natural.w, height: ch };
        }
      }
      const res = await transformImage(file, {
        format: toolId === 'svg-to-png' ? 'image/png' : format,
        quality,
        width: toolId === 'image-resizer' ? width : undefined,
        height: toolId === 'image-resizer' ? height : undefined,
        rotateDeg: toolId === 'image-rotator' ? rotateDeg : 0,
        flipH: toolId === 'image-rotator' ? flipH : false,
        flipV: toolId === 'image-rotator' ? flipV : false,
        crop,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image processing failed.');
    }
  };

  const handleCanvasPick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (toolId !== 'image-color-picker' || !previewSrc) return;
    const imgEl = e.currentTarget;
    const rect = imgEl.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * imgEl.naturalWidth);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * imgEl.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = imgEl.naturalWidth;
    canvas.height = imgEl.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(imgEl, 0, 0);
    const px = ctx.getImageData(x, y, 1, 1).data;
    const hex = '#' + [px[0], px[1], px[2]].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase();
    setPickedColor(hex);
  };

  const rgb = hexToRgb(pickedColor);
  const hsl = rgb ? rgbToHsl(rgb.r, rgb.g, rgb.b) : null;

  return (
    <div className="space-y-5">
      <label className="flex flex-col items-center justify-center p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-[#7654F6] cursor-pointer text-center">
        <Upload className="w-6 h-6 text-[#7654F6] dark:text-[#A78BFA] mb-2" />
        <div className="text-sm font-medium text-slate-900 dark:text-white">
          {toolId === 'svg-to-png' ? 'Upload an SVG file' : 'Upload a PNG, JPG, WebP, or GIF image'}
        </div>
        <input type="file" accept={toolId === 'svg-to-png' ? '.svg,image/svg+xml' : 'image/*'} onChange={(e) => handleFile(e.target.files?.[0])} className="hidden" />
      </label>

      {file && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <img
              src={result?.dataUrl || previewSrc}
              alt="Preview"
              onClick={handleCanvasPick}
              className={`w-full max-h-[420px] object-contain rounded-lg bg-slate-100 dark:bg-[#0B0E18] ${toolId === 'image-color-picker' ? 'cursor-crosshair' : ''}`}
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
              <span>{file.name} · {natural.w}×{natural.h} px · {formatBytes(file.size)}</span>
              {result && (
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                  Output: {result.width}×{result.height} · {formatBytes(result.sizeBytes)}
                </span>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
            {toolId === 'image-color-picker' && rgb && hsl ? (
              <div className="space-y-3">
                <div className="text-sm font-medium">Click any pixel on the image to sample</div>
                <div className="h-20 rounded-xl border border-slate-200 dark:border-slate-700" style={{ backgroundColor: pickedColor }} />
                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between items-center"><span>{pickedColor}</span><CopyButton text={pickedColor} /></div>
                  <div className="flex justify-between items-center"><span>rgb({rgb.r}, {rgb.g}, {rgb.b})</span><CopyButton text={`rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`} /></div>
                  <div className="flex justify-between items-center"><span>hsl({hsl.h}, {hsl.s}%, {hsl.l}%)</span><CopyButton text={`hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`} /></div>
                </div>
              </div>
            ) : toolId === 'image-metadata' ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800"><span className="text-slate-500">MIME Type</span><span className="font-mono">{file.type || 'unknown'}</span></div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800"><span className="text-slate-500">Dimensions</span><span className="font-mono tabular-nums">{natural.w} × {natural.h} px</span></div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800"><span className="text-slate-500">Aspect Ratio</span><span className="font-mono tabular-nums">{natural.h ? (natural.w / natural.h).toFixed(2) : '-'}</span></div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800"><span className="text-slate-500">File Size</span><span className="font-mono tabular-nums">{formatBytes(file.size)}</span></div>
                <div className="flex justify-between py-1.5"><span className="text-slate-500">Last Modified</span><span className="text-xs">{new Date(file.lastModified).toLocaleString()}</span></div>
              </div>
            ) : (
              <>
                {toolId !== 'svg-to-png' && (
                  <div>
                    <label className="text-xs text-slate-500 block mb-1">Output Format</label>
                    <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm">
                      <option value="image/webp">WebP (Smallest)</option>
                      <option value="image/jpeg">JPEG</option>
                      <option value="image/png">PNG (Lossless)</option>
                    </select>
                  </div>
                )}

                {format !== 'image/png' && (
                  <div>
                    <div className="flex justify-between text-xs text-slate-500 mb-1">
                      <span>Quality</span>
                      <span className="tabular-nums">{Math.round(quality * 100)}%</span>
                    </div>
                    <input type="range" min={0.1} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="w-full accent-[#7654F6]" />
                  </div>
                )}

                {toolId === 'image-resizer' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input type="number" value={width} onChange={(e) => {
                        const w = Number(e.target.value);
                        setWidth(w);
                        if (lockRatio && natural.w) setHeight(Math.round((w / natural.w) * natural.h));
                      }} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" placeholder="Width" />
                      <input type="number" value={height} onChange={(e) => {
                        const h = Number(e.target.value);
                        setHeight(h);
                        if (lockRatio && natural.h) setWidth(Math.round((h / natural.h) * natural.w));
                      }} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" placeholder="Height" />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-500">
                      <input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} />
                      Lock aspect ratio
                    </label>
                  </div>
                )}

                {toolId === 'image-cropper' && (
                  <div className="flex flex-wrap gap-2">
                    {(['full', '1:1', '16:9', '4:3'] as const).map((p) => (
                      <button key={p} onClick={() => setCropPreset(p)} className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${cropPreset === p ? 'bg-[#7654F6] text-white border-[#7654F6]' : 'border-slate-200 dark:border-slate-800'}`}>
                        {p === 'full' ? 'Original' : p}
                      </button>
                    ))}
                  </div>
                )}

                {toolId === 'image-rotator' && (
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setRotateDeg((d) => (d + 90) % 360)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs cursor-pointer">Rotate +90° ({rotateDeg}°)</button>
                    <button onClick={() => setFlipH((v) => !v)} className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${flipH ? 'bg-[#7654F6] text-white border-[#7654F6]' : 'border-slate-200 dark:border-slate-800'}`}>Flip H</button>
                    <button onClick={() => setFlipV((v) => !v)} className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${flipV ? 'bg-[#7654F6] text-white border-[#7654F6]' : 'border-slate-200 dark:border-slate-800'}`}>Flip V</button>
                  </div>
                )}

                {error && <div className="text-xs text-red-500">{error}</div>}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button onClick={process} className="px-4 py-2 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-medium cursor-pointer">Apply Transform</button>
                  {result && (
                    <button
                      onClick={() => {
                        const ext = result.mime === 'image/jpeg' ? 'jpg' : result.mime === 'image/webp' ? 'webp' : 'png';
                        downloadBlob(result.blob, `${file.name.replace(/\.[^.]+$/, '')}-aahora.${ext}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      Download
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TxtToPdfView() {
  const [title, setTitle] = useState('Project Summary');
  const [text, setText] = useState('Write or paste plain text here.\n\nAAHORA formats paragraphs automatically into paginated A4 PDF pages right inside your browser.');
  const [fontSize, setFontSize] = useState(11);

  const exportPdf = async () => {
    const out = await textToPdf(text, { title, fontSize });
    downloadBlob(new Blob([out as BlobPart], { type: 'application/pdf' }), `${title.toLowerCase().replace(/\s+/g, '-') || 'document'}.pdf`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="PDF Title" className="flex-1 min-w-[200px] h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        <input type="number" min={8} max={24} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-24 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        <button onClick={exportPdf} className="px-5 h-10 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-sm font-medium cursor-pointer">Export PDF</button>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} className="w-full h-80 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm leading-relaxed" />
    </div>
  );
}

function TextFileMergerView() {
  const [files, setFiles] = useState<File[]>([]);
  const [separator, setSeparator] = useState('\n\n---\n\n');
  const [merged, setMerged] = useState('');

  const handleMerge = async () => {
    const parts = await Promise.all(files.map(async (f) => `# ${f.name}\n${await f.text()}`));
    setMerged(parts.join(separator));
  };

  return (
    <div className="space-y-4">
      <label className="flex flex-col items-center p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] cursor-pointer">
        <Upload className="w-5 h-5 text-[#7654F6] mb-1" />
        <span className="text-sm">Select multiple .txt, .md, .csv, or .log files</span>
        <input type="file" multiple accept=".txt,.md,.csv,.log,.json" onChange={(e) => setFiles(Array.from(e.target.files || []))} className="hidden" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <input value={separator} onChange={(e) => setSeparator(e.target.value)} className="w-56 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />
        <button onClick={handleMerge} disabled={!files.length} className="px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium disabled:opacity-50 cursor-pointer">Merge {files.length} Files</button>
        {merged && <button onClick={() => downloadText(merged, 'merged.txt')} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer">Download</button>}
      </div>
      {merged && <textarea readOnly value={merged} className="w-full h-72 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-xs" />}
    </div>
  );
}

function FileSizeConverterView() {
  const [val, setVal] = useState(100);
  const [unit, setUnit] = useState('MB');
  const multipliers: Record<string, number> = {
    B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12,
    KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4,
  };
  const bytes = val * (multipliers[unit] || 1);

  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <input type="number" value={val} onChange={(e) => setVal(Number(e.target.value))} className="w-40 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm tabular-nums" />
        <select value={unit} onChange={(e) => setUnit(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm">
          {Object.keys(multipliers).map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {Object.entries(multipliers).map(([k, mult]) => (
          <div key={k} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <div className="text-xs text-slate-500">{k}</div>
            <div className="font-mono text-base font-semibold tabular-nums mt-0.5">{(bytes / mult).toLocaleString(undefined, { maximumFractionDigits: 4 })}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FileMetadataView() {
  const [info, setInfo] = useState<{ name: string; type: string; size: number; modified: string; sha256: string } | null>(null);

  const inspect = async (f: File | undefined) => {
    if (!f) return;
    const hashes = await computeHashes(await f.arrayBuffer());
    setInfo({
      name: f.name,
      type: f.type || 'application/octet-stream',
      size: f.size,
      modified: new Date(f.lastModified).toISOString(),
      sha256: hashes['SHA-256'],
    });
  };

  return (
    <div className="space-y-4">
      <label className="flex flex-col items-center p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] cursor-pointer">
        <Upload className="w-6 h-6 text-[#7654F6] mb-2" />
        <span className="text-sm font-medium">Select any file to inspect locally</span>
        <input type="file" onChange={(e) => inspect(e.target.files?.[0])} className="hidden" />
      </label>
      {info && (
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2.5 text-sm">
          <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2"><span className="text-slate-500">Filename</span><span className="font-mono break-all">{info.name}</span></div>
          <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2"><span className="text-slate-500">MIME Type</span><span className="font-mono">{info.type}</span></div>
          <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2"><span className="text-slate-500">Size</span><span className="font-mono tabular-nums">{formatBytes(info.size)} ({info.size.toLocaleString()} bytes)</span></div>
          <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2"><span className="text-slate-500">Last Modified</span><span className="font-mono text-xs">{info.modified}</span></div>
          <div className="space-y-1">
            <span className="text-slate-500 text-xs">SHA-256 Checksum</span>
            <div className="flex items-center justify-between gap-2 font-mono text-xs break-all bg-slate-50 dark:bg-[#0B0E18] p-2.5 rounded-lg">{info.sha256} <CopyButton text={info.sha256} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
