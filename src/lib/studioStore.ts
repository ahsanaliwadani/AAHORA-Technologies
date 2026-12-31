import { openDB } from 'idb';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { create } from 'zustand';
import type {
  SavedSignature,
  StudioDocMetadata,
  StudioDocument,
  StudioObject,
  StudioPage,
  StudioTextEdit,
  StudioToolMode,
} from '../types/toolnova';
import { base64ToBytes, bytesToBase64, hexToPdfRgb, stampWatermarkOnPdfDoc } from './pdfOperations';

const DB_NAME = 'toolnova-pdf-studio';
const STORE_DOCS = 'documents';
const STORE_SIGS = 'signatures';

async function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_DOCS)) db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_SIGS)) db.createObjectStore(STORE_SIGS, { keyPath: 'id' });
    },
  });
}

function uid(prefix = 'obj'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface Snapshot {
  pages: StudioPage[];
  objects: StudioObject[];
  textEdits: StudioTextEdit[];
  metadata: StudioDocMetadata;
  pageNumbers: StudioDocument['pageNumbers'];
  watermark: StudioDocument['watermark'];
  flattenFormsOnExport: boolean;
}

function snapshotOf(doc: StudioDocument): Snapshot {
  return {
    pages: structuredClone(doc.pages),
    objects: structuredClone(doc.objects),
    textEdits: structuredClone(doc.textEdits || []),
    metadata: structuredClone(doc.metadata),
    pageNumbers: structuredClone(doc.pageNumbers),
    watermark: structuredClone(doc.watermark),
    flattenFormsOnExport: doc.flattenFormsOnExport,
  };
}

interface StudioState {
  documents: StudioDocument[];
  activeDocId: string | null;
  activePageId: string | null;
  selectedObjectId: string | null;
  selectedTextEditId: string | null;
  toolMode: StudioToolMode;
  zoom: number; // 0.25 - 4
  searchQuery: string;
  activeColor: string;
  activeFillColor: string;
  activeStrokeWidth: number;
  activeStampLabel: string;
  savedSignatures: SavedSignature[];
  pendingSignatureDataUrl: string | null;
  pendingImageDataUrl: string | null;
  autosaveStatus: 'idle' | 'saving' | 'saved';
  undoStack: Record<string, Snapshot[]>;
  redoStack: Record<string, Snapshot[]>;

  loadFromStorage: () => Promise<void>;
  persistActiveDoc: () => Promise<void>;
  openPdfBytes: (name: string, bytes: Uint8Array) => Promise<void>;
  createBlankDocument: (preset?: 'A4' | 'Letter') => void;
  renameActiveDoc: (name: string) => void;
  mergePdfIntoActive: (bytes: Uint8Array) => Promise<void>;
  setActiveDoc: (docId: string) => void;
  closeDoc: (docId: string) => Promise<void>;
  setActivePage: (pageId: string) => void;
  setSelectedObject: (objId: string | null) => void;
  setSelectedTextEdit: (editId: string | null) => void;
  setToolMode: (mode: StudioToolMode) => void;
  setZoom: (zoom: number) => void;
  setSearchQuery: (q: string) => void;
  setActiveColor: (c: string) => void;
  setActiveFillColor: (c: string) => void;
  setActiveStrokeWidth: (w: number) => void;
  setActiveStampLabel: (label: string) => void;
  setPendingSignature: (dataUrl: string | null) => void;
  setPendingImage: (dataUrl: string | null) => void;

  addObject: (obj: Omit<StudioObject, 'id'>) => string;
  updateObject: (id: string, patch: Partial<StudioObject>, skipUndo?: boolean) => void;
  deleteObject: (id: string) => void;
  duplicateObject: (id: string) => void;
  moveObjectOrder: (id: string, direction: 'front' | 'back') => void;
  clearPageEdits: (pageId: string) => void;

  upsertTextEdit: (edit: Omit<StudioTextEdit, 'id'> & { id?: string }) => string;
  updateTextEdit: (id: string, patch: Partial<StudioTextEdit>, skipUndo?: boolean) => void;
  deleteTextEdit: (id: string) => void;

  reorderPages: (fromIdx: number, toIdx: number) => void;
  rotatePage: (pageId: string, delta: number) => void;
  duplicatePage: (pageId: string) => void;
  deletePage: (pageId: string) => void;
  insertBlankPage: (afterPageId?: string) => void;

  updateDocOptions: (patch: Partial<Pick<StudioDocument, 'metadata' | 'pageNumbers' | 'watermark' | 'flattenFormsOnExport'>>) => void;

  undo: () => void;
  redo: () => void;
  recordUndo: () => void;

  saveSignature: (label: string, dataUrl: string) => Promise<void>;
  deleteSignature: (id: string) => Promise<void>;

  exportActivePdf: (onlyPageIds?: string[]) => Promise<{ name: string; bytes: Uint8Array }>;
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

export const useStudioStore = create<StudioState>((set, get) => {
  const pushUndo = (doc: StudioDocument) => {
    const stack = get().undoStack[doc.id] || [];
    const next = [...stack.slice(-29), snapshotOf(doc)];
    set((s) => ({
      undoStack: { ...s.undoStack, [doc.id]: next },
      redoStack: { ...s.redoStack, [doc.id]: [] },
    }));
  };

  const scheduleAutosave = () => {
    set({ autosaveStatus: 'saving' });
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      get().persistActiveDoc();
    }, 650);
  };

  const mutateActive = (updater: (doc: StudioDocument) => StudioDocument, skipUndo = false) => {
    const state = get();
    const doc = state.documents.find((d) => d.id === state.activeDocId);
    if (!doc) return;
    if (!skipUndo) pushUndo(doc);
    const updated = updater({ ...doc, updatedAt: new Date().toISOString() });
    set({
      documents: state.documents.map((d) => (d.id === doc.id ? updated : d)),
    });
    scheduleAutosave();
  };

  return {
    documents: [],
    activeDocId: null,
    activePageId: null,
    selectedObjectId: null,
    selectedTextEditId: null,
    toolMode: 'select',
    zoom: 1,
    searchQuery: '',
    activeColor: '#7654F6',
    activeFillColor: 'transparent',
    activeStrokeWidth: 2,
    activeStampLabel: 'APPROVED',
    savedSignatures: [],
    pendingSignatureDataUrl: null,
    pendingImageDataUrl: null,
    autosaveStatus: 'idle',
    undoStack: {},
    redoStack: {},

    loadFromStorage: async () => {
      try {
        const db = await getDb();
        const docs = (await db.getAll(STORE_DOCS)) as StudioDocument[];
        const sigs = (await db.getAll(STORE_SIGS)) as SavedSignature[];
        if (docs.length) {
          docs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          set({
            documents: docs,
            activeDocId: docs[0].id,
            activePageId: docs[0].pages[0]?.id || null,
            savedSignatures: sigs,
            autosaveStatus: 'saved',
          });
        } else {
          set({ savedSignatures: sigs });
        }
      } catch (err) {
        console.warn('IndexedDB unavailable for PDF Studio autosave:', err);
      }
    },

    persistActiveDoc: async () => {
      const state = get();
      const doc = state.documents.find((d) => d.id === state.activeDocId);
      if (!doc) {
        set({ autosaveStatus: 'idle' });
        return;
      }
      try {
        const db = await getDb();
        await db.put(STORE_DOCS, doc);
        set({ autosaveStatus: 'saved' });
      } catch {
        set({ autosaveStatus: 'idle' });
      }
    },

    openPdfBytes: async (name: string, bytes: Uint8Array) => {
      const pdfDoc = await PDFDocument.load(bytes);
      const sourceDocId = uid('src');
      const pages: StudioPage[] = pdfDoc.getPages().map((p, idx) => {
        const { width, height } = p.getSize();
        return {
          id: uid('pg'),
          sourceDocId,
          sourcePageIndex: idx,
          width,
          height,
          rotation: p.getRotation().angle % 360,
        };
      });

      const doc: StudioDocument = {
        id: uid('doc'),
        name: name.replace(/\.pdf$/i, '') + '.pdf',
        sources: { [sourceDocId]: bytesToBase64(bytes) },
        pages,
        objects: [],
        textEdits: [],
        metadata: {
          title: pdfDoc.getTitle() || name.replace(/\.pdf$/i, ''),
          author: pdfDoc.getAuthor() || '',
          subject: pdfDoc.getSubject() || '',
          keywords: pdfDoc.getKeywords() || '',
        },
        pageNumbers: { enabled: false, position: 'bottom-center', prefix: 'Page ', fontSize: 10 },
        watermark: { enabled: false, text: 'CONFIDENTIAL', opacity: 0.2, color: '#7654F6', fontSize: 48 },
        flattenFormsOnExport: false,
        updatedAt: new Date().toISOString(),
      };

      set((s) => ({
        documents: [doc, ...s.documents],
        activeDocId: doc.id,
        activePageId: doc.pages[0]?.id || null,
        selectedObjectId: null,
        toolMode: 'select',
      }));
      scheduleAutosave();
    },

    createBlankDocument: (preset = 'A4') => {
      const dims = preset === 'Letter' ? { w: 612, h: 792 } : { w: 595.28, h: 841.89 };
      const page: StudioPage = {
        id: uid('pg'),
        sourceDocId: 'blank',
        sourcePageIndex: -1,
        width: dims.w,
        height: dims.h,
        rotation: 0,
        isBlank: true,
      };
      const doc: StudioDocument = {
        id: uid('doc'),
        name: `Untitled-${preset}.pdf`,
        sources: {},
        pages: [page],
        objects: [],
        textEdits: [],
        metadata: { title: `Untitled ${preset}`, author: '', subject: '', keywords: '' },
        pageNumbers: { enabled: false, position: 'bottom-center', prefix: 'Page ', fontSize: 10 },
        watermark: { enabled: false, text: 'CONFIDENTIAL', opacity: 0.2, color: '#7654F6', fontSize: 48 },
        flattenFormsOnExport: false,
        updatedAt: new Date().toISOString(),
      };
      set((s) => ({
        documents: [doc, ...s.documents],
        activeDocId: doc.id,
        activePageId: page.id,
        selectedObjectId: null,
        selectedTextEditId: null,
        toolMode: 'text',
      }));
      scheduleAutosave();
    },

    renameActiveDoc: (rawName: string) => {
      const clean = rawName.trim().replace(/\.pdf$/i, '') || 'document';
      const finalName = `${clean}.pdf`;
      mutateActive((doc) => ({ ...doc, name: finalName }), true);
    },

    mergePdfIntoActive: async (bytes: Uint8Array) => {
      const pdfDoc = await PDFDocument.load(bytes);
      const sourceDocId = uid('src');
      const newPages: StudioPage[] = pdfDoc.getPages().map((p, idx) => {
        const { width, height } = p.getSize();
        return {
          id: uid('pg'),
          sourceDocId,
          sourcePageIndex: idx,
          width,
          height,
          rotation: p.getRotation().angle % 360,
        };
      });
      mutateActive((doc) => ({
        ...doc,
        sources: { ...doc.sources, [sourceDocId]: bytesToBase64(bytes) },
        pages: [...doc.pages, ...newPages],
      }));
    },

    setActiveDoc: (docId) => {
      const doc = get().documents.find((d) => d.id === docId);
      if (!doc) return;
      set({ activeDocId: doc.id, activePageId: doc.pages[0]?.id || null, selectedObjectId: null, selectedTextEditId: null });
    },

    closeDoc: async (docId) => {
      const nextDocs = get().documents.filter((d) => d.id !== docId);
      const nextActive = nextDocs[0] || null;
      set({
        documents: nextDocs,
        activeDocId: nextActive?.id || null,
        activePageId: nextActive?.pages[0]?.id || null,
        selectedObjectId: null,
        selectedTextEditId: null,
      });
      try {
        const db = await getDb();
        await db.delete(STORE_DOCS, docId);
      } catch {
        // Ignore IDB errors
      }
    },

    setActivePage: (pageId) => set({ activePageId: pageId, selectedObjectId: null, selectedTextEditId: null }),
    setSelectedObject: (objId) => set(objId ? { selectedObjectId: objId, selectedTextEditId: null } : { selectedObjectId: null }),
    setSelectedTextEdit: (editId) => set(editId ? { selectedTextEditId: editId, selectedObjectId: null } : { selectedTextEditId: null }),
    setToolMode: (mode) => set({ toolMode: mode }),
    setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(4, Number(zoom.toFixed(2)))) }),
    setSearchQuery: (q) => set({ searchQuery: q }),
    setActiveColor: (c) => set({ activeColor: c }),
    setActiveFillColor: (c) => set({ activeFillColor: c }),
    setActiveStrokeWidth: (w) => set({ activeStrokeWidth: w }),
    setActiveStampLabel: (label) => set({ activeStampLabel: label }),
    setPendingSignature: (dataUrl) => set({ pendingSignatureDataUrl: dataUrl }),
    setPendingImage: (dataUrl) => set({ pendingImageDataUrl: dataUrl }),

    addObject: (obj) => {
      const id = uid('obj');
      mutateActive((doc) => ({
        ...doc,
        objects: [...doc.objects, { ...obj, id }],
      }));
      set({ selectedObjectId: id });
      return id;
    },

    updateObject: (id, patch, skipUndo = false) => {
      mutateActive(
        (doc) => ({
          ...doc,
          objects: doc.objects.map((o) => {
            if (o.id !== id) return o;
            const next: StudioObject = { ...o, ...patch };
            // Keep vector points synced when moving/resizing line, arrow, or pen strokes
            if (o.points?.length && !patch.points && (patch.x !== undefined || patch.y !== undefined || patch.width !== undefined || patch.height !== undefined)) {
              const oldW = Math.max(1, o.width);
              const oldH = Math.max(1, o.height);
              const newX = patch.x ?? o.x;
              const newY = patch.y ?? o.y;
              const newW = patch.width ?? o.width;
              const newH = patch.height ?? o.height;
              const sx = newW / oldW;
              const sy = newH / oldH;
              next.points = o.points.map((pt) => ({
                x: newX + (pt.x - o.x) * sx,
                y: newY + (pt.y - o.y) * sy,
              }));
            }
            return next;
          }),
        }),
        skipUndo
      );
    },

    deleteObject: (id) => {
      mutateActive((doc) => ({
        ...doc,
        objects: doc.objects.filter((o) => o.id !== id),
      }));
      if (get().selectedObjectId === id) set({ selectedObjectId: null });
    },

    duplicateObject: (id) => {
      const doc = get().documents.find((d) => d.id === get().activeDocId);
      const src = doc?.objects.find((o) => o.id === id);
      if (!src) return;
      const copyId = uid('obj');
      const cloned = structuredClone(src);
      cloned.id = copyId;
      cloned.x = src.x + 18;
      cloned.y = src.y + 18;
      if (cloned.points?.length) {
        cloned.points = cloned.points.map((pt) => ({ x: pt.x + 18, y: pt.y + 18 }));
      }
      mutateActive((d) => ({
        ...d,
        objects: [...d.objects, cloned],
      }));
      set({ selectedObjectId: copyId, selectedTextEditId: null });
    },

    moveObjectOrder: (id, direction) => {
      mutateActive((d) => {
        const idx = d.objects.findIndex((o) => o.id === id);
        if (idx === -1) return d;
        const next = [...d.objects];
        const [item] = next.splice(idx, 1);
        if (direction === 'front') next.push(item);
        else next.unshift(item);
        return { ...d, objects: next };
      });
    },

    clearPageEdits: (pageId) => {
      mutateActive((d) => ({
        ...d,
        objects: d.objects.filter((o) => o.pageId !== pageId),
        textEdits: (d.textEdits || []).filter((e) => e.pageId !== pageId),
      }));
      set({ selectedObjectId: null, selectedTextEditId: null });
    },

    upsertTextEdit: (edit) => {
      const doc = get().documents.find((d) => d.id === get().activeDocId);
      const existing = (doc?.textEdits || []).find(
        (e) =>
          (edit.id && e.id === edit.id) ||
          (e.pageId === edit.pageId &&
            Math.abs((e.origX ?? e.x) - (edit.origX ?? edit.x)) < 2 &&
            Math.abs((e.origY ?? e.y) - (edit.origY ?? edit.y)) < 2 &&
            e.origText === edit.origText)
      );
      if (existing) {
        set({ selectedTextEditId: existing.id, selectedObjectId: null });
        return existing.id;
      }
      const id = edit.id || uid('txt');
      const created: StudioTextEdit = { ...edit, id };
      mutateActive((d) => ({
        ...d,
        textEdits: [...(d.textEdits || []), created],
      }));
      set({ selectedTextEditId: id, selectedObjectId: null });
      return id;
    },

    updateTextEdit: (id, patch, skipUndo = false) => {
      mutateActive(
        (doc) => ({
          ...doc,
          textEdits: (doc.textEdits || []).map((e) => (e.id === id ? { ...e, ...patch } : e)),
        }),
        skipUndo
      );
    },

    deleteTextEdit: (id) => {
      mutateActive((doc) => ({
        ...doc,
        textEdits: (doc.textEdits || []).filter((e) => e.id !== id),
      }));
      if (get().selectedTextEditId === id) set({ selectedTextEditId: null });
    },

    reorderPages: (fromIdx, toIdx) => {
      if (fromIdx === toIdx) return;
      mutateActive((doc) => {
        const next = [...doc.pages];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { ...doc, pages: next };
      });
    },

    rotatePage: (pageId, delta) => {
      mutateActive((doc) => ({
        ...doc,
        pages: doc.pages.map((p) => (p.id === pageId ? { ...p, rotation: (p.rotation + delta + 360) % 360 } : p)),
      }));
    },

    duplicatePage: (pageId) => {
      mutateActive((doc) => {
        const idx = doc.pages.findIndex((p) => p.id === pageId);
        if (idx === -1) return doc;
        const srcPage = doc.pages[idx];
        const newPageId = uid('pg');
        const nextPages = [...doc.pages];
        nextPages.splice(idx + 1, 0, { ...srcPage, id: newPageId });
        const copiedObjs = doc.objects
          .filter((o) => o.pageId === pageId)
          .map((o) => ({ ...structuredClone(o), id: uid('obj'), pageId: newPageId }));
        const copiedEdits = (doc.textEdits || [])
          .filter((e) => e.pageId === pageId)
          .map((e) => ({ ...structuredClone(e), id: uid('txt'), pageId: newPageId }));
        return {
          ...doc,
          pages: nextPages,
          objects: [...doc.objects, ...copiedObjs],
          textEdits: [...(doc.textEdits || []), ...copiedEdits],
        };
      });
    },

    deletePage: (pageId) => {
      const doc = get().documents.find((d) => d.id === get().activeDocId);
      if (!doc || doc.pages.length <= 1) return;
      const remaining = doc.pages.filter((p) => p.id !== pageId);
      mutateActive((d) => ({
        ...d,
        pages: d.pages.filter((p) => p.id !== pageId),
        objects: d.objects.filter((o) => o.pageId !== pageId),
        textEdits: (d.textEdits || []).filter((e) => e.pageId !== pageId),
      }));
      if (get().activePageId === pageId) {
        set({ activePageId: remaining[0]?.id || null, selectedObjectId: null, selectedTextEditId: null });
      }
    },

    insertBlankPage: (afterPageId) => {
      const newPage: StudioPage = {
        id: uid('pg'),
        sourceDocId: 'blank',
        sourcePageIndex: -1,
        width: 595.28,
        height: 841.89,
        rotation: 0,
        isBlank: true,
      };
      mutateActive((doc) => {
        const next = [...doc.pages];
        const idx = afterPageId ? next.findIndex((p) => p.id === afterPageId) : next.length - 1;
        next.splice(idx + 1, 0, newPage);
        return { ...doc, pages: next };
      });
      set({ activePageId: newPage.id });
    },

    updateDocOptions: (patch) => {
      mutateActive((doc) => ({ ...doc, ...patch }));
    },

    undo: () => {
      const state = get();
      const doc = state.documents.find((d) => d.id === state.activeDocId);
      if (!doc) return;
      const stack = state.undoStack[doc.id] || [];
      if (!stack.length) return;
      const prev = stack[stack.length - 1];
      const nextUndo = stack.slice(0, -1);
      const nextRedo = [...(state.redoStack[doc.id] || []), snapshotOf(doc)];
      set({
        documents: state.documents.map((d) => (d.id === doc.id ? { ...d, ...prev, updatedAt: new Date().toISOString() } : d)),
        undoStack: { ...state.undoStack, [doc.id]: nextUndo },
        redoStack: { ...state.redoStack, [doc.id]: nextRedo },
        selectedObjectId: null,
        selectedTextEditId: null,
      });
      scheduleAutosave();
    },

    redo: () => {
      const state = get();
      const doc = state.documents.find((d) => d.id === state.activeDocId);
      if (!doc) return;
      const stack = state.redoStack[doc.id] || [];
      if (!stack.length) return;
      const nextSnap = stack[stack.length - 1];
      const nextRedo = stack.slice(0, -1);
      const nextUndo = [...(state.undoStack[doc.id] || []), snapshotOf(doc)];
      set({
        documents: state.documents.map((d) => (d.id === doc.id ? { ...d, ...nextSnap, updatedAt: new Date().toISOString() } : d)),
        undoStack: { ...state.undoStack, [doc.id]: nextUndo },
        redoStack: { ...state.redoStack, [doc.id]: nextRedo },
        selectedObjectId: null,
        selectedTextEditId: null,
      });
      scheduleAutosave();
    },

    recordUndo: () => {
      const state = get();
      const doc = state.documents.find((d) => d.id === state.activeDocId);
      if (doc) pushUndo(doc);
    },

    saveSignature: async (label, dataUrl) => {
      const sig: SavedSignature = { id: uid('sig'), label, dataUrl, createdAt: new Date().toISOString() };
      set((s) => ({ savedSignatures: [sig, ...s.savedSignatures] }));
      try {
        const db = await getDb();
        await db.put(STORE_SIGS, sig);
      } catch {
        // Ignore IDB errors
      }
    },

    deleteSignature: async (id) => {
      set((s) => ({ savedSignatures: s.savedSignatures.filter((sig) => sig.id !== id) }));
      try {
        const db = await getDb();
        await db.delete(STORE_SIGS, id);
      } catch {
        // Ignore IDB errors
      }
    },

    exportActivePdf: async (onlyPageIds) => {
      const doc = get().documents.find((d) => d.id === get().activeDocId);
      if (!doc) throw new Error('No document open.');

      const outDoc = await PDFDocument.create();
      outDoc.setTitle(doc.metadata.title || doc.name);
      if (doc.metadata.author) outDoc.setAuthor(doc.metadata.author);
      if (doc.metadata.subject) outDoc.setSubject(doc.metadata.subject);
      if (doc.metadata.keywords) {
        outDoc.setKeywords(
          doc.metadata.keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
        );
      }
      outDoc.setCreator('AAHORA PDF Studio');

      const fontCache = {
        Helvetica: await outDoc.embedFont(StandardFonts.Helvetica),
        HelveticaBold: await outDoc.embedFont(StandardFonts.HelveticaBold),
        HelveticaItalic: await outDoc.embedFont(StandardFonts.HelveticaOblique),
        HelveticaBoldItalic: await outDoc.embedFont(StandardFonts.HelveticaBoldOblique),
        Times: await outDoc.embedFont(StandardFonts.TimesRoman),
        TimesBold: await outDoc.embedFont(StandardFonts.TimesRomanBold),
        TimesItalic: await outDoc.embedFont(StandardFonts.TimesRomanItalic),
        TimesBoldItalic: await outDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
        Courier: await outDoc.embedFont(StandardFonts.Courier),
        CourierBold: await outDoc.embedFont(StandardFonts.CourierBold),
        CourierItalic: await outDoc.embedFont(StandardFonts.CourierOblique),
        CourierBoldItalic: await outDoc.embedFont(StandardFonts.CourierBoldOblique),
      };

      const resolveFont = (family: 'Helvetica' | 'Times' | 'Courier' | undefined, bold?: boolean, italic?: boolean) => {
        const fam = family || 'Helvetica';
        if (fam === 'Times') {
          if (bold && italic) return fontCache.TimesBoldItalic;
          if (bold) return fontCache.TimesBold;
          if (italic) return fontCache.TimesItalic;
          return fontCache.Times;
        }
        if (fam === 'Courier') {
          if (bold && italic) return fontCache.CourierBoldItalic;
          if (bold) return fontCache.CourierBold;
          if (italic) return fontCache.CourierItalic;
          return fontCache.Courier;
        }
        if (bold && italic) return fontCache.HelveticaBoldItalic;
        if (bold) return fontCache.HelveticaBold;
        if (italic) return fontCache.HelveticaItalic;
        return fontCache.Helvetica;
      };

      // Cache loaded source PDFDocuments
      const loadedSources: Record<string, PDFDocument> = {};
      for (const [srcId, b64] of Object.entries(doc.sources)) {
        loadedSources[srcId] = await PDFDocument.load(base64ToBytes(b64));
      }

      const targetPages = onlyPageIds?.length
        ? doc.pages.filter((p) => onlyPageIds.includes(p.id))
        : doc.pages;
      const outForm = outDoc.getForm();

      for (let idx = 0; idx < targetPages.length; idx += 1) {
        const sp = targetPages[idx];
        let pdfPage;
        if (sp.isBlank || sp.sourcePageIndex < 0) {
          pdfPage = outDoc.addPage([sp.width, sp.height]);
        } else {
          const srcPdf = loadedSources[sp.sourceDocId];
          if (!srcPdf) {
            pdfPage = outDoc.addPage([sp.width, sp.height]);
          } else {
            const [copied] = await outDoc.copyPages(srcPdf, [sp.sourcePageIndex]);
            pdfPage = outDoc.addPage(copied);
          }
        }
        if (sp.rotation) {
          pdfPage.setRotation(degrees(sp.rotation % 360));
        }

        const pageW = pdfPage.getWidth();
        const pageH = pdfPage.getHeight();
        const pageTextEdits = (doc.textEdits || []).filter((e) => e.pageId === sp.id);

        // Apply real-time existing PDF text replacements (pin mask strictly to original glyphs; embed seamless patch when non-uniform)
        for (const edit of pageTextEdits) {
          const fgCol = hexToPdfRgb(edit.color || '#111827');
          const font = resolveFont(edit.fontFamily, edit.bold, edit.italic);
          const bgMode = edit.bgMode || 'auto';

          if (bgMode !== 'transparent') {
            const padX = 0.8;
            const padY = 0.8;
            const origX = edit.origX ?? edit.x;
            const origY = edit.origY ?? edit.y;
            const maskW = (edit.origWidth || edit.width) + padX * 2;
            const maskH = (edit.origHeight || edit.height) + padY * 2;
            const maskX = Math.max(0, origX - padX);
            const maskY = pageH - origY - maskH + padY;

            let drewPatch = false;
            if (bgMode === 'auto' && edit.bgPatchDataUrl) {
              try {
                const b64 = edit.bgPatchDataUrl.split(',')[1];
                if (b64) {
                  const patchPng = await outDoc.embedPng(base64ToBytes(b64));
                  pdfPage.drawImage(patchPng, {
                    x: maskX,
                    y: maskY,
                    width: maskW,
                    height: maskH,
                  });
                  drewPatch = true;
                }
              } catch {
                drewPatch = false;
              }
            }

            if (!drewPatch) {
              const bgCol = hexToPdfRgb(edit.bgColor || '#FFFFFF');
              pdfPage.drawRectangle({
                x: maskX,
                y: maskY,
                width: maskW,
                height: maskH,
                color: bgCol,
              });
            }
          }

          const size = Math.max(5, edit.fontSize || 12);
          const lines = (edit.text || '').split('\n');
          const lineH = size * 1.22;
          lines.forEach((line, lIdx) => {
            const safe = line.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
            if (!safe) return;
            const baselineY = pageH - (edit.y + edit.baselineOffset) - lIdx * lineH;
            pdfPage.drawText(safe, {
              x: edit.x,
              y: baselineY,
              size,
              font,
              color: fgCol,
            });
          });
        }

        const pageObjects = doc.objects.filter((o) => o.pageId === sp.id);

        for (const obj of pageObjects) {
          const pdfX = obj.x;
          const pdfY = pageH - obj.y - obj.height;
          const col = hexToPdfRgb(obj.color || '#111827');
          const hasFill = obj.fillColor && obj.fillColor !== 'transparent';
          const fillCol = hasFill ? hexToPdfRgb(obj.fillColor!) : undefined;
          const opacity = Math.max(0.05, Math.min(1, obj.opacity ?? 1));

          if (obj.type === 'text' || obj.type === 'callout') {
            if (hasFill || obj.type === 'callout') {
              pdfPage.drawRectangle({
                x: pdfX,
                y: pdfY,
                width: obj.width,
                height: obj.height,
                color: fillCol || rgb(0.96, 0.95, 1),
                borderColor: obj.type === 'callout' ? col : undefined,
                borderWidth: obj.type === 'callout' ? 1.2 : 0,
                opacity,
              });
            }
            const font = resolveFont(obj.fontFamily, obj.bold, obj.italic);
            const size = obj.fontSize || 14;
            const lineH = size * (obj.lineHeight || 1.3);
            const lines = (obj.text || '').split('\n');
            lines.forEach((line, lIdx) => {
              const safe = line.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
              const ly = pageH - obj.y - size - 4 - lIdx * lineH;
              const tw = font.widthOfTextAtSize(safe, size);
              let lx = pdfX + (obj.type === 'callout' ? 6 : 2);
              if (obj.align === 'center') lx = pdfX + (obj.width - tw) / 2;
              else if (obj.align === 'right') lx = pdfX + obj.width - tw - 4;
              pdfPage.drawText(safe, {
                x: lx,
                y: ly,
                size,
                font,
                color: col,
                opacity,
              });
              if (obj.underline) {
                pdfPage.drawLine({
                  start: { x: lx, y: ly - 2 },
                  end: { x: lx + tw, y: ly - 2 },
                  thickness: 0.8,
                  color: col,
                  opacity,
                });
              }
            });
          } else if (obj.type === 'highlight') {
            pdfPage.drawRectangle({
              x: pdfX,
              y: pdfY,
              width: obj.width,
              height: obj.height,
              color: col,
              opacity: Math.min(opacity, 0.35),
            });
          } else if (obj.type === 'underline') {
            pdfPage.drawLine({
              start: { x: pdfX, y: pdfY + 2 },
              end: { x: pdfX + obj.width, y: pdfY + 2 },
              thickness: Math.max(1.5, obj.strokeWidth || 2),
              color: col,
              opacity,
            });
          } else if (obj.type === 'strikethrough') {
            pdfPage.drawLine({
              start: { x: pdfX, y: pdfY + obj.height / 2 },
              end: { x: pdfX + obj.width, y: pdfY + obj.height / 2 },
              thickness: Math.max(1.5, obj.strokeWidth || 2),
              color: col,
              opacity,
            });
          } else if (obj.type === 'rect') {
            pdfPage.drawRectangle({
              x: pdfX,
              y: pdfY,
              width: obj.width,
              height: obj.height,
              borderColor: col,
              borderWidth: obj.strokeWidth || 2,
              color: fillCol,
              opacity,
            });
          } else if (obj.type === 'circle') {
            pdfPage.drawEllipse({
              x: pdfX + obj.width / 2,
              y: pdfY + obj.height / 2,
              xScale: Math.max(2, obj.width / 2),
              yScale: Math.max(2, obj.height / 2),
              borderColor: col,
              borderWidth: obj.strokeWidth || 2,
              color: fillCol,
              opacity,
            });
          } else if (obj.type === 'line' || obj.type === 'arrow') {
            const pts = obj.points?.length === 2 ? obj.points : [{ x: obj.x, y: obj.y }, { x: obj.x + obj.width, y: obj.y + obj.height }];
            const x1 = pts[0].x, y1 = pageH - pts[0].y;
            const x2 = pts[1].x, y2 = pageH - pts[1].y;
            pdfPage.drawLine({
              start: { x: x1, y: y1 },
              end: { x: x2, y: y2 },
              thickness: obj.strokeWidth || 2,
              color: col,
              opacity,
            });
            if (obj.type === 'arrow') {
              const angle = Math.atan2(y2 - y1, x2 - x1);
              const len = Math.max(8, (obj.strokeWidth || 2) * 4);
              pdfPage.drawLine({
                start: { x: x2, y: y2 },
                end: { x: x2 - len * Math.cos(angle - Math.PI / 6), y: y2 - len * Math.sin(angle - Math.PI / 6) },
                thickness: obj.strokeWidth || 2,
                color: col,
                opacity,
              });
              pdfPage.drawLine({
                start: { x: x2, y: y2 },
                end: { x: x2 - len * Math.cos(angle + Math.PI / 6), y: y2 - len * Math.sin(angle + Math.PI / 6) },
                thickness: obj.strokeWidth || 2,
                color: col,
                opacity,
              });
            }
          } else if (obj.type === 'pen' && obj.points && obj.points.length > 1) {
            for (let i = 1; i < obj.points.length; i += 1) {
              pdfPage.drawLine({
                start: { x: obj.points[i - 1].x, y: pageH - obj.points[i - 1].y },
                end: { x: obj.points[i].x, y: pageH - obj.points[i].y },
                thickness: obj.strokeWidth || 2.5,
                color: col,
                opacity,
              });
            }
          } else if (obj.type === 'note') {
            pdfPage.drawRectangle({
              x: pdfX,
              y: pdfY,
              width: obj.width,
              height: obj.height,
              color: rgb(1, 0.96, 0.72),
              borderColor: rgb(0.85, 0.65, 0.12),
              borderWidth: 1,
              opacity,
            });
            const textLines = (obj.text || 'Note').split('\n');
            textLines.forEach((line, lIdx) => {
              pdfPage.drawText(line.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?'), {
                x: pdfX + 6,
                y: pageH - obj.y - 14 - lIdx * 12,
                size: 9.5,
                font: fontCache.Helvetica,
                color: rgb(0.18, 0.16, 0.08),
              });
            });
          } else if (obj.type === 'stamp') {
            pdfPage.drawRectangle({
              x: pdfX,
              y: pdfY,
              width: obj.width,
              height: obj.height,
              borderColor: col,
              borderWidth: 2,
              opacity,
            });
            const label = (obj.stampLabel || obj.text || 'APPROVED').toUpperCase();
            const tw = fontCache.HelveticaBold.widthOfTextAtSize(label, 12);
            pdfPage.drawText(label, {
              x: pdfX + (obj.width - tw) / 2,
              y: pdfY + (obj.height - 12) / 2 + 2,
              size: 12,
              font: fontCache.HelveticaBold,
              color: col,
              opacity,
            });
          } else if ((obj.type === 'image' || obj.type === 'signature') && obj.imageDataUrl) {
            try {
              const isJpeg = obj.imageDataUrl.startsWith('data:image/jpeg') || obj.imageDataUrl.startsWith('data:image/jpg');
              const b64 = obj.imageDataUrl.split(',')[1];
              const imgBytes = base64ToBytes(b64);
              const embedded = isJpeg ? await outDoc.embedJpg(imgBytes) : await outDoc.embedPng(imgBytes);
              pdfPage.drawImage(embedded, { x: pdfX, y: pdfY, width: obj.width, height: obj.height, opacity });
            } catch {
              // Skip invalid image bytes
            }
          } else if (obj.type === 'form-text' || obj.type === 'form-date') {
            const fname = `${obj.fieldName || 'field'}_${obj.id}`;
            const field = outForm.createTextField(fname);
            field.setText(obj.fieldValue || '');
            field.addToPage(pdfPage, { x: pdfX, y: pdfY, width: obj.width, height: obj.height, borderWidth: 1, borderColor: rgb(0.45, 0.48, 0.58) });
          } else if (obj.type === 'form-checkbox') {
            const fname = `${obj.fieldName || 'check'}_${obj.id}`;
            const cb = outForm.createCheckBox(fname);
            if (obj.checked) cb.check();
            cb.addToPage(pdfPage, { x: pdfX, y: pdfY, width: Math.min(obj.width, 20), height: Math.min(obj.height, 20) });
          } else if (obj.type === 'form-radio') {
            const fname = `${obj.fieldName || 'radio'}_${obj.id}`;
            const rg = outForm.createRadioGroup(fname);
            rg.addOptionToPage(obj.fieldValue || 'Option', pdfPage, { x: pdfX, y: pdfY, width: Math.min(obj.width, 20), height: Math.min(obj.height, 20) });
            if (obj.checked) rg.select(obj.fieldValue || 'Option');
          } else if (obj.type === 'form-dropdown') {
            const fname = `${obj.fieldName || 'dropdown'}_${obj.id}`;
            const dd = outForm.createDropdown(fname);
            const opts = obj.options?.length ? obj.options : ['Option A', 'Option B'];
            dd.addOptions(opts);
            dd.select(obj.fieldValue && opts.includes(obj.fieldValue) ? obj.fieldValue : opts[0]);
            dd.addToPage(pdfPage, { x: pdfX, y: pdfY, width: obj.width, height: obj.height });
          }
        }

        // Document-level page numbering
        if (doc.pageNumbers.enabled) {
          const label = `${doc.pageNumbers.prefix}${idx + 1} / ${targetPages.length}`;
          const fs = doc.pageNumbers.fontSize || 10;
          const tw = fontCache.Helvetica.widthOfTextAtSize(label, fs);
          const x = doc.pageNumbers.position === 'bottom-center' ? (pageW - tw) / 2 : pageW - tw - 30;
          const y = doc.pageNumbers.position === 'top-right' ? pageH - 28 : 22;
          pdfPage.drawText(label, { x, y, size: fs, font: fontCache.Helvetica, color: rgb(0.3, 0.34, 0.42) });
        }
      }

      // Document-level advanced watermark (text or image, positioned or tiled, multi-page scope)
      if (doc.watermark.enabled) {
        const wmMode = doc.watermark.mode || 'text';
        const hasPayload =
          wmMode === 'image' ? Boolean(doc.watermark.imageDataUrl) : Boolean(doc.watermark.text.trim());
        if (hasPayload) {
          await stampWatermarkOnPdfDoc(outDoc, {
            mode: wmMode,
            text: doc.watermark.text,
            opacity: doc.watermark.opacity,
            fontSize: doc.watermark.fontSize || 48,
            color: doc.watermark.color || '#7654F6',
            angle: doc.watermark.angle ?? 35,
            position: doc.watermark.position || 'center',
            fontFamily: doc.watermark.fontFamily || 'Helvetica',
            imageDataUrl: doc.watermark.imageDataUrl || null,
            imageScale: doc.watermark.imageScale ?? 0.35,
            pageScope: doc.watermark.pageScope || 'all',
            pageRange: doc.watermark.pageRange || '',
            tileDensity: doc.watermark.tileDensity ?? 3,
          });
        }
      }

      if (doc.flattenFormsOnExport) {
        try {
          outForm.flatten();
        } catch {
          // Safe no-op if no fields
        }
      }

      const bytes = await outDoc.save({ useObjectStreams: true });
      return { name: doc.name, bytes };
    },
  };
});
