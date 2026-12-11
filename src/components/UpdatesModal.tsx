import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FolderGit2,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { UpdateCheckResult, UpdateStatusResponse } from '../types/mobda3';

interface UpdatesModalProps {
  open: boolean;
  onClose: () => void;
  onVersionChanged?: (version: string) => void;
}

type ModalTab = 'updates' | 'source' | 'file';

export function UpdatesModal({ open, onClose, onVersionChanged }: UpdatesModalProps) {
  const [tab, setTab] = useState<ModalTab>('updates');
  const [status, setStatus] = useState<UpdateStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; msg: string } | null>(null);

  // Source form
  const [repoInput, setRepoInput] = useState('mohamedhassaneg096-creator/mohammed');
  const [branchInput, setBranchInput] = useState('main');

  // File update form
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [newVersion, setNewVersion] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/updates/status');
      if (resp.ok) {
        const data = (await resp.json()) as UpdateStatusResponse;
        setStatus(data);
        setRepoInput(data.source.repo);
        setBranchInput(data.source.branch);
        onVersionChanged?.(data.currentVersion);
      }
    } catch {
      // ignore initial load error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setBanner(null);
      void loadStatus();
    }
  }, [open]);

  if (!open) return null;

  const handleCheckUpdates = async () => {
    setChecking(true);
    setBanner(null);
    setCheckResult(null);
    try {
      const resp = await fetch('/api/updates/check', { method: 'POST' });
      const data = (await resp.json()) as UpdateCheckResult;
      setCheckResult(data);
      if (!data.ok && data.error) {
        setBanner({ ok: false, msg: data.error });
      }
    } catch (err) {
      setBanner({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر فحص التحديثات',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleCreateBackup = async () => {
    setActionBusy('backup');
    setBanner(null);
    try {
      const resp = await fetch('/api/updates/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: status?.currentVersion || '1.4.3',
          note: 'نسخة احتياطية محفوظة يدوياً',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'فشل حفظ النسخة الاحتياطية');
      setStatus(data.status);
      setBanner({
        ok: true,
        msg: `تم حفظ نسخة احتياطية للإصدار ${data.backup.version} (${data.backup.fileCount} ملف).`,
      });
    } catch (err) {
      setBanner({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر حفظ النسخة الاحتياطية',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleInstallFromGithub = async () => {
    setActionBusy('install-gh');
    setBanner(null);
    try {
      const resp = await fetch('/api/updates/install-github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetVersion: checkResult?.latestVersion }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'فشل تثبيت التحديث من GitHub');
      setStatus(data.status);
      onVersionChanged?.(data.appliedVersion);
      setBanner({
        ok: true,
        msg: `تم التحديث إلى ${data.appliedVersion} (${data.updatedFiles} ملف) وحفظ الإصدار السابق في النسخ الاحتياطية.`,
      });
    } catch (err) {
      setBanner({
        ok: false,
        msg: err instanceof Error ? err.message : 'فشل تثبيت التحديث',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleRestore = async (backupId: string, version: string) => {
    setActionBusy(`restore-${backupId}`);
    setBanner(null);
    try {
      const resp = await fetch('/api/updates/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backupId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'فشل التراجع للإصدار السابق');
      setStatus(data.status);
      onVersionChanged?.(data.restoredVersion);
      setBanner({
        ok: true,
        msg: `تم التراجع إلى الإصدار ${version} واستعادة ${data.fileCount} ملف بنجاح.`,
      });
    } catch (err) {
      setBanner({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر الاسترجاع',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleDeleteBackup = async (backupId: string) => {
    setActionBusy(`del-${backupId}`);
    setBanner(null);
    try {
      const resp = await fetch(`/api/updates/backup/${encodeURIComponent(backupId)}`, {
        method: 'DELETE',
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'فشل حذف النسخة الاحتياطية');
      setStatus(data);
      setBanner({ ok: true, msg: 'تم حذف النسخة الاحتياطية نهائياً.' });
    } catch (err) {
      setBanner({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر الحذف',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleSaveSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy('source');
    setBanner(null);
    try {
      const resp = await fetch('/api/updates/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: repoInput, branch: branchInput }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'تعذر حفظ المصدر');
      setStatus(data);
      setBanner({ ok: true, msg: 'تم حفظ مصدر التحديثات بنجاح.' });
    } catch (err) {
      setBanner({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر حفظ المصدر',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleUploadUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zipFile) {
      setBanner({ ok: false, msg: 'اختر ملف التحديث بصيغة ZIP أولاً.' });
      return;
    }
    setActionBusy('upload');
    setBanner(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const s = String(reader.result || '');
          const idx = s.indexOf(',');
          resolve(idx >= 0 ? s.slice(idx + 1) : s);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(zipFile);
      });

      const resp = await fetch('/api/updates/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zipBase64: base64,
          version: newVersion.trim() || '1.4.4',
          note: updateNote.trim() || `نسخة تلقائية قبل تحديث ${zipFile.name}`,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'فشل تطبيق ملف التحديث');
      setStatus(data.status);
      onVersionChanged?.(data.appliedVersion);
      setZipFile(null);
      setNewVersion('');
      setUpdateNote('');
      setTab('updates');
      setBanner({
        ok: true,
        msg: `تم تطبيق التحديث (${data.appliedVersion}) على ${data.updatedFiles} ملف، وحفظ الإصدار السابق في النسخ الاحتياطية.`,
      });
    } catch (err) {
      setBanner({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر تطبيق ملف التحديث',
      });
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="التحديثات وإدارة الإصدار"
    >
      <div className="flex max-h-[90vh] w-full max-w-[780px] flex-col overflow-hidden rounded-[16px] border border-[#E2E7EC] bg-white shadow-2xl dark:border-slate-700/80 dark:bg-[#11161D]">
        {/* Header matching screenshot */}
        <div className="flex items-center justify-between border-b border-[#E2E7EC] px-5 py-4 dark:border-slate-800">
          <h2 className="text-[19px] font-bold text-[#101820] dark:text-[#F4F7FA]">
            التحديثات وإدارة الإصدار
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1.5 text-[#7B8794] transition-colors hover:bg-[#F4F6F8] hover:text-[#101820] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Segmented 3-Tab Switcher */}
        <div className="flex items-center justify-start border-b border-[#E2E7EC] px-5 py-3 dark:border-slate-800">
          <div className="inline-flex items-center gap-1 rounded-[12px] border border-[#E2E7EC] bg-[#F4F6F8] p-1 dark:border-slate-800 dark:bg-[#0B0F14]">
            <button
              type="button"
              onClick={() => setTab('updates')}
              className={`rounded-[9px] px-4 py-1.5 text-[13.5px] font-semibold transition-colors ${
                tab === 'updates'
                  ? 'bg-[#6095FF] text-white shadow-xs'
                  : 'text-[#4A5562] hover:text-[#101820] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              التحديثات
            </button>
            <button
              type="button"
              onClick={() => setTab('source')}
              className={`rounded-[9px] px-4 py-1.5 text-[13.5px] font-semibold transition-colors ${
                tab === 'source'
                  ? 'bg-[#6095FF] text-white shadow-xs'
                  : 'text-[#4A5562] hover:text-[#101820] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              المصدر
            </button>
            <button
              type="button"
              onClick={() => setTab('file')}
              className={`rounded-[9px] px-4 py-1.5 text-[13.5px] font-semibold transition-colors ${
                tab === 'file'
                  ? 'bg-[#6095FF] text-white shadow-xs'
                  : 'text-[#4A5562] hover:text-[#101820] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              تحديث من ملف
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {banner && (
            <div
              className={`mb-4 flex items-center gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[13.5px] ${
                banner.ok
                  ? 'border-[#BFE6D4] bg-[#E6F6EF] text-[#0E6B47] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'border-[#F3C4C4] bg-[#FDECEC] text-[#9B2121] dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
              }`}
            >
              {banner.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{banner.msg}</span>
            </div>
          )}

          {/* TAB 1: UPDATES & BACKUPS */}
          {tab === 'updates' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[16px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                    الإصدار المثبت حالياً:{' '}
                    <span className="font-mono tabular-nums" dir="ltr">
                      {status?.currentVersion || '1.4.3'}
                    </span>
                  </div>
                  <div className="mt-1 text-[13px] text-[#7B8794] dark:text-slate-400">
                    المصدر:{' '}
                    <span className="font-mono" dir="ltr">
                      {status?.source.repo || 'mohamedhassaneg096-creator/mohammed'} (
                      {status?.source.branch || 'main'})
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCreateBackup}
                    disabled={actionBusy === 'backup'}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#101820] hover:bg-[#F7F9FA] disabled:opacity-50 dark:border-slate-700 dark:bg-[#19202A] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {actionBusy === 'backup' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Archive className="h-4 w-4 text-[#1B9DB5]" />
                    )}
                    <span>حفظ نسخة احتياطية الآن</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCheckUpdates}
                    disabled={checking}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#78A6FF] px-4 py-2 text-[13.5px] font-bold text-[#0C1014] transition-colors hover:bg-[#6095FF] disabled:opacity-60"
                  >
                    {checking ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    <span>{checking ? 'جارٍ الفحص...' : 'فحص التحديثات'}</span>
                  </button>
                </div>
              </div>

              {/* Remote check details */}
              {checkResult?.ok && (
                <div className="rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#171D26]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-[#101820] dark:text-white">
                        آخر نسخة على المصدر:{' '}
                        <span className="font-mono text-[#1B9DB5]" dir="ltr">
                          {checkResult.latestVersion}
                        </span>
                      </div>
                      {checkResult.commitMessage && (
                        <p className="mt-1 text-xs text-[#4A5562] dark:text-slate-400">
                          {checkResult.commitMessage}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleInstallFromGithub}
                      disabled={actionBusy === 'install-gh'}
                      className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#F56A00] px-4 py-2 text-xs font-bold text-white hover:bg-[#D95E00] disabled:opacity-50"
                    >
                      {actionBusy === 'install-gh' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>تحديث مع حفظ النسخة الحالية</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Backups section */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[14.5px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                    النسخ الاحتياطية والاسترجاع (تبقى محفوظة حتى تحذفها يدوياً)
                  </h3>
                  <span className="rounded-full bg-[#F4F6F8] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#4A5562] dark:bg-slate-800 dark:text-slate-300">
                    {status?.backups.length || 0} نسخة
                  </span>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-10 text-sm text-[#7B8794]">
                    <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                    <span>جارٍ تحميل سجل الإصدارات...</span>
                  </div>
                ) : !status?.backups.length ? (
                  <div className="rounded-[12px] border border-dashed border-[#D3DAE1] bg-[#F7F9FA] px-5 py-8 text-center dark:border-slate-800 dark:bg-[#171D26]">
                    <History className="mx-auto mb-2 h-8 w-8 text-[#7B8794]" />
                    <p className="text-sm font-medium text-[#4A5562] dark:text-slate-300">
                      لا توجد نسخ احتياطية محفوظة بعد.
                    </p>
                    <p className="mt-1 text-xs text-[#7B8794] dark:text-slate-400">
                      اضغط «حفظ نسخة احتياطية الآن» أو عند تطبيق أي تحديث سيتم حفظ إصدارك القديم تلقائياً ولن يُحذف إلا إذا حذفته بنفسك.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {status.backups.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] px-4 py-3 dark:border-slate-800 dark:bg-[#171D26]"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-[15px] font-bold text-[#101820] dark:text-white">
                            <span>الإصدار {b.version}</span>
                            {b.note && (
                              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#4A5562] dark:bg-slate-800 dark:text-slate-300">
                                {b.note}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[12.5px] tabular-nums text-[#7B8794] dark:text-slate-400">
                            <span dir="ltr">{b.displayTime}</span> • {b.fileCount} ملف محفوظ
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestore(b.id, b.version)}
                            disabled={actionBusy !== null}
                            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#D3DAE1] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#101820] transition-colors hover:border-[#F56A00] hover:text-[#F56A00] disabled:opacity-50 dark:border-slate-700 dark:bg-[#222933] dark:text-slate-100 dark:hover:border-[#6095FF]"
                          >
                            {actionBusy === `restore-${b.id}` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                            <span>التراجع للإصدار السابق</span>
                          </button>

                          <a
                            href={`/api/updates/backup/${encodeURIComponent(b.id)}/download`}
                            title="تنزيل نسخة ZIP"
                            aria-label="تنزيل نسخة ZIP"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-[#D3DAE1] bg-white text-[#4A5562] transition-colors hover:border-[#1B9DB5] hover:text-[#1B9DB5] dark:border-slate-700 dark:bg-[#222933] dark:text-slate-300"
                          >
                            <Download className="h-4 w-4" />
                          </a>

                          <button
                            type="button"
                            onClick={() => handleDeleteBackup(b.id)}
                            disabled={actionBusy !== null}
                            title="حذف هذه النسخة نهائياً"
                            aria-label="حذف هذه النسخة نهائياً"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-[#D3DAE1] bg-white text-[#7B8794] transition-colors hover:border-red-500/60 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50 dark:border-slate-700 dark:bg-[#222933] dark:text-slate-400"
                          >
                            {actionBusy === `del-${b.id}` ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SOURCE */}
          {tab === 'source' && (
            <form onSubmit={handleSaveSource} className="space-y-4">
              <div className="flex items-center gap-2 text-sm text-[#4A5562] dark:text-slate-400">
                <FolderGit2 className="h-4 w-4 text-[#6095FF]" />
                <span>حدد مستودع GitHub الذي يجلب منه مبدع التحديثات المستقبلية:</span>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                  المستودع (owner/repo)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="mohamedhassaneg096-creator/mohammed"
                  className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2.5 font-mono text-sm text-[#101820] focus:border-[#6095FF] focus:outline-none dark:border-slate-700 dark:bg-[#171D26] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                  الفرع (Branch)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={branchInput}
                  onChange={(e) => setBranchInput(e.target.value)}
                  placeholder="main"
                  className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2.5 font-mono text-sm text-[#101820] focus:border-[#6095FF] focus:outline-none dark:border-slate-700 dark:bg-[#171D26] dark:text-white"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={actionBusy === 'source'}
                  className="inline-flex items-center gap-2 rounded-[10px] bg-[#6095FF] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#4b82f0] disabled:opacity-50"
                >
                  {actionBusy === 'source' && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>حفظ المصدر</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: UPDATE FROM FILE */}
          {tab === 'file' && (
            <form onSubmit={handleUploadUpdate} className="space-y-4">
              <p className="text-sm text-[#4A5562] dark:text-slate-400">
                ارفع ملف التحديث بصيغة <code dir="ltr">.zip</code> وسيحفظ مبدع نسختك الحالية تلقائياً في سجل الإصدارات قبل تطبيق الملفات الجديدة حتى تتمكن من الرجوع إليها في أي وقت.
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                    رقم الإصدار الجديد
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={newVersion}
                    onChange={(e) => setNewVersion(e.target.value)}
                    placeholder="1.4.4"
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2 font-mono text-sm text-[#101820] dark:border-slate-700 dark:bg-[#171D26] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                    ملاحظة للنسخة الاحتياطية (اختياري)
                  </label>
                  <input
                    type="text"
                    value={updateNote}
                    onChange={(e) => setUpdateNote(e.target.value)}
                    placeholder="مثال: قبل إضافة الميزة الجديدة"
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#171D26] dark:text-white"
                  />
                </div>
              </div>

              <div
                onClick={() => fileRef.current?.click()}
                className="flex cursor-pointer flex-col items-center justify-center rounded-[12px] border-[1.5px] border-dashed border-[#D3DAE1] bg-[#F7F9FA] px-4 py-8 text-center transition-colors hover:border-[#6095FF] dark:border-slate-700 dark:bg-[#171D26]"
              >
                <Upload className="mb-2 h-7 w-7 text-[#6095FF]" />
                <p className="text-sm font-semibold text-[#101820] dark:text-white">
                  {zipFile ? zipFile.name : 'اضغط لاختيار ملف التحديث (.zip)'}
                </p>
                <p className="mt-1 text-xs text-[#7B8794] dark:text-slate-400">
                  يُحدّث ملفات التطبيق بأمان دون المساس بملفات البيئة أو النسخ الاحتياطية السابقة
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={(e) => setZipFile(e.target.files?.[0] || null)}
                />
              </div>

              <button
                type="submit"
                disabled={actionBusy === 'upload' || !zipFile}
                className="inline-flex items-center gap-2 rounded-[10px] bg-[#F56A00] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#D95E00] disabled:opacity-50"
              >
                {actionBusy === 'upload' && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>تثبيت التحديث وحفظ الإصدار السابق</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
