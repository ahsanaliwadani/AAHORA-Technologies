export type ToolCategoryId =
  | 'developer'
  | 'pdf'
  | 'image'
  | 'text'
  | 'converter'
  | 'seo'
  | 'network'
  | 'data'
  | 'qr'
  | 'productivity';

export type ProcessingMode = 'browser' | 'server' | 'hybrid';
export type PlanTier = 'free' | 'pro' | 'business';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  name: string;
  shortName: string;
  description: string;
  icon: string;
}

export interface ToolDefinition {
  id: string;
  name: string;
  category: ToolCategoryId;
  subcategory: string;
  description: string;
  keywords: string[];
  icon: string;
  route: string;
  processing: ProcessingMode;
  tier: PlanTier;
  popular?: boolean;
  isNew?: boolean;
  dailyLimitFree: number;
  seoTitle: string;
  seoDescription: string;
  howTo: string[];
}

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audience: string;
  priceMonthly: number;
  priceAnnual: number;
  dailyOperations: number;
  maxUploadMb: number;
  storageMb?: number;
  batchLimit: number;
  features: string[];
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  createdAt: string;
  favorites: string[];
  storageUsedBytes: number;
}

export interface SavedProject {
  id: string;
  userId: string;
  toolId: string;
  title: string;
  category: ToolCategoryId;
  payloadSummary: string;
  data: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface UsageLogEntry {
  id: string;
  userId: string | null;
  toolId: string;
  toolName: string;
  processing: ProcessingMode;
  durationMs: number;
  status: 'ok' | 'error';
  createdAt: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'update' | 'maintenance';
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  createdAt: string;
}

export interface JobRecord {
  id: string;
  userId: string | null;
  toolId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  summary: string;
  createdAt: string;
  completedAt?: string;
}

export interface PublicConfig {
  plans: PlanDefinition[];
  disabledTools: string[];
  announcements: AnnouncementItem[];
  siteTitle: string;
  maintenanceMode: boolean;
  analytics?: {
    gaMeasurementId?: string;
    gscVerification?: string;
    bingVerification?: string;
  };
}

export type AppRoute =
  | { page: 'home' }
  | { page: 'tools'; category?: ToolCategoryId | 'all'; query?: string }
  | { page: 'tool'; toolId: string }
  | { page: 'pdf-studio' }
  | { page: 'pricing' }
  | { page: 'auth'; mode: 'login' | 'register' | 'forgot' }
  | { page: 'dashboard'; tab?: 'overview' | 'projects' | 'history' | 'favorites' | 'billing' | 'settings' }
  | { page: 'admin'; tab?: 'overview' | 'tools' | 'users' | 'plans' | 'tickets' | 'announcements' | 'audit' | 'system' }
  | { page: 'help' }
  | { page: 'contact' }
  | { page: 'privacy' }
  | { page: 'terms' }
  | { page: 'deploy' }
  | { page: 'not-found'; path?: string };

// PDF Studio Types
export type StudioToolMode =
  | 'select'
  | 'edit-text'
  | 'text'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'pen'
  | 'marker'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'note'
  | 'callout'
  | 'stamp'
  | 'signature'
  | 'image'
  | 'form-text'
  | 'form-checkbox'
  | 'form-radio'
  | 'form-dropdown'
  | 'form-date';

export type StudioObjectType =
  | 'text'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'pen'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'note'
  | 'callout'
  | 'stamp'
  | 'image'
  | 'signature'
  | 'form-text'
  | 'form-checkbox'
  | 'form-radio'
  | 'form-dropdown'
  | 'form-date';

export interface StudioPoint {
  x: number;
  y: number;
}

export interface StudioObject {
  id: string;
  pageId: string;
  type: StudioObjectType;
  x: number; // PDF pt coordinates (origin top-left for UI convenience)
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  text?: string;
  fontFamily?: 'Helvetica' | 'Times' | 'Courier';
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
  color: string;
  fillColor?: string;
  strokeWidth?: number;
  points?: StudioPoint[]; // freehand pen / marker / line
  imageDataUrl?: string;
  stampLabel?: string;
  // Form fields
  fieldName?: string;
  fieldValue?: string;
  checked?: boolean;
  options?: string[];
  required?: boolean;
}

export interface StudioPage {
  id: string;
  sourceDocId: string; // references original PDF bytes stored in docSources
  sourcePageIndex: number; // 0-based index in source PDF, or -1 for blank page
  width: number; // base PDF points
  height: number;
  rotation: number; // additional degrees: 0, 90, 180, 270
  isBlank?: boolean;
}

export interface StudioDocMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

export interface StudioTextEdit {
  id: string;
  pageId: string;
  origText: string;
  text: string;
  x: number;
  y: number;
  origX?: number;
  origY?: number;
  width: number;
  height: number;
  baselineOffset: number;
  fontFamily: 'Helvetica' | 'Times' | 'Courier';
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  bgColor: string;
  bgPatchDataUrl?: string;
  bgMode?: 'auto' | 'solid' | 'transparent';
  origWidth: number;
  origHeight: number;
}

export interface StudioDocument {
  id: string;
  name: string;
  sources: Record<string, string>; // sourceDocId -> base64 PDF bytes
  pages: StudioPage[];
  objects: StudioObject[];
  textEdits?: StudioTextEdit[];
  metadata: StudioDocMetadata;
  pageNumbers: {
    enabled: boolean;
    position: 'bottom-center' | 'bottom-right' | 'top-right';
    prefix: string;
    fontSize: number;
  };
  watermark: {
    enabled: boolean;
    text: string;
    opacity: number;
    color: string;
    fontSize: number;
  };
  flattenFormsOnExport: boolean;
  updatedAt: string;
}

export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: string;
}
