import { useRef, useState } from 'react';
import {
  Brain,
  Film,
  Link2,
  Mic,
  Play,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { AGENT_CARDS, VOICE_OPTIONS } from '../data/defaultGuide';
import { extractReferenceVideoInfo, readAudioDurationFromBlob } from '../lib/videoFrames';
import type { AppSettings, ReferenceInput, SystemCapabilities } from '../types/mobda3';

interface NewProjectViewProps {
  settings: AppSettings;
  capabilities: SystemCapabilities | null;
  onOpenAgentPicker: () => void;
  onCreateProject: (params: {
    topic: string;
    mode: 'title' | 'ref';
    seconds: number;
    notes: string;
    refs: ReferenceInput[];
    refNotes: string;
    refLang: 'ar' | 'en';
    voiceProvider: 'gemini' | 'uploaded';
    voiceName: AppSettings['voice']['voiceName'];
    uploadedAudioFile?: File | null;
    uploadedAudioDuration?: number;
  }) => void;
}

const DURATION_OPTIONS = [15, 30, 45, 60, 90];

const TOPIC_SUGGESTIONS = [
  'ليه البحر مالح والأنهار حلوة؟',
  'ليه القهوة بتصحيك؟',
  'إزاي الأشعة بتشوف عضمك؟',
  'ليه بنحس بصداع لما ناكل أيس كريم بسرعة؟',
];

export function NewProjectView({
  settings,
  capabilities,
  onOpenAgentPicker,
  onCreateProject,
}: NewProjectViewProps) {
  const [mode, setMode] = useState<'title' | 'ref'>('title');
  const [topic, setTopic] = useState('');
  const [seconds, setSeconds] = useState(30);
  const [notes, setNotes] = useState('');

  // Reference mode state
  const [refs, setRefs] = useState<ReferenceInput[]>([]);
  const [refUrlInput, setRefUrlInput] = useState('');
  const [refNotes, setRefNotes] = useState('');
  const [refLang, setRefLang] = useState<'ar' | 'en'>('ar');
  const [extractingRef, setExtractingRef] = useState(false);

  // Voice state
  const [voiceProvider, setVoiceProvider] = useState<'gemini' | 'uploaded'>(
    settings.voice.provider
  );
  const [voiceName, setVoiceName] = useState<AppSettings['voice']['voiceName']>(
    settings.voice.voiceName
  );
  const [uploadedAudioFile, setUploadedAudioFile] = useState<File | null>(null);
  const [uploadedAudioDuration, setUploadedAudioDuration] = useState<number>(30);
  const [error, setError] = useState<string | null>(null);

  const refFileRef = useRef<HTMLInputElement>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);

  const activeAgentId =
    settings.agent.mode === 'auto'
      ? capabilities?.recommendedAgent || 'aistudio'
      : settings.agent.mode;
  const activeAgentCard = AGENT_CARDS.find((a) => a.id === activeAgentId);

  const handleAddUrl = () => {
    const clean = refUrlInput.trim();
    if (!clean || refs.length >= 3) return;
    setRefs((prev) => [...prev, { kind: 'url', url: clean, name: clean }]);
    setRefUrlInput('');
  };

  const handleRefFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setExtractingRef(true);
    try {
      const remaining = 3 - refs.length;
      const chosen = Array.from(files).slice(0, remaining);
      const extracted: ReferenceInput[] = [];
      for (const f of chosen) {
        const info = await extractReferenceVideoInfo(f);
        extracted.push(info);
      }
      setRefs((prev) => [...prev, ...extracted]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحليل ملف الفيديو المرفق.');
    } finally {
      setExtractingRef(false);
    }
  };

  const handleAudioUpload = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const dur = await readAudioDurationFromBlob(file);
      setUploadedAudioFile(file);
      setUploadedAudioDuration(dur);
      setVoiceProvider('uploaded');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر قراءة الملف الصوتي.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!topic.trim() && mode === 'title') {
      setError('اكتب فكرة أو عنوان الفيديو أولاً.');
      return;
    }
    if (mode === 'ref' && refs.length === 0 && !refNotes.trim()) {
      setError('أضف رابطاً أو فيديو مرجعياً أو وصفاً للأسلوب المطلوب.');
      return;
    }
    if (voiceProvider === 'uploaded' && !uploadedAudioFile) {
      setError('اختر ملفك الصوتي أو بدّل إلى صوت Gemini.');
      return;
    }
    onCreateProject({
      topic: topic.trim() || 'فيديو مستوحى من الريفرنس',
      mode,
      seconds,
      notes,
      refs,
      refNotes,
      refLang,
      voiceProvider,
      voiceName,
      uploadedAudioFile,
      uploadedAudioDuration,
    });
  };

  return (
    <div className="mx-auto max-w-[920px] px-4 py-7 sm:px-6">
      <div className="mx-auto mb-6 max-w-[720px] text-center">
        <h1 className="text-[28px] font-bold tracking-tight text-[#101820] sm:text-[32px] dark:text-[#F4F7FA]">
          فيديو كامل من عنوان، أو من فيديو عجبك
        </h1>
        <p className="mt-2 text-[15.5px] text-[#4A5562] dark:text-slate-400">
          اكتب فكرة بسيطة وسيقوم «مبدع» بكتابة السكريبت، توليد الصوت، مزامنة الكلمات، ورسم فيديو 9:16 جاهز للنشر.
        </p>
      </div>

      {/* Mode Switch Cards (Original .modes style) */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMode('title')}
          className={`flex items-center gap-3 rounded-[14px] border-[1.5px] bg-white p-4 text-right transition-all dark:bg-[#151C24] ${
            mode === 'title'
              ? 'border-[#F56A00] shadow-[0_0_0_3px_rgba(245,106,0,0.14)]'
              : 'border-[#E2E7EC] hover:border-[#D3DAE1] dark:border-slate-800'
          }`}
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] ${
              mode === 'title'
                ? 'bg-[#FFF1E6] text-[#F56A00] dark:bg-[#F56A00]/15'
                : 'bg-[#F7F9FA] text-[#4A5562] dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <b className="block text-[16px] text-[#101820] dark:text-[#F4F7FA]">من عنوان</b>
            <small className="block text-[13px] text-[#7B8794] dark:text-slate-400">
              اكتب موضوع الفيديو ومبدع يألف ويبني المشاهد
            </small>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode('ref')}
          className={`flex items-center gap-3 rounded-[14px] border-[1.5px] bg-white p-4 text-right transition-all dark:bg-[#151C24] ${
            mode === 'ref'
              ? 'border-[#F56A00] shadow-[0_0_0_3px_rgba(245,106,0,0.14)]'
              : 'border-[#E2E7EC] hover:border-[#D3DAE1] dark:border-slate-800'
          }`}
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] ${
              mode === 'ref'
                ? 'bg-[#FFF1E6] text-[#F56A00] dark:bg-[#F56A00]/15'
                : 'bg-[#F7F9FA] text-[#4A5562] dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Video className="h-5 w-5" />
          </div>
          <div>
            <b className="block text-[16px] text-[#101820] dark:text-[#F4F7FA]">من فيديو ريفرنس</b>
            <small className="block text-[13px] text-[#7B8794] dark:text-slate-400">
              فيديو عجبك ناخد منه الأسلوب والألوان والإيقاع
            </small>
          </div>
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-[14px] border border-[#E2E7EC] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,32,.05),0_6px_24px_rgba(16,24,32,.06)] sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]"
      >
        {/* Active Brain Shortcut Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E2E7EC] bg-[#F7F9FA] px-3.5 py-2.5 text-[13px] dark:border-slate-800 dark:bg-[#0C1014]">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-[#F56A00]" />
            <span className="text-[#4A5562] dark:text-slate-400">المخ المستخدم:</span>
            <strong className="text-[#101820] dark:text-white">
              {activeAgentCard?.name || 'منصة AI Studio'}
            </strong>
            {settings.agent.mode === 'auto' && (
              <span className="rounded-full bg-[#E5F5F8] px-2 py-0.5 text-[11px] font-semibold text-[#1B9DB5] dark:bg-[#1B9DB5]/15">
                تلقائي
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenAgentPicker}
            className="text-xs font-semibold text-[#1B9DB5] hover:underline"
          >
            اختيار / تبديل المخ ←
          </button>
        </div>

        {/* Topic Input */}
        <div>
          <label
            htmlFor="topic-input"
            className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            عنوان أو فكرة الفيديو
          </label>
          <input
            id="topic-input"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="مثال: ليه البحر مالح والأنهار لأ؟"
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#F56A00] focus:outline-none focus:ring-2 focus:ring-[#F56A00]/20 dark:border-slate-700 dark:bg-[#0C1014] dark:text-[#F4F7FA]"
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">أفكار سريعة:</span>
            {TOPIC_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setTopic(s)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-[#F56A00]/50 hover:text-[#F56A00] dark:border-slate-800 dark:bg-[#0C1014] dark:text-slate-300"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Reference Section when mode === 'ref' */}
        {mode === 'ref' && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#0C1014]/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                مراجع الإخراج والأسلوب (حتى 3 مراجع)
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">لغة الريفرنس:</span>
                <select
                  value={refLang}
                  onChange={(e) => setRefLang(e.target.value as 'ar' | 'en')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-800 dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-200"
                >
                  <option value="ar">عربي</option>
                  <option value="en">إنجليزي</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={refUrlInput}
                onChange={(e) => setRefUrlInput(e.target.value)}
                placeholder="الصق رابط فيديو يوتيوب / تيك توك / ريلز..."
                disabled={refs.length >= 3}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F56A00] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
              />
              <button
                type="button"
                onClick={handleAddUrl}
                disabled={!refUrlInput.trim() || refs.length >= 3}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Link2 className="h-4 w-4" />
                <span>إضافة رابط</span>
              </button>
            </div>

            <div
              onClick={() => refs.length < 3 && refFileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (refs.length < 3) handleRefFiles(e.dataTransfer.files);
              }}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/70 px-4 py-5 text-center transition-colors hover:border-[#F56A00] dark:border-slate-700 dark:bg-[#151C24]/50"
            >
              <Upload className="mb-2 h-6 w-6 text-[#F56A00]" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {extractingRef
                  ? 'جارٍ استخراج فريمات الفيديو...'
                  : 'اسحب ملف فيديو مرجعي هنا أو اضغط للاختيار (MP4 / WebM)'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                يستخرج النظام 4 لقطات ذكية من الفيديو لتحليل الألوان والإيقاع دون رفع الملف بالكامل
              </p>
              <input
                ref={refFileRef}
                type="file"
                accept="video/*"
                multiple
                className="hidden"
                onChange={(e) => handleRefFiles(e.target.files)}
              />
            </div>

            {refs.length > 0 && (
              <div className="space-y-2">
                {refs.map((r, idx) => (
                  <div
                    key={`${r.name}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#151C24]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Film className="h-5 w-5 shrink-0 text-[#1B9DB5]" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                          {r.name}
                        </p>
                        {r.duration && (
                          <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                            {r.duration} ثانية • {r.width}×{r.height} • {r.frames?.length || 0} لقطات
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRefs((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                إيه اللي عجبك في الريفرنس؟
              </label>
              <textarea
                rows={2}
                value={refNotes}
                onChange={(e) => setRefNotes(e.target.value)}
                placeholder="مثال: بداية صادمة وسريعة، ألوان غامقة مع رسوم توضيحية برتقالية..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F56A00] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
              />
            </div>
          </div>
        )}

        {/* Duration & Voice */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">
              المدة التقريبية للفيديو
            </label>
            <div className="flex flex-wrap gap-2">
              {DURATION_OPTIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSeconds(d)}
                  className={`rounded-xl border px-3.5 py-2 text-sm font-semibold tabular-nums transition-colors ${
                    seconds === d
                      ? 'border-[#F56A00] bg-[#F56A00]/15 text-[#F56A00]'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0C1014] dark:text-slate-300'
                  }`}
                >
                  {d} ثانية
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">
              مصدر التعليق الصوتي
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVoiceProvider('gemini')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                  voiceProvider === 'gemini'
                    ? 'border-[#1B9DB5] bg-[#1B9DB5]/15 text-[#1B9DB5]'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-[#0C1014] dark:text-slate-300'
                }`}
              >
                <Mic className="h-4 w-4" />
                <span>صوت Gemini الذكي</span>
              </button>
              <button
                type="button"
                onClick={() => setVoiceProvider('uploaded')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                  voiceProvider === 'uploaded'
                    ? 'border-[#1B9DB5] bg-[#1B9DB5]/15 text-[#1B9DB5]'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-[#0C1014] dark:text-slate-300'
                }`}
              >
                <Upload className="h-4 w-4" />
                <span>رفع صوتك</span>
              </button>
            </div>

            {voiceProvider === 'gemini' ? (
              <select
                value={voiceName}
                onChange={(e) =>
                  setVoiceName(e.target.value as AppSettings['voice']['voiceName'])
                }
                className="mt-2.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#F56A00] focus:outline-none dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => audioFileRef.current?.click()}
                  className="flex-1 truncate rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:border-[#1B9DB5] dark:border-slate-700 dark:bg-[#0C1014] dark:text-slate-300"
                >
                  {uploadedAudioFile
                    ? `${uploadedAudioFile.name} (${uploadedAudioDuration} ث)`
                    : 'اختر ملف صوت (WAV / MP3 / M4A)'}
                </button>
                <input
                  ref={audioFileRef}
                  type="file"
                  accept="audio/*,video/*"
                  className="hidden"
                  onChange={(e) => handleAudioUpload(e.target.files?.[0] || null)}
                />
              </div>
            )}
          </div>
        </div>

        {/* Extra notes */}
        <div>
          <label
            htmlFor="notes-input"
            className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            ملاحظات إضافية للسكريبت (اختياري)
          </label>
          <textarea
            id="notes-input"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="أي معلومة محددة أو زاوية شرح تفضل التركيز عليها..."
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F56A00] focus:outline-none dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            سيتوقف خط الإنتاج تلقائياً للمراجعة عند السكريبت والمشاهد حسب إعدادات الموافقات.
          </p>
          <button
            type="submit"
            disabled={extractingRef}
            className="flex shrink-0 items-center gap-2 rounded-xl bg-[#F56A00] px-6 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#e06000] disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>ابدأ إنتاج الفيديو</span>
          </button>
        </div>
      </form>
    </div>
  );
}
