import { DEFAULT_SETTINGS } from '../data/defaultGuide';
import type {
  AppSettings,
  Project,
  ReferenceInput,
  StageId,
  StageState,
} from '../types/mobda3';

const PROJECTS_KEY = 'mobda3_projects_v1';
const SETTINGS_KEY = 'mobda3_settings_v1';
const THEME_KEY = 'mobda3_theme_v1';
const SUB_BANNER_KEY = 'mobda3_sub_dismissed_v1';
const ONBOARDING_KEY = 'mobda3_onboarding_done_v1';

const DB_NAME = 'mobda3-media-db';
const DB_VERSION = 1;

export function makeEmptyStages(): Record<StageId, StageState> {
  return {
    reference: { status: 'idle', log: [] },
    script: { status: 'idle', log: [] },
    voice: { status: 'idle', log: [] },
    timing: { status: 'idle', log: [] },
    storyboard: { status: 'idle', log: [] },
    render: { status: 'idle', log: [] },
  };
}

export function createNewProject(params: {
  topic: string;
  mode: 'title' | 'ref';
  seconds: number;
  notes: string;
  refs: ReferenceInput[];
  refNotes: string;
  refLang: 'ar' | 'en';
  voiceProvider: 'gemini' | 'uploaded';
  voiceName: AppSettings['voice']['voiceName'];
  defaultYoutube: AppSettings['youtube'];
}): Project {
  const now = new Date().toISOString();
  const id = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanTopic = params.topic.trim() || 'فيديو علمي جديد';

  return {
    id,
    topic: cleanTopic,
    title: cleanTopic,
    mode: params.mode,
    seconds: params.seconds,
    notes: params.notes.trim(),
    refs: params.refs,
    refNotes: params.refNotes.trim(),
    refLang: params.refLang,
    voiceProvider: params.voiceProvider,
    voiceName: params.voiceName,
    uploadedAudio: params.voiceProvider === 'uploaded',
    stages: makeEmptyStages(),
    publish: {
      status: 'idle',
      title: cleanTopic,
      description: '',
      privacy: params.defaultYoutube.privacy,
      tags: params.defaultYoutube.tags,
      shortsTag: params.defaultYoutube.shortsTag,
      aiDisclosure: params.defaultYoutube.aiDisclosure,
      log: [],
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjects(projects: Project[]): void {
  try {
    // Strip heavy frame dataUrls only if storage quota is tight
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    try {
      const trimmed = projects.map((p) => ({
        ...p,
        refs: (p.refs || []).map((r) => ({ ...r, frames: r.frames?.slice(0, 2) })),
      }));
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore quota overflow
    }
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      agent: { ...DEFAULT_SETTINGS.agent, ...(parsed.agent || {}) },
      transcription: { ...DEFAULT_SETTINGS.transcription, ...(parsed.transcription || {}) },
      higgsfield: { ...DEFAULT_SETTINGS.higgsfield, ...(parsed.higgsfield || {}) },
      voice: { ...DEFAULT_SETTINGS.voice, ...(parsed.voice || {}) },
      style: { ...DEFAULT_SETTINGS.style, ...(parsed.style || {}) },
      look: {
        ...DEFAULT_SETTINGS.look,
        ...(parsed.look || {}),
        palette: {
          ...DEFAULT_SETTINGS.look.palette,
          ...(parsed.look?.palette || {}),
        },
      },
      approvals: { ...DEFAULT_SETTINGS.approvals, ...(parsed.approvals || {}) },
      youtube: { ...DEFAULT_SETTINGS.youtube, ...(parsed.youtube || {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadTheme(): 'dark' | 'light' {
  const v = localStorage.getItem(THEME_KEY);
  return v === 'dark' ? 'dark' : 'light';
}

export function saveTheme(theme: 'dark' | 'light'): void {
  localStorage.setItem(THEME_KEY, theme);
}

export function loadSubscribeDismissed(): boolean {
  return localStorage.getItem(SUB_BANNER_KEY) === '1';
}

export function saveSubscribeDismissed(dismissed: boolean): void {
  localStorage.setItem(SUB_BANNER_KEY, dismissed ? '1' : '0');
}

export function loadOnboardingDone(): boolean {
  return localStorage.getItem(ONBOARDING_KEY) === '1';
}

export function saveOnboardingDone(done: boolean): void {
  localStorage.setItem(ONBOARDING_KEY, done ? '1' : '0');
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
      if (!db.objectStoreNames.contains('video')) db.createObjectStore('video');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putMedia(storeName: 'audio' | 'video', key: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(blob, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function getMedia(storeName: 'audio' | 'video', key: string): Promise<Blob | null> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as Blob) || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export const saveAudioBlob = (projectId: string, blob: Blob) => putMedia('audio', projectId, blob);
export const getAudioBlob = (projectId: string) => getMedia('audio', projectId);
export const saveVideoBlob = (projectId: string, blob: Blob) => putMedia('video', projectId, blob);
export const getVideoBlob = (projectId: string) => getMedia('video', projectId);

export async function deleteProjectMedia(projectId: string): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve) => {
    const tx = db.transaction(['audio', 'video'], 'readwrite');
    tx.objectStore('audio').delete(projectId);
    tx.objectStore('video').delete(projectId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const binStr = atob(base64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
