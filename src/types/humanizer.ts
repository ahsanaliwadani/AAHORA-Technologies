export type HumanizerModeId =
  | 'natural_fluent'
  | 'professional'
  | 'academic_clarity'
  | 'conversational'
  | 'formal'
  | 'simple_english'
  | 'business_communication'
  | 'technical_writing'
  | 'creative_writing'
  | 'concise_writing'
  | 'detailed_writing'
  | 'friendly_approachable';

export interface HumanizerModeMeta {
  id: HumanizerModeId;
  label: string;
  shortDesc: string;
  defaultFormality: HumanizerControls['formality'];
  defaultTone: HumanizerControls['targetTone'];
}

export const HUMANIZER_MODES: HumanizerModeMeta[] = [
  {
    id: 'natural_fluent',
    label: 'Natural & Fluent',
    shortDesc: 'Smooth rhythm, varied sentences, authentic flow',
    defaultFormality: 'balanced',
    defaultTone: 'neutral',
  },
  {
    id: 'professional',
    label: 'Professional',
    shortDesc: 'Clear, polished, workplace-ready prose',
    defaultFormality: 'formal',
    defaultTone: 'confident',
  },
  {
    id: 'academic_clarity',
    label: 'Academic Clarity',
    shortDesc: 'Precise scholarly structure preserving citations',
    defaultFormality: 'very_formal',
    defaultTone: 'objective',
  },
  {
    id: 'conversational',
    label: 'Conversational',
    shortDesc: 'Warm, approachable, natural spoken cadence',
    defaultFormality: 'casual',
    defaultTone: 'warm',
  },
  {
    id: 'formal',
    label: 'Formal',
    shortDesc: 'Dignified, structured, official tone',
    defaultFormality: 'very_formal',
    defaultTone: 'authoritative',
  },
  {
    id: 'simple_english',
    label: 'Simple English',
    shortDesc: 'Plain words and crisp accessible sentences',
    defaultFormality: 'balanced',
    defaultTone: 'neutral',
  },
  {
    id: 'business_communication',
    label: 'Business Communication',
    shortDesc: 'Action-focused executive clarity',
    defaultFormality: 'formal',
    defaultTone: 'confident',
  },
  {
    id: 'technical_writing',
    label: 'Technical Writing',
    shortDesc: 'Exact terminology and structured clarity',
    defaultFormality: 'formal',
    defaultTone: 'objective',
  },
  {
    id: 'creative_writing',
    label: 'Creative Writing',
    shortDesc: 'Expressive imagery and lively phrasing',
    defaultFormality: 'balanced',
    defaultTone: 'expressive',
  },
  {
    id: 'concise_writing',
    label: 'Concise Writing',
    shortDesc: 'Tighter phrasing with zero fluff',
    defaultFormality: 'balanced',
    defaultTone: 'confident',
  },
  {
    id: 'detailed_writing',
    label: 'Detailed Writing',
    shortDesc: 'Fuller transitions and well-developed clarity',
    defaultFormality: 'formal',
    defaultTone: 'objective',
  },
  {
    id: 'friendly_approachable',
    label: 'Friendly & Approachable',
    shortDesc: 'Helpful, supportive, easy-to-read tone',
    defaultFormality: 'casual',
    defaultTone: 'warm',
  },
];

export interface HumanizerControls {
  mode: HumanizerModeId;
  targetTone: 'neutral' | 'warm' | 'confident' | 'objective' | 'authoritative' | 'expressive';
  formality: 'casual' | 'balanced' | 'formal' | 'very_formal';
  readability: 'simple' | 'standard' | 'advanced';
  sentenceComplexity: 'short' | 'varied' | 'complex';
  paragraphStructure: 'preserve' | 'tighten' | 'smooth_flow';
  vocabularyLevel: 'everyday' | 'standard' | 'elevated';
  outputLength: 'shorter' | 'similar' | 'longer';
  preserveMeaning: boolean;
  preserveCitations: boolean;
  preserveHeadings: boolean;
  preserveBullets: boolean;
  preserveNumberedLists: boolean;
  customInstruction: string;
}

export const DEFAULT_HUMANIZER_CONTROLS: HumanizerControls = {
  mode: 'natural_fluent',
  targetTone: 'neutral',
  formality: 'balanced',
  readability: 'standard',
  sentenceComplexity: 'varied',
  paragraphStructure: 'preserve',
  vocabularyLevel: 'standard',
  outputLength: 'similar',
  preserveMeaning: true,
  preserveCitations: true,
  preserveHeadings: true,
  preserveBullets: true,
  preserveNumberedLists: true,
  customInstruction: '',
};

export interface HumanizerIntegrityReport {
  originalWords: number;
  outputWords: number;
  lengthRatio: number;
  missingUrls: string[];
  missingNumbers: string[];
  missingCitations: string[];
  duplicateParagraphs: number;
  paragraphCountMatch: boolean;
  originalParagraphs: number;
  outputParagraphs: number;
  warnings: string[];
  status: 'passed' | 'review' | 'warning';
}

export interface HumanizerProviderStatus {
  enabled: boolean;
  providerConfigured: boolean;
  activeProvider: 'builtin_free' | 'gemini' | 'openai' | 'none';
  providerLabel: string;
  model: string | null;
  maxPages: number;
  maxFileMb: number;
  maxTextChars: number;
  rateLimitPerMin: number;
  retentionMinutes: number;
  requireAuth: boolean;
  ocrSupport: 'detection_only';
  disclosure: string;
}

export interface HumanizerAdminSettings {
  enabled: boolean;
  maxPages: number;
  maxFileMb: number;
  maxTextChars: number;
  rateLimitPerMin: number;
  retentionMinutes: number;
  requireAuth: boolean;
}

export interface HumanizerUsageStats {
  totalJobs: number;
  textTransformations: number;
  pdfJobs: number;
  pdfPagesProcessed: number;
  failedJobs: number;
  totalDurationMs: number;
  avgDurationMs: number;
  lastJobAt: string | null;
}

export interface HumanizerPdfBlock {
  id: string;
  pageNumber: number; // 1-based
  kind: 'heading' | 'paragraph' | 'list_item' | 'header_footer' | 'table_cell';
  text: string;
  transformedText?: string;
  skipTransform?: boolean;
  skipReason?: string;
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
  bgPatchDataUrl?: string;
  lineCount: number;
  overflowWarning?: string;
  appliedFontSize?: number;
  blockStatus?: 'preserved' | 'transformed' | 'skipped' | 'overflow_reflow';
}

export interface HumanizerPdfPageAnalysis {
  pageNumber: number; // 1-based
  width: number;
  height: number;
  rotation: number;
  textCharCount: number;
  imageOpCount: number;
  isScannedLike: boolean;
  ocrRequired: boolean;
  ocrStatus: 'not_needed' | 'needs_ocr';
  blocks: HumanizerPdfBlock[];
  thumbnailDataUrl?: string;
  status: 'ready' | 'processed' | 'needs_review' | 'error';
  warnings: string[];
}

export interface HumanizerValidationCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  severity: 'ok' | 'warning' | 'error';
}

export interface HumanizerPdfPageReportRow {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  totalBlocks: number;
  transformedBlocks: number;
  preservedBlocks: number;
  overflowBlocks: number;
  isScannedLike: boolean;
  status: 'processed' | 'preserved' | 'needs_review';
  notes: string[];
}

export interface HumanizerPdfValidationReport {
  originalPageCount: number;
  processedPageCount: number;
  pagesProcessed: number;
  pagesNeedingReview: number;
  scannedPages: number;
  blocksTransformed: number;
  blocksSkipped: number;
  overflowCount: number;
  checks: HumanizerValidationCheck[];
  overallStatus: 'verified' | 'review_required' | 'failed';
  warnings: string[];
  integrity?: HumanizerIntegrityReport;
  generatedAt?: string;
  mode?: HumanizerModeId;
  providerLabel?: string;
  durationMs?: number;
  originalSizeBytes?: number;
  outputSizeBytes?: number;
  totalBlocks?: number;
  qualityMode?: string;
  pageBreakdown?: HumanizerPdfPageReportRow[];
}

export interface HumanizerJobSummary {
  id: string;
  userId: string | null;
  type: 'text' | 'pdf';
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  pagesProcessed: number;
  mode: HumanizerModeId;
  status: 'uploaded' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  durationMs: number;
  hasProcessedFile: boolean;
  hasReport: boolean;
  error?: string;
  warningsCount: number;
  createdAt: string;
  expiresAt: string;
  accessToken?: string; // returned only on creation for guest isolation
}
