import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Film,
  Loader2,
  Mic,
  PauseCircle,
  Play,
  RefreshCw,
  Share2,
  SkipForward,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { VOICE_OPTIONS } from '../data/defaultGuide';
import {
  buildReelComposition,
  resolveProjectPalette,
  STAGE_LABELS,
  STAGE_ORDER,
} from '../lib/pipelineRunner';
import { getAudioBlob, getVideoBlob, saveAudioBlob } from '../lib/storage';
import { readAudioDurationFromBlob } from '../lib/videoFrames';
import type {
  AppSettings,
  Project,
  StageId,
  StageStatus,
  StoryboardData,
  ViewStageId,
} from '../types/mobda3';
import { ReelPreviewPlayer } from './ReelPreviewPlayer';

interface ProjectWorkspaceProps {
  project: Project;
  settings: AppSettings;
  activeStage: ViewStageId;
  isPipelineRunning: boolean;
  scriptStreamText: string;
  renderProgress: { pct: number; currentSec: number; totalSec: number } | null;
  renderFrameUrl: string | null;
  onSelectStage: (stage: ViewStageId) => void;
  onUpdateProject: (updater: (prev: Project) => Project) => void;
  onRunFromStage: (stage: StageId, opts?: { singleStageOnly?: boolean }) => void;
  onApproveAndContinue: (stage: StageId) => void;
  onStopPipeline: () => void;
  onBackToProjects: () => void;
}

const ALL_STAGES: ViewStageId[] = [...STAGE_ORDER, 'publish'];

function StatusBadge({ status, skipped }: { status: StageStatus; skipped?: boolean }) {
  if (skipped) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-500/15 px-2 py-0.5 text-xs font-medium text-slate-400">
        <SkipForward className="h-3 w-3" />
        <span>تم التخطي</span>
      </span>
    );
  }
  switch (status) {
    case 'done':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="h-3 w-3" />
          <span>مكتمل</span>
        </span>
      );
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#1B9DB5]/15 px-2 py-0.5 text-xs font-medium text-[#1B9DB5]">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>قيد التنفيذ</span>
        </span>
      );
    case 'review':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#F56A00]/15 px-2 py-0.5 text-xs font-medium text-[#F56A00]">
          <PauseCircle className="h-3 w-3" />
          <span>للمراجعة</span>
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-400">
          <AlertCircle className="h-3 w-3" />
          <span>خطأ</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-500/10 px-2 py-0.5 text-xs font-medium text-slate-400">
          <Clock className="h-3 w-3" />
          <span>في الانتظار</span>
        </span>
      );
  }
}

export function ProjectWorkspace({
  project,
  settings,
  activeStage,
  isPipelineRunning,
  scriptStreamText,
  renderProgress,
  renderFrameUrl,
  onSelectStage,
  onUpdateProject,
  onRunFromStage,
  onApproveAndContinue,
  onStopPipeline,
  onBackToProjects,
}: ProjectWorkspaceProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  // Script local editing state
  const [titleDraft, setTitleDraft] = useState(project.script?.title || project.title || '');
  const [scriptDraft, setScriptDraft] = useState(project.script?.script || '');
  const [showSources, setShowSources] = useState(false);

  // Storyboard JSON editor
  const [showJsonEditor, setShowJsonEditor] = useState(false);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Publish state
  const [generatingMeta, setGeneratingMeta] = useState(false);
  const [publishErr, setPublishErr] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const audioInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitleDraft(project.script?.title || project.title || '');
    setScriptDraft(project.script?.script || '');
  }, [project.id, project.script?.title, project.script?.script, project.title]);

  useEffect(() => {
    if (project.storyboard) {
      setJsonDraft(JSON.stringify(project.storyboard, null, 2));
    }
  }, [project.storyboard]);

  // Load Audio Blob URL from IndexedDB
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    getAudioBlob(project.id).then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setAudioUrl(url);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [project.id, project.hasAudio, project.audioDuration]);

  // Load Video Blob URL from IndexedDB
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    getVideoBlob(project.id).then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setVideoUrl(url);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [project.id, project.hasVideo]);

  const composition = useMemo(
    () => buildReelComposition(project, settings),
    [project, settings]
  );

  const currentStageState =
    activeStage !== 'publish' ? project.stages[activeStage] : undefined;

  const scriptWordCount = useMemo(
    () =>
      scriptDraft
        .trim()
        .split(/\s+/)
        .filter(Boolean).length,
    [scriptDraft]
  );

  const estSeconds = Math.max(
    1,
    Math.round(scriptWordCount / (settings.style.wordsPerSecond || 2.35))
  );

  const handleSaveScriptEdits = (andContinue: boolean) => {
    onUpdateProject((prev) => ({
      ...prev,
      title: titleDraft.trim() || prev.title,
      script: {
        title: titleDraft.trim() || prev.title,
        script: scriptDraft.trim(),
        sources: prev.script?.sources || [],
        hook: prev.script?.hook,
      },
      updatedAt: new Date().toISOString(),
    }));
    if (andContinue) {
      onRunFromStage('voice');
    }
  };

  const handleUploadCustomAudio = async (file: File | null) => {
    if (!file) return;
    const dur = await readAudioDurationFromBlob(file);
    await saveAudioBlob(project.id, file);
    onUpdateProject((prev) => ({
      ...prev,
      voiceProvider: 'uploaded',
      uploadedAudio: true,
      hasAudio: true,
      audioDuration: dur,
      stages: {
        ...prev.stages,
        voice: {
          ...prev.stages.voice,
          status: 'done',
          error: undefined,
        },
      },
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleApplyJsonStoryboard = () => {
    setJsonError(null);
    try {
      const parsed = JSON.parse(jsonDraft) as StoryboardData;
      if (!Array.isArray(parsed.scenes)) {
        throw new Error('يجب أن يحتوي الملف على مصفوفة scenes.');
      }
      onUpdateProject((prev) => ({
        ...prev,
        storyboard: parsed,
        updatedAt: new Date().toISOString(),
      }));
      setShowJsonEditor(false);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'صيغة JSON غير صالحة.');
    }
  };

  const handleGeneratePublishMeta = async () => {
    setGeneratingMeta(true);
    setPublishErr(null);
    try {
      const resp = await fetch('/api/pipeline/publish-meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: project.topic,
          title: project.script?.title || project.title,
          script: project.script?.script || '',
          tags: project.publish.tags || settings.youtube.tags,
          shortsTag: project.publish.shortsTag,
          agentConfig: settings.agent,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'فشل توليد بيانات النشر');
      onUpdateProject((prev) => ({
        ...prev,
        publish: {
          ...prev.publish,
          title: data.title || prev.publish.title,
          description: data.description || prev.publish.description,
          tags: data.tags || prev.publish.tags,
        },
        updatedAt: new Date().toISOString(),
      }));
    } catch (err) {
      setPublishErr(err instanceof Error ? err.message : 'حدث خطأ غير متوقع.');
    } finally {
      setGeneratingMeta(false);
    }
  };

  const handleCopyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    });
  };

  const downloadVideoFile = async () => {
    const blob = await getVideoBlob(project.id);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.title || 'mobda3-reel').replace(/[^\w\u0600-\u06FF-]+/g, '_')}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadMetaJson = () => {
    const payload = JSON.stringify(
      {
        title: project.publish.title,
        description: project.publish.description,
        tags: project.publish.tags.split(',').map((t) => t.trim()).filter(Boolean),
        privacy: project.publish.privacy,
        aiDisclosure: project.publish.aiDisclosure,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'youtube-metadata.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const stagePalette = resolveProjectPalette(project, settings);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
      {/* Project Top Summary Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800/80 dark:bg-[#151C24]">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToProjects}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
              {project.title || project.topic}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              <span>{project.mode === 'ref' ? 'من ريفرنس' : 'من عنوان'}</span>
              <span>•</span>
              <span>{project.duration || project.seconds} ثانية</span>
              {project.words && (
                <>
                  <span>•</span>
                  <span>{project.words.length} كلمة</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isPipelineRunning ? (
            <button
              type="button"
              onClick={onStopPipeline}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-400 hover:bg-red-500/20"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>إيقاف التشغيل</span>
            </button>
          ) : (
            activeStage !== 'publish' && (
              <button
                type="button"
                onClick={() => onRunFromStage(activeStage)}
                className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#F56A00] px-4 py-2 text-sm font-semibold text-white hover:bg-[#e06000]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>تشغيل من هذه المرحلة</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Main RTL 2-column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[270px_1fr]">
        {/* Sticky 7-Stage Stepper Sidebar */}
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-3 lg:sticky lg:top-20 dark:border-slate-800/80 dark:bg-[#151C24]">
          <div className="space-y-1.5">
            {ALL_STAGES.map((sid, idx) => {
              const isSelected = activeStage === sid;
              const st =
                sid === 'publish'
                  ? project.stages.render?.status === 'done'
                    ? 'done'
                    : 'idle'
                  : project.stages[sid]?.status || 'idle';
              const skipped = sid !== 'publish' ? project.stages[sid]?.skipped : false;

              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => onSelectStage(sid)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-right transition-colors ${
                    isSelected
                      ? 'border-[#F56A00]/60 bg-[#F56A00]/10 text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                        isSelected
                          ? 'bg-[#F56A00] text-white'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold">{STAGE_LABELS[sid]}</span>
                  </div>
                  {sid !== 'publish' && <StatusBadge status={st} skipped={skipped} />}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Active Stage Content Panel */}
        <section className="space-y-5">
          {/* Review Gate Banner */}
          {currentStageState?.status === 'review' && activeStage !== 'publish' && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#F56A00]/50 bg-[#F56A00]/10 px-5 py-4">
              <div>
                <p className="text-sm font-bold text-[#F56A00]">
                  المرحلة جاهزة للمراجعة
                </p>
                <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">
                  يمكنك تعديل النتيجة أدناه أو الموافقة والانتقال تلقائياً للمرحلة التالية.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onApproveAndContinue(activeStage)}
                className="flex shrink-0 items-center gap-2 rounded-xl bg-[#F56A00] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#e06000]"
              >
                <Check className="h-4 w-4" />
                <span>اعتماد ومتابعة</span>
              </button>
            </div>
          )}

          {/* Error Banner */}
          {currentStageState?.status === 'error' && currentStageState.error && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-5 py-4">
              <div className="flex items-center gap-2.5 text-sm text-red-400">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span>{currentStageState.error}</span>
              </div>
              {activeStage !== 'publish' && (
                <button
                  type="button"
                  onClick={() => onRunFromStage(activeStage, { singleStageOnly: true })}
                  className="flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>إعادة المحاولة</span>
                </button>
              )}
            </div>
          )}

          {/* Stage 1: Reference */}
          {activeStage === 'reference' && (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
                  تحليل الريفرنس والأسلوب البصري
                </h2>
                <button
                  type="button"
                  disabled={isPipelineRunning}
                  onClick={() => onRunFromStage('reference', { singleStageOnly: true })}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>تحليل بالذكاء الاصطناعي</span>
                </button>
              </div>

              {project.reference?.items?.some((it) => it.frames.length > 0) && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    لقطات مستخرجة من الريفرنس
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {project.reference.items
                      .flatMap((it) => it.frames)
                      .slice(0, 8)
                      .map((f, idx) => (
                        <div
                          key={idx}
                          className="overflow-hidden rounded-xl border border-slate-200 bg-black dark:border-slate-800"
                        >
                          <img
                            src={f.dataUrl}
                            alt={`لقطة ${idx + 1}`}
                            className="aspect-[9/16] w-full object-cover"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {project.reference?.brief ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                    <p className="text-xs font-semibold text-[#F56A00]">الملخص الإخراجي</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                      {project.reference.brief.summary}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                      <p className="text-xs font-semibold text-[#1B9DB5]">أسلوب الخطّاف</p>
                      <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                        {project.reference.brief.hookStyle}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                      <p className="text-xs font-semibold text-[#1B9DB5]">الإيقاع والحركة</p>
                      <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                        {project.reference.brief.pacing}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                      <p className="mb-2 text-xs font-semibold text-emerald-400">نقاط يجب تطبيقها</p>
                      <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        {project.reference.brief.doThis.map((item, i) => (
                          <li key={i}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
                      <p className="mb-2 text-xs font-semibold text-red-400">أخطاء يجب تجنبها</p>
                      <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        {project.reference.brief.avoid.map((item, i) => (
                          <li key={i}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      لوحة الألوان المستخلصة
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(project.reference.brief.palette).map(([k, hex]) => (
                        <div
                          key={k}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0C1014]"
                        >
                          <span
                            className="h-4 w-4 rounded border border-white/20"
                            style={{ backgroundColor: hex }}
                          />
                          <span className="font-mono text-xs text-slate-500" dir="ltr">
                            {k}: {hex}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {project.stages.reference?.skipped
                    ? 'تم تخطي هذه المرحلة لأن المشروع أُنشئ من عنوان مباشر بدون مراجع.'
                    : 'لم يتم تشغيل تحليل الريفرنس بعد.'}
                </p>
              )}
            </div>
          )}

          {/* Stage 2: Script */}
          {activeStage === 'script' && (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
                  كتابة وتحرير السكريبت
                </h2>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium tabular-nums text-slate-600 dark:border-slate-800 dark:bg-[#0C1014] dark:text-slate-300">
                    {scriptWordCount} كلمة • ~{estSeconds} ثانية
                  </span>
                  <button
                    type="button"
                    disabled={isPipelineRunning}
                    onClick={() => onRunFromStage('script', { singleStageOnly: true })}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#F56A00]" />
                    <span>إعادة التوليد</span>
                  </button>
                </div>
              </div>

              {project.stages.script?.status === 'running' && scriptStreamText && (
                <div className="rounded-xl border border-[#1B9DB5]/40 bg-[#1B9DB5]/10 p-4">
                  <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#1B9DB5]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>يكتب الذكاء الاصطناعي السكريبت مباشرة...</span>
                  </p>
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {scriptStreamText}
                  </pre>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  عنوان الفيديو
                </label>
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  نص السكريبت (كل سطر فكرة قصيرة)
                </label>
                <textarea
                  rows={12}
                  value={scriptDraft}
                  onChange={(e) => setScriptDraft(e.target.value)}
                  placeholder="سيظهر السكريبت هنا أو يمكنك كتابته وتعديله مباشرة..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-4 text-base leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-[#0C1014] dark:text-[#F4F7FA]"
                />
              </div>

              {project.script?.sources && project.script.sources.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0C1014]">
                  <button
                    type="button"
                    onClick={() => setShowSources((s) => !s)}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <span>المصادر العلمية ({project.script.sources.length})</span>
                    {showSources ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showSources && (
                    <ul className="space-y-1 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                      {project.script.sources.map((src, i) => (
                        <li key={i}>• {src}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!scriptDraft.trim()}
                  onClick={() => handleSaveScriptEdits(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  حفظ التعديل
                </button>
                <button
                  type="button"
                  disabled={isPipelineRunning || !scriptDraft.trim()}
                  onClick={() => handleSaveScriptEdits(true)}
                  className="flex items-center gap-2 rounded-xl bg-[#F56A00] px-5 py-2 text-sm font-bold text-white hover:bg-[#e06000] disabled:opacity-50"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>حفظ وتوليد الصوت والمشاهد</span>
                </button>
              </div>
            </div>
          )}

          {/* Stage 3: Voice */}
          {activeStage === 'voice' && (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
              <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
                التعليق الصوتي
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    اختر صوت Gemini
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={project.voiceName}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          voiceProvider: 'gemini',
                          uploadedAudio: false,
                          voiceName: e.target.value as AppSettings['voice']['voiceName'],
                        }))
                      }
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isPipelineRunning}
                      onClick={() => onRunFromStage('voice', { singleStageOnly: true })}
                      className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B9DB5] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      <span>توليد الصوت</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    أو ارفع تسجيلك الصوتي الخاص
                  </label>
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 hover:border-[#F56A00] dark:border-slate-700 dark:bg-[#0C1014] dark:text-slate-200"
                  >
                    <Upload className="h-4 w-4 text-[#F56A00]" />
                    <span>رفع ملف صوتي (WAV / MP3 / M4A)</span>
                  </button>
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,video/*"
                    className="hidden"
                    onChange={(e) => handleUploadCustomAudio(e.target.files?.[0] || null)}
                  />
                </div>
              </div>

              {audioUrl ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                  <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>معاينة التعليق الصوتي</span>
                    {project.audioDuration && (
                      <span className="font-mono tabular-nums" dir="ltr">
                        {project.audioDuration}s
                      </span>
                    )}
                  </div>
                  <audio controls src={audioUrl} className="w-full" />
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  لم يتم توليد أو رفع ملف صوتي بعد.
                </p>
              )}
            </div>
          )}

          {/* Stage 4: Timing */}
          {activeStage === 'timing' && (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
                  توقيت الكلمات ومزامنة الصوت
                </h2>
                <div className="flex items-center gap-3">
                  {project.duration && (
                    <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium tabular-nums text-slate-600 dark:border-slate-800 dark:bg-[#0C1014] dark:text-slate-300">
                      {project.words?.length || 0} كلمة • {project.duration} ثانية •{' '}
                      {project.wps || settings.style.wordsPerSecond} كلمة/ث
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={isPipelineRunning}
                    onClick={() => onRunFromStage('timing', { singleStageOnly: true })}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>إعادة المزامنة</span>
                  </button>
                </div>
              </div>

              {project.words && project.words.length > 0 ? (
                <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                  {project.words.map((w, idx) => (
                    <span
                      key={idx}
                      title={`${w.s}s → ${w.e}s`}
                      className="inline-flex items-baseline gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-sm text-slate-800 dark:border-slate-800 dark:bg-[#151C24] dark:text-slate-200"
                    >
                      <span>{w.w}</span>
                      <span className="font-mono text-[10px] tabular-nums text-slate-400" dir="ltr">
                        {w.s.toFixed(1)}s
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  شغّل هذه المرحلة لاستخراج توقيت كل كلمة بدقة.
                </p>
              )}
            </div>
          )}

          {/* Stage 5: Storyboard */}
          {activeStage === 'storyboard' && (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
                  لوحة المشاهد والمعاينة التفاعلية 9:16
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowJsonEditor((v) => !v)}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {showJsonEditor ? 'إخفاء محرر JSON' : 'تعديل JSON المتقدم'}
                  </button>
                  <button
                    type="button"
                    disabled={isPipelineRunning}
                    onClick={() => onRunFromStage('storyboard', { singleStageOnly: true })}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>إعادة تصميم المشاهد</span>
                  </button>
                </div>
              </div>

              {project.storyboardWarnings && project.storyboardWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                  {project.storyboardWarnings.join(' • ')}
                </div>
              )}

              {composition ? (
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-[340px_1fr]">
                  <ReelPreviewPlayer composition={composition} audioUrl={audioUrl} />

                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                      قائمة المشاهد ({project.storyboard?.scenes.length})
                    </h3>
                    <div className="max-h-[540px] space-y-2.5 overflow-y-auto pl-1">
                      {project.storyboard?.scenes.map((sc, idx) => {
                        const wordAt = project.words?.[sc.at];
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-[#0C1014]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-[#F56A00]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#F56A00]">
                                  {sc.type}
                                </span>
                                <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                                  عند الكلمة «{wordAt?.w || sc.at}»
                                </span>
                              </div>
                              {sc.label && (
                                <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                                  {sc.label}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-slate-500" dir="ltr">
                              {wordAt ? `${wordAt.s.toFixed(1)}s` : `#${sc.at}`}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {showJsonEditor && (
                      <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0C1014]">
                        <textarea
                          rows={12}
                          dir="ltr"
                          value={jsonDraft}
                          onChange={(e) => setJsonDraft(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-200"
                        />
                        {jsonError && <p className="text-xs text-red-400">{jsonError}</p>}
                        <button
                          type="button"
                          onClick={handleApplyJsonStoryboard}
                          className="rounded-lg bg-[#1B9DB5] px-4 py-1.5 text-xs font-semibold text-white"
                        >
                          تطبيق التعديلات على المشاهد
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  أكمل مراحل الصوت والتوقيت ثم شغّل تصميم المشاهد لمعاينة الفيديو.
                </p>
              )}
            </div>
          )}

          {/* Stage 6: Render */}
          {activeStage === 'render' && (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
                  تصدير الفيديو النهائي 9:16
                </h2>
                <button
                  type="button"
                  disabled={isPipelineRunning || !composition}
                  onClick={() => onRunFromStage('render', { singleStageOnly: true })}
                  className="flex items-center gap-1.5 rounded-xl bg-[#F56A00] px-4 py-2 text-xs font-bold text-white hover:bg-[#e06000] disabled:opacity-50"
                >
                  <Film className="h-4 w-4" />
                  <span>{project.hasVideo ? 'إعادة الرندر' : 'ابدأ تصدير الفيديو'}</span>
                </button>
              </div>

              {renderProgress && (
                <div className="space-y-4 rounded-xl border border-[#1B9DB5]/40 bg-[#1B9DB5]/5 p-5">
                  <div className="flex items-center justify-between text-sm font-semibold text-[#1B9DB5]">
                    <span>جارٍ تسجيل الفيديو بالصوت...</span>
                    <span className="font-mono tabular-nums" dir="ltr">
                      {renderProgress.pct}% ({renderProgress.currentSec}s / {renderProgress.totalSec}s)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full bg-[#1B9DB5] transition-all duration-200"
                      style={{ width: `${renderProgress.pct}%` }}
                    />
                  </div>
                  {renderFrameUrl && (
                    <div className="flex justify-center pt-2">
                      <img
                        src={renderFrameUrl}
                        alt="معاينة الإطار الحالي"
                        className="h-72 rounded-xl border border-slate-700 object-contain shadow-lg"
                      />
                    </div>
                  )}
                </div>
              )}

              {!renderProgress && videoUrl ? (
                <div className="flex flex-col items-center gap-5">
                  <div
                    className="overflow-hidden rounded-2xl border border-slate-700 shadow-2xl"
                    style={{ backgroundColor: stagePalette.bg }}
                  >
                    <video
                      controls
                      src={videoUrl}
                      className="max-h-[560px] w-auto"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={downloadVideoFile}
                      className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500"
                    >
                      <Download className="h-4 w-4" />
                      <span>تحميل الفيديو (WebM)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectStage('publish')}
                      className="flex items-center gap-2 rounded-xl bg-[#F56A00] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#e06000]"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>تجهيز النشر والوصف ←</span>
                    </button>
                  </div>
                </div>
              ) : (
                !renderProgress && (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    اضغط «ابدأ تصدير الفيديو» لتجميع المشاهد الحركية مع الصوت في ملف فيديو قابل للتحميل.
                  </p>
                )
              )}
            </div>
          )}

          {/* Stage 7: Publish */}
          {activeStage === 'publish' && (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900 dark:text-[#F4F7FA]">
                  تجهيز بيانات النشر (YouTube Shorts / Reels)
                </h2>
                <button
                  type="button"
                  disabled={generatingMeta}
                  onClick={handleGeneratePublishMeta}
                  className="flex items-center gap-1.5 rounded-xl bg-[#F56A00] px-4 py-2 text-xs font-bold text-white hover:bg-[#e06000] disabled:opacity-50"
                >
                  {generatingMeta ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>توليد عنوان ووصف ووسوم تلقائياً</span>
                </button>
              </div>

              {publishErr && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                  {publishErr}
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      عنوان النشر المقترح
                    </label>
                    <button
                      type="button"
                      onClick={() => handleCopyText('title', project.publish.title)}
                      className="flex items-center gap-1 text-xs text-[#1B9DB5] hover:underline"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{copiedKey === 'title' ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={project.publish.title}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        publish: { ...prev.publish, title: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      وصف الفيديو
                    </label>
                    <button
                      type="button"
                      onClick={() => handleCopyText('desc', project.publish.description)}
                      className="flex items-center gap-1 text-xs text-[#1B9DB5] hover:underline"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{copiedKey === 'desc' ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={project.publish.description}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        publish: { ...prev.publish, description: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        الوسوم (Tags)
                      </label>
                      <button
                        type="button"
                        onClick={() => handleCopyText('tags', project.publish.tags)}
                        className="flex items-center gap-1 text-xs text-[#1B9DB5] hover:underline"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{copiedKey === 'tags' ? 'تم النسخ' : 'نسخ'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={project.publish.tags}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          publish: { ...prev.publish, tags: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      حالة الخصوصية
                    </label>
                    <select
                      value={project.publish.privacy}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          publish: {
                            ...prev.publish,
                            privacy: e.target.value as Project['publish']['privacy'],
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    >
                      <option value="private">خاص</option>
                      <option value="unlisted">غير مدرج</option>
                      <option value="public">عام</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                  {project.hasVideo && (
                    <button
                      type="button"
                      onClick={downloadVideoFile}
                      className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500"
                    >
                      <Download className="h-4 w-4" />
                      <span>تحميل ملف الفيديو</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={downloadMetaJson}
                    className="flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4" />
                    <span>تصدير بيانات النشر (JSON)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Stage Activity Log */}
          {currentStageState && currentStageState.log.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#151C24]">
              <h3 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                سجل المرحلة
              </h3>
              <div className="space-y-1">
                {currentStageState.log.map((entry, i) => (
                  <div
                    key={i}
                    className="flex items-baseline gap-2.5 text-xs text-slate-600 dark:text-slate-300"
                  >
                    <span className="shrink-0 font-mono tabular-nums text-slate-400" dir="ltr">
                      {entry.t}
                    </span>
                    <span>{entry.msg}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
