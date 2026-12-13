import { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'pending'
  | 'admin'
  | 'site_engineer'
  | 'foreman'
  | 'client_engineer'
  | 'office_man'
  | 'contractor'
  | 'workshop_staff';

export type ProjectRole = Exclude<UserRole, 'pending' | 'admin'>;

export type EffectiveRole = 'admin' | ProjectRole;

export type ProjectStatus = 'active' | 'on_hold' | 'completed';

export type DocFolder =
  | 'boq'
  | 'drawings'
  | 'variation_drawings'
  | 'ntg_forms'
  | 'handover_letters'
  | 'site_pictures'
  | 'snag_list';

export type BlobFolder =
  | DocFolder
  | 'purchases'
  | 'expenses'
  | 'workshop'
  | 'chat'
  | 'project_cover';

export type ProjectTabId =
  | 'overview'
  | 'chat'
  | 'boq'
  | 'drawings'
  | 'variation_drawings'
  | 'purchases'
  | 'expenses'
  | 'workshop'
  | 'ntg_forms'
  | 'handover_letters'
  | 'site_pictures'
  | 'snag_list';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyTitle?: string;
  phone?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AssignedProjectIndex {
  projectId: string;
  projectName: string;
  projectCode: string;
  clientName?: string;
  location?: string;
  projectStatus: ProjectStatus;
  role: ProjectRole;
  coverBlobId?: string;
  assignedAt?: Timestamp;
  assignedBy: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  clientName: string;
  clientUid?: string;
  location: string;
  description?: string;
  status: ProjectStatus;
  coverBlobId?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProjectMember {
  uid: string;
  displayName: string;
  role: ProjectRole;
  assignedAt?: Timestamp;
  assignedBy: string;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  folder: DocFolder;
  title: string;
  referenceCode?: string;
  notes?: string;
  letterBody?: string;
  entryDate?: string;
  blobId?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  externalUrl?: string;
  uploadedBy: string;
  uploadedByName: string;
  uploadedByRole: string;
  createdAt?: Timestamp;
}

export interface FileBlob {
  id: string;
  projectId: string;
  folder: BlobFolder;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedBy: string;
  createdAt?: Timestamp;
}

export interface PurchaseItem {
  id: string;
  projectId: string;
  itemName: string;
  quantity: number;
  unit: string;
  notes?: string;
  source: 'engineer_request' | 'foreman_manual';
  status: 'pending' | 'ok';
  amount: number;
  vendorName?: string;
  receiptBlobId?: string;
  receiptFileName?: string;
  requestedBy: string;
  requestedByName: string;
  purchasedBy?: string;
  purchasedByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ExpenseCategory =
  | 'material'
  | 'labor'
  | 'transport'
  | 'equipment'
  | 'site_misc';

export interface DailyExpense {
  id: string;
  projectId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  notes?: string;
  receiptBlobId?: string;
  receiptFileName?: string;
  createdBy: string;
  createdByName: string;
  createdByRole: string;
  createdAt?: Timestamp;
}

export interface WorkshopItem {
  id: string;
  projectId: string;
  itemName: string;
  specifications?: string;
  quantity: number;
  unit: string;
  status: 'pending' | 'in_progress' | 'completed';
  refBlobId?: string;
  refFileName?: string;
  refExternalUrl?: string;
  photoBlobId?: string;
  photoFileName?: string;
  photoCaption?: string;
  photoUploadedBy?: string;
  photoUploadedByName?: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CommentTargetType = 'document' | 'workshop' | 'purchase' | 'expense' | 'chat';

export interface ChatMessage {
  id: string;
  projectId: string;
  text: string;
  imageBlobId?: string;
  imageFileName?: string;
  imageMimeType?: string;
  replyToMessageId?: string;
  replyToSenderName?: string;
  replyToText?: string;
  replyToFileName?: string;
  replyToBlobId?: string;
  locationLat?: number;
  locationLng?: number;
  locationLabel?: string;
  contactName?: string;
  contactPhone?: string;
  senderUid: string;
  senderName: string;
  senderRole: string;
  createdAt?: Timestamp;
}

export interface ItemComment {
  id: string;
  projectId: string;
  targetType: CommentTargetType;
  targetId: string;
  targetTitle?: string;
  blobId?: string;
  text: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  createdAt?: Timestamp;
}

export interface SelectableProjectPic {
  id: string;
  blobId: string;
  title: string;
  sourceLabel: string;
  fileName?: string;
  mimeType?: string;
  entryDate?: string;
}

export type WelcomeSlideId = 'slide_1' | 'slide_2' | 'slide_3';

export interface WelcomeSlide {
  id: WelcomeSlideId;
  order: 1 | 2 | 3;
  caption?: string;
  imageDataUrl: string;
  fileName: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  pending: 'Pending Approval',
  admin: 'Company Admin',
  site_engineer: 'Company Site Engineer',
  foreman: 'Site Foreman',
  client_engineer: 'Client Engineer',
  office_man: 'Company Office Man',
  contractor: 'Contractor',
  workshop_staff: 'Workshop Staff',
};

export const PROJECT_ROLE_OPTIONS: { value: ProjectRole; label: string; summary: string }[] = [
  {
    value: 'site_engineer',
    label: 'Company Site Engineer',
    summary:
      'Uploads BOQ, drawings, variation drawings, NTG forms, handover letters, site photos, snags, purchase requests, workshop lists, and daily expenses.',
  },
  {
    value: 'foreman',
    label: 'Site Foreman',
    summary:
      'Purchases requested materials, uploads purchase receipts, marks items OK (exclusive), logs manual purchases, and records daily expense receipts.',
  },
  {
    value: 'client_engineer',
    label: 'Client Engineer',
    summary:
      'Read-only access to NTG forms, daily site pictures, variation drawings, snag lists, and handover letters.',
  },
  {
    value: 'office_man',
    label: 'Company Office Man',
    summary:
      'Reviews all uploaded receipts, daily expense totals, purchase lists, BOQ files, drawings, variation drawings, NTG forms, handover letters, site photos, snags, and workshop items.',
  },
  {
    value: 'contractor',
    label: 'Contractor',
    summary:
      'Read-only access to drawings, variation drawings, BOQ files, daily site pictures, and snag lists.',
  },
  {
    value: 'workshop_staff',
    label: 'Workshop Staff',
    summary:
      'Accesses the dedicated Workshop Folder to view items requested by the Site Engineer and upload fabrication pictures.',
  },
];

export const DOC_FOLDER_CONFIG: Record<
  DocFolder,
  {
    title: string;
    shortLabel: string;
    description: string;
    acceptHint: string;
    supportsLetterComposer?: boolean;
  }
> = {
  boq: {
    title: 'BOQ Files',
    shortLabel: 'BOQ Files',
    description: 'Bill of Quantities spreadsheets, cost schedules, and revision sheets.',
    acceptHint: 'PDF, Excel, CSV, or Image',
  },
  drawings: {
    title: 'Project Drawings',
    shortLabel: 'Drawings',
    description: 'Approved architectural, structural, MEP, and shop drawings.',
    acceptHint: 'PDF, CAD link, or Image',
  },
  variation_drawings: {
    title: 'Site Variation Drawings',
    shortLabel: 'Variation Drawings',
    description: 'On-site field modifications, revised sketches, and variation markups.',
    acceptHint: 'Image, PDF, or Drawing Link',
  },
  ntg_forms: {
    title: 'NTG Forms',
    shortLabel: 'NTG Forms',
    description: 'Notice to Proceed / Inspection & Notification forms uploaded from site.',
    acceptHint: 'PDF or Scanned Image',
  },
  handover_letters: {
    title: 'Handover Letters',
    shortLabel: 'Handover Letters',
    description: 'Compose formal handover letters or upload signed handover documents.',
    acceptHint: 'Compose Letter + Signed Scan',
    supportsLetterComposer: true,
  },
  site_pictures: {
    title: 'Daily Site Pictures',
    shortLabel: 'Site Pictures',
    description: 'Daily site progress photography organized by date and work zone.',
    acceptHint: 'Site Photos (JPG / PNG / WebP)',
  },
  snag_list: {
    title: 'Snag Lists',
    shortLabel: 'Snag List',
    description: 'Inspection punch-lists, defect logs, and clearance schedules.',
    acceptHint: 'PDF, Excel, or Photo',
  },
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  material: 'Site Material',
  labor: 'Daily Labor',
  transport: 'Transport & Freight',
  equipment: 'Tools & Equipment',
  site_misc: 'Site Miscellaneous',
};

const TAB_ACCESS_BY_ROLE: Record<EffectiveRole, ProjectTabId[]> = {
  admin: [
    'overview',
    'chat',
    'boq',
    'drawings',
    'variation_drawings',
    'purchases',
    'expenses',
    'workshop',
    'ntg_forms',
    'handover_letters',
    'site_pictures',
    'snag_list',
  ],
  site_engineer: [
    'overview',
    'chat',
    'purchases',
    'expenses',
    'workshop',
    'boq',
    'drawings',
    'variation_drawings',
    'ntg_forms',
    'handover_letters',
    'site_pictures',
    'snag_list',
  ],
  foreman: ['overview', 'chat', 'purchases', 'expenses'],
  client_engineer: [
    'overview',
    'chat',
    'ntg_forms',
    'site_pictures',
    'variation_drawings',
    'snag_list',
    'handover_letters',
  ],
  office_man: [
    'overview',
    'chat',
    'purchases',
    'expenses',
    'workshop',
    'boq',
    'drawings',
    'variation_drawings',
    'ntg_forms',
    'handover_letters',
    'site_pictures',
    'snag_list',
  ],
  contractor: [
    'overview',
    'chat',
    'drawings',
    'variation_drawings',
    'boq',
    'site_pictures',
    'snag_list',
  ],
  workshop_staff: ['workshop', 'chat'],
};

export function getAllowedTabs(role: EffectiveRole): ProjectTabId[] {
  return TAB_ACCESS_BY_ROLE[role] || ['overview'];
}

export function canAccessTab(role: EffectiveRole, tab: ProjectTabId): boolean {
  return getAllowedTabs(role).includes(tab);
}
