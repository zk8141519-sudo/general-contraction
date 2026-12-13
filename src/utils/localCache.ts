import {
  AssignedProjectIndex,
  ChatMessage,
  DailyExpense,
  DocFolder,
  FileBlob,
  Project,
  ProjectDocument,
  PurchaseItem,
  UserProfile,
  WelcomeSlide,
  WorkshopItem,
} from '../types';

const PREFIX = 'builddesk_v1:';
const BLOB_LRU_KEY = `${PREFIX}blob_lru`;
const MAX_BLOB_DATA_LENGTH = 260_000;
const MAX_CACHED_BLOBS = 16;

function safeGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function evictOldestBlobs(count = 4): void {
  try {
    const raw = safeGet(BLOB_LRU_KEY);
    const lru: string[] = raw ? JSON.parse(raw) : [];
    const toRemove = lru.splice(0, count);
    toRemove.forEach((k) => safeRemove(k));
    window.localStorage.setItem(BLOB_LRU_KEY, JSON.stringify(lru));
  } catch {
    // ignore
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    evictOldestBlobs(6);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // storage quota exhausted; keep running without throwing
    }
  }
}

function readJson<T>(suffix: string): T | null {
  const raw = safeGet(`${PREFIX}${suffix}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(suffix: string, data: unknown): void {
  try {
    safeSet(`${PREFIX}${suffix}`, JSON.stringify(data));
  } catch {
    // ignore non-serializable values
  }
}

export function getLastCachedUid(): string | null {
  return safeGet(`${PREFIX}last_uid`);
}

export function setLastCachedUid(uid: string | null): void {
  if (!uid) {
    safeRemove(`${PREFIX}last_uid`);
    return;
  }
  safeSet(`${PREFIX}last_uid`, uid);
}

export function getCachedProfile(uid: string): UserProfile | null {
  return readJson<UserProfile>(`profile:${uid}`);
}

export function setCachedProfile(profile: UserProfile): void {
  setLastCachedUid(profile.uid);
  writeJson(`profile:${profile.uid}`, profile);
}

export function getCachedAdminProjects(uid: string): Project[] | null {
  return readJson<Project[]>(`admin_projects:${uid}`);
}

export function setCachedAdminProjects(uid: string, projects: Project[]): void {
  writeJson(`admin_projects:${uid}`, projects);
  projects.forEach((p) => writeJson(`project:${p.id}`, p));
}

export function getCachedAssignedProjects(uid: string): AssignedProjectIndex[] | null {
  return readJson<AssignedProjectIndex[]>(`assigned_projects:${uid}`);
}

export function setCachedAssignedProjects(uid: string, projects: AssignedProjectIndex[]): void {
  writeJson(`assigned_projects:${uid}`, projects);
}

export function getCachedProject(projectId: string): Project | null {
  return readJson<Project>(`project:${projectId}`);
}

export function setCachedProject(project: Project): void {
  writeJson(`project:${project.id}`, project);
}

export function getCachedWelcomeSlides(): WelcomeSlide[] | null {
  return readJson<WelcomeSlide[]>('welcome_slides');
}

export function setCachedWelcomeSlides(slides: WelcomeSlide[]): void {
  writeJson('welcome_slides', slides);
}

export function getCachedFolderDocs(projectId: string, folder: DocFolder): ProjectDocument[] | null {
  return readJson<ProjectDocument[]>(`folder:${projectId}:${folder}`);
}

export function setCachedFolderDocs(
  projectId: string,
  folder: DocFolder,
  docs: ProjectDocument[]
): void {
  writeJson(`folder:${projectId}:${folder}`, docs.slice(0, 80));
}

export function getCachedPurchases(projectId: string): PurchaseItem[] | null {
  return readJson<PurchaseItem[]>(`purchases:${projectId}`);
}

export function setCachedPurchases(projectId: string, items: PurchaseItem[]): void {
  writeJson(`purchases:${projectId}`, items.slice(0, 100));
}

export function getCachedExpenses(projectId: string): DailyExpense[] | null {
  return readJson<DailyExpense[]>(`expenses:${projectId}`);
}

export function setCachedExpenses(projectId: string, items: DailyExpense[]): void {
  writeJson(`expenses:${projectId}`, items.slice(0, 120));
}

export function getCachedWorkshopItems(projectId: string): WorkshopItem[] | null {
  return readJson<WorkshopItem[]>(`workshop:${projectId}`);
}

export function setCachedWorkshopItems(projectId: string, items: WorkshopItem[]): void {
  writeJson(`workshop:${projectId}`, items.slice(0, 100));
}

export function getCachedChatMessages(projectId: string): ChatMessage[] | null {
  return readJson<ChatMessage[]>(`chat:${projectId}`);
}

export function setCachedChatMessages(projectId: string, messages: ChatMessage[]): void {
  writeJson(`chat:${projectId}`, messages.slice(-60));
}

export function getCachedBlob(projectId: string, blobId: string): FileBlob | null {
  return readJson<FileBlob>(`blob:${projectId}:${blobId}`);
}

export function setCachedBlob(projectId: string, blob: FileBlob): void {
  if (!blob.dataUrl || blob.dataUrl.length > MAX_BLOB_DATA_LENGTH) return;
  const fullKey = `${PREFIX}blob:${projectId}:${blob.id}`;
  try {
    const rawLru = safeGet(BLOB_LRU_KEY);
    const lru: string[] = rawLru ? JSON.parse(rawLru) : [];
    const nextLru = lru.filter((k) => k !== fullKey);
    nextLru.push(fullKey);
    while (nextLru.length > MAX_CACHED_BLOBS) {
      const oldest = nextLru.shift();
      if (oldest) safeRemove(oldest);
    }
    safeSet(BLOB_LRU_KEY, JSON.stringify(nextLru));
  } catch {
    // ignore LRU tracking failure
  }
  writeJson(`blob:${projectId}:${blob.id}`, blob);
}

export function clearUserSessionCache(): void {
  setLastCachedUid(null);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(PREFIX) && key !== `${PREFIX}welcome_slides`) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => safeRemove(k));
  } catch {
    // ignore
  }
}
