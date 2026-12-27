import * as pdfjsLib from 'pdfjs-dist';
// Bundle worker locally through Vite ?url so PDF.js works offline without any external CDN
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let configured = false;

export function getPdfJs() {
  if (!configured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    configured = true;
  }
  return pdfjsLib;
}
