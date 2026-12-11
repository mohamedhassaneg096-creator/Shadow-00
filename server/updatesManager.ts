import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import type {
  UpdateBackupItem,
  UpdateCheckResult,
  UpdateSourceConfig,
  UpdateStatusResponse,
} from '../src/types/mobda3';

const ROOT_DIR = path.resolve(process.cwd());
const UPDATES_DIR = path.resolve(ROOT_DIR, '.mobda3-updates');
const BACKUPS_DIR = path.resolve(UPDATES_DIR, 'backups');
const STATE_FILE = path.resolve(UPDATES_DIR, 'state.json');

const ALLOWED_ROOT_DIRS = new Set(['src', 'server']);
const ALLOWED_ROOT_FILES = new Set([
  'server.ts',
  'index.html',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'metadata.json',
]);

interface StoredUpdateState {
  currentVersion: string;
  source: UpdateSourceConfig;
  backups: UpdateBackupItem[];
}

function formatDisplayTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function isAllowedRelativePath(rel: string): boolean {
  if (!rel || rel.includes('\0') || rel.includes('\\') || rel.startsWith('/')) {
    return false;
  }
  const normalized = path.posix.normalize(rel);
  if (normalized === '.' || normalized.startsWith('..') || normalized.startsWith('/')) {
    return false;
  }
  if (normalized.startsWith('.env') || normalized.startsWith('.mobda3-updates') || normalized.startsWith('node_modules')) {
    return false;
  }
  const firstSegment = normalized.split('/')[0];
  if (ALLOWED_ROOT_DIRS.has(firstSegment)) return true;
  if (!normalized.includes('/') && ALLOWED_ROOT_FILES.has(normalized)) return true;
  return false;
}

function resolveInsideWorkspace(rel: string): string {
  if (!isAllowedRelativePath(rel)) {
    throw new Error(`مسار ملف غير مسموح به: ${rel}`);
  }
  const abs = path.resolve(ROOT_DIR, rel);
  if (!abs.startsWith(ROOT_DIR + path.sep)) {
    throw new Error(`محاولة وصول خارج مجلد المشروع: ${rel}`);
  }
  return abs;
}

function resolveInsideBackups(backupId: string): string {
  if (!/^[a-zA-Z0-9._-]{3,80}$/.test(backupId)) {
    throw new Error('معرّف النسخة الاحتياطية غير صالح.');
  }
  const abs = path.resolve(BACKUPS_DIR, `${backupId}.zip`);
  if (!abs.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('مسار النسخة الاحتياطية غير صالح.');
  }
  return abs;
}

export function validateGithubSource(repo: string, branch: string): UpdateSourceConfig {
  const cleanRepo = String(repo || '').trim();
  const cleanBranch = String(branch || '').trim() || 'main';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
    throw new Error('صيغة المصدر يجب أن تكون owner/repo (مثال: mohamedhassaneg096-creator/mohammed).');
  }
  if (!/^[A-Za-z0-9._-]+$/.test(cleanBranch)) {
    throw new Error('اسم الفرع (Branch) غير صالح.');
  }
  return { repo: cleanRepo, branch: cleanBranch };
}

function ensureStorage(): void {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

function readState(): StoredUpdateState {
  ensureStorage();
  if (!fs.existsSync(STATE_FILE)) {
    const initial: StoredUpdateState = {
      currentVersion: '1.4.3',
      source: {
        repo: 'mohamedhassaneg096-creator/mohammed',
        branch: 'main',
      },
      backups: [],
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredUpdateState>;
    return {
      currentVersion: parsed.currentVersion || '1.4.3',
      source: parsed.source?.repo
        ? parsed.source
        : { repo: 'mohamedhassaneg096-creator/mohammed', branch: 'main' },
      backups: Array.isArray(parsed.backups) ? parsed.backups : [],
    };
  } catch {
    return {
      currentVersion: '1.4.3',
      source: { repo: 'mohamedhassaneg096-creator/mohammed', branch: 'main' },
      backups: [],
    };
  }
}

function writeState(state: StoredUpdateState): void {
  ensureStorage();
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

function collectWorkspaceFiles(): string[] {
  const results: string[] = [];

  for (const file of ALLOWED_ROOT_FILES) {
    const abs = path.resolve(ROOT_DIR, file);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      results.push(file);
    }
  }

  const walk = (relDir: string) => {
    const absDir = path.resolve(ROOT_DIR, relDir);
    if (!fs.existsSync(absDir)) return;
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const ent of entries) {
      const rel = `${relDir}/${ent.name}`;
      if (ent.isDirectory()) {
        walk(rel);
      } else if (ent.isFile() && isAllowedRelativePath(rel)) {
        results.push(rel);
      }
    }
  };

  for (const dir of ALLOWED_ROOT_DIRS) {
    walk(dir);
  }

  return results;
}

export function getUpdateStatus(): UpdateStatusResponse {
  const st = readState();
  // Filter only backups whose zip still exists on disk; never auto-delete old versions
  const validBackups = st.backups.filter((b) => {
    try {
      return fs.existsSync(resolveInsideBackups(b.id));
    } catch {
      return false;
    }
  });
  if (validBackups.length !== st.backups.length) {
    writeState({ ...st, backups: validBackups });
  }
  return {
    currentVersion: st.currentVersion,
    source: st.source,
    backups: validBackups,
  };
}

export function setUpdateSource(repo: string, branch: string): UpdateStatusResponse {
  const clean = validateGithubSource(repo, branch);
  const st = readState();
  const next: StoredUpdateState = { ...st, source: clean };
  writeState(next);
  return getUpdateStatus();
}

export async function createBackupSnapshot(
  versionOverride?: string,
  note?: string
): Promise<{ backup: UpdateBackupItem; status: UpdateStatusResponse }> {
  const st = readState();
  const now = new Date();
  const version = (versionOverride || st.currentVersion || '1.4.3').trim().slice(0, 32);
  const backupId = `bk_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`;
  const zipPath = resolveInsideBackups(backupId);

  const files = collectWorkspaceFiles();
  const zip = new JSZip();
  for (const rel of files) {
    const abs = resolveInsideWorkspace(rel);
    zip.file(rel, fs.readFileSync(abs));
  }

  const zipBuf = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  fs.writeFileSync(zipPath, zipBuf);

  const backup: UpdateBackupItem = {
    id: backupId,
    version,
    createdAt: now.toISOString(),
    displayTime: formatDisplayTime(now),
    fileCount: files.length,
    sizeBytes: zipBuf.length,
    note,
  };

  // Prepend new backup and preserve ALL previous backups until user explicitly deletes them
  const next: StoredUpdateState = {
    ...st,
    backups: [backup, ...st.backups],
  };
  writeState(next);
  return { backup, status: getUpdateStatus() };
}

export async function restoreBackup(backupId: string): Promise<{
  restoredVersion: string;
  fileCount: number;
  status: UpdateStatusResponse;
}> {
  const st = readState();
  const targetMeta = st.backups.find((b) => b.id === backupId);
  if (!targetMeta) {
    throw new Error('النسخة الاحتياطية المطلوبة غير موجودة.');
  }

  const zipPath = resolveInsideBackups(backupId);
  if (!fs.existsSync(zipPath)) {
    throw new Error('ملف النسخة الاحتياطية غير موجود على القرص.');
  }

  const zipBuf = fs.readFileSync(zipPath);
  const zip = await JSZip.loadAsync(zipBuf);

  let restoredCount = 0;
  for (const [entryName, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const cleanRel = entryName.replace(/^\/+/, '');
    if (!isAllowedRelativePath(cleanRel)) continue;
    const destAbs = resolveInsideWorkspace(cleanRel);
    fs.mkdirSync(path.dirname(destAbs), { recursive: true });
    const content = await entry.async('nodebuffer');
    fs.writeFileSync(destAbs, content);
    restoredCount++;
  }

  const next: StoredUpdateState = {
    ...st,
    currentVersion: targetMeta.version,
  };
  writeState(next);

  return {
    restoredVersion: targetMeta.version,
    fileCount: restoredCount,
    status: getUpdateStatus(),
  };
}

export function deleteBackup(backupId: string): UpdateStatusResponse {
  const st = readState();
  const zipPath = resolveInsideBackups(backupId);
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }
  const next: StoredUpdateState = {
    ...st,
    backups: st.backups.filter((b) => b.id !== backupId),
  };
  writeState(next);
  return getUpdateStatus();
}

export function getBackupArchivePath(backupId: string): { path: string; filename: string } {
  const st = readState();
  const item = st.backups.find((b) => b.id === backupId);
  if (!item) throw new Error('النسخة غير موجودة.');
  const abs = resolveInsideBackups(backupId);
  if (!fs.existsSync(abs)) throw new Error('ملف النسخة غير موجود.');
  return {
    path: abs,
    filename: `mobda3-backup-v${item.version.replace(/[^a-zA-Z0-9._-]/g, '_')}.zip`,
  };
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const st = readState();
  const { repo, branch } = validateGithubSource(st.source.repo, st.source.branch);

  try {
    const commitResp = await fetch(
      `https://api.github.com/repos/${repo}/commits/${branch}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'mobda3-studio-updater',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!commitResp.ok) {
      return {
        ok: false,
        currentVersion: st.currentVersion,
        updateAvailable: false,
        source: st.source,
        error:
          commitResp.status === 404
            ? `لم يتم العثور على المستودع أو الفرع (${repo} / ${branch}) على GitHub.`
            : `استجاب GitHub بالرمز ${commitResp.status}.`,
      };
    }

    const commitData = (await commitResp.json()) as {
      sha?: string;
      commit?: { message?: string; author?: { date?: string } };
    };

    // Optional release check
    let releaseVersion: string | undefined;
    try {
      const relResp = await fetch(
        `https://api.github.com/repos/${repo}/releases/latest`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'mobda3-studio-updater',
          },
          signal: AbortSignal.timeout(4000),
        }
      );
      if (relResp.ok) {
        const rel = (await relResp.json()) as { tag_name?: string };
        if (rel.tag_name) releaseVersion = rel.tag_name.replace(/^v/i, '');
      }
    } catch {
      // Ignore missing releases
    }

    const latestVersion = releaseVersion || (commitData.sha ? `${st.currentVersion}+${commitData.sha.slice(0, 7)}` : st.currentVersion);
    const updateAvailable = Boolean(releaseVersion && releaseVersion !== st.currentVersion) || Boolean(commitData.sha);

    return {
      ok: true,
      currentVersion: st.currentVersion,
      latestVersion,
      latestCommitSha: commitData.sha?.slice(0, 7),
      commitMessage: commitData.commit?.message?.split('\n')[0] || '',
      publishedAt: commitData.commit?.author?.date,
      updateAvailable,
      source: st.source,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion: st.currentVersion,
      updateAvailable: false,
      source: st.source,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بـ GitHub.',
    };
  }
}

export async function applyUpdateFromZipBuffer(
  zipBuffer: Buffer,
  newVersion: string,
  note?: string
): Promise<{
  appliedVersion: string;
  updatedFiles: number;
  backupCreated: UpdateBackupItem;
  status: UpdateStatusResponse;
}> {
  const cleanVersion = newVersion.trim().slice(0, 32);
  if (!cleanVersion) {
    throw new Error('يرجى تحديد رقم الإصدار الجديد.');
  }

  // 1. Always preserve the current version in backups before overwriting files
  const { backup } = await createBackupSnapshot(undefined, note || 'نسخة تلقائية قبل التحديث');

  const zip = await JSZip.loadAsync(zipBuffer);
  const fileEntries = Object.entries(zip.files).filter(([, e]) => !e.dir);

  // Detect single top-level wrapper folder (common in GitHub zip archives: repo-main/src/...)
  const topPrefixes = new Set(
    fileEntries.map(([name]) => name.replace(/^\/+/, '').split('/')[0]).filter(Boolean)
  );
  let stripPrefix = '';
  if (topPrefixes.size === 1) {
    const onlyTop = Array.from(topPrefixes)[0];
    if (!ALLOWED_ROOT_DIRS.has(onlyTop) && !ALLOWED_ROOT_FILES.has(onlyTop)) {
      stripPrefix = `${onlyTop}/`;
    }
  }

  let updatedFiles = 0;
  for (const [rawName, entry] of fileEntries) {
    let rel = rawName.replace(/^\/+/, '');
    if (stripPrefix && rel.startsWith(stripPrefix)) {
      rel = rel.slice(stripPrefix.length);
    }
    if (!isAllowedRelativePath(rel)) continue;
    const destAbs = resolveInsideWorkspace(rel);
    fs.mkdirSync(path.dirname(destAbs), { recursive: true });
    const content = await entry.async('nodebuffer');
    fs.writeFileSync(destAbs, content);
    updatedFiles++;
  }

  if (updatedFiles === 0) {
    throw new Error('لم يتم العثور على ملفات تطبيق صالحة داخل الحزمة المرفوعة.');
  }

  const st = readState();
  writeState({
    ...st,
    currentVersion: cleanVersion,
  });

  return {
    appliedVersion: cleanVersion,
    updatedFiles,
    backupCreated: backup,
    status: getUpdateStatus(),
  };
}

export async function applyUpdateFromGithub(targetVersion?: string): Promise<{
  appliedVersion: string;
  updatedFiles: number;
  backupCreated: UpdateBackupItem;
  status: UpdateStatusResponse;
}> {
  const st = readState();
  const { repo, branch } = validateGithubSource(st.source.repo, st.source.branch);
  const archiveUrl = `https://codeload.github.com/${repo}/zip/refs/heads/${branch}`;
  const resp = await fetch(archiveUrl, {
    headers: { 'User-Agent': 'mobda3-studio-updater' },
    signal: AbortSignal.timeout(25_000),
  });
  if (!resp.ok) {
    throw new Error(`تعذر تحميل حزمة التحديث من GitHub (${resp.status}).`);
  }
  const arr = await resp.arrayBuffer();
  const buf = Buffer.from(arr);
  const versionLabel = (targetVersion || `${st.currentVersion}-gh`).trim();
  return applyUpdateFromZipBuffer(buf, versionLabel, `نسخة تلقائية قبل التحديث من ${repo}`);
}
