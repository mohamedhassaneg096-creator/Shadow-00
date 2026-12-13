import { useState } from 'react';
import {
  Brain,
  CheckCircle2,
  CheckSquare,
  Download,
  ExternalLink,
  FileAudio,
  Info,
  KeyRound,
  Loader2,
  Mic,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Video,
  XCircle,
  Youtube,
} from 'lucide-react';
import {
  AGENT_CARDS,
  CUSTOM_API_PRESETS,
  DEFAULT_PALETTE,
  DEFAULT_SCRIPT_GUIDE,
  VOICE_OPTIONS,
} from '../data/defaultGuide';
import { STAGE_LABELS, STAGE_ORDER } from '../lib/pipelineRunner';
import type {
  AgentId,
  AppSettings,
  PaletteColors,
  SystemCapabilities,
  TranscriptionProvider,
} from '../types/mobda3';
import type { SettingsTabId } from './Header';

interface SettingsViewProps {
  settings: AppSettings;
  activeTab: SettingsTabId;
  theme: 'dark' | 'light';
  capabilities: SystemCapabilities | null;
  detecting: boolean;
  currentVersion?: string;
  onTabChange: (tab: SettingsTabId) => void;
  onToggleTheme: () => void;
  onRefreshCapabilities: (bridgeUrl?: string) => Promise<void>;
  onUpdateSettings: (next: AppSettings) => void;
  onOpenUpdates?: () => void;
}

const PALETTE_LABELS: Record<keyof PaletteColors, string> = {
  bg: 'خلفية الفيديو',
  card: 'خلفية البطاقات',
  film: 'خلفية المشاهد الداكنة',
  el: 'العناصر والحدود الداخلية',
  tx: 'النص الأساسي',
  tx2: 'النص الثانوي والخطوط',
  a: 'اللون المميز الرئيسي (برتقالي)',
  b: 'اللون المميز الثانوي (سماوي)',
  o: 'لون التنبيه والخطأ (أحمر)',
  g: 'لون النجاح والإيجابية (أخضر)',
  skin: 'لون البشرة والأعضاء',
};

const TABS: Array<{ id: SettingsTabId; label: string; icon: typeof Brain }> = [
  { id: 'agent', label: 'المخ (الإيجنت)', icon: Brain },
  { id: 'voice', label: 'الصوت', icon: Mic },
  { id: 'transcription', label: 'التفريغ المحلي', icon: FileAudio },
  { id: 'higgsfield', label: 'Higgsfield', icon: Video },
  { id: 'youtube', label: 'يوتيوب', icon: Youtube },
  { id: 'style', label: 'أسلوب الكتابة', icon: Sparkles },
  { id: 'look', label: 'الشكل والرندر', icon: Palette },
  { id: 'approvals', label: 'الموافقات', icon: CheckSquare },
  { id: 'about', label: 'عن مبدع', icon: Info },
];

const TRANSCRIPTION_OPTIONS: Array<{
  id: TranscriptionProvider;
  title: string;
  desc: string;
}> = [
  {
    id: 'auto',
    title: 'تلقائي (الأفضل المتاح بدون تنزيل)',
    desc: 'يستخدم faster-whisper لو موجود مسبقاً على الجهاز، وإلا يعتمد على Gemini 3.5 Transcribe السحابي.',
  },
  {
    id: 'faster_whisper',
    title: 'faster-whisper (محلي)',
    desc: 'يستخدم النسخة المثبتة مسبقاً فقط (local_files_only) بدون إعادة تنزيل أي موديلات.',
  },
  {
    id: 'gemini',
    title: 'Gemini 3.5 Transcribe (سحابي)',
    desc: 'تفريغ عربي دقيق عبر خادم AI Studio بدون الحاجة لتثبيت Python محلياً.',
  },
  {
    id: 'whisper_cli',
    title: 'OpenAI Whisper CLI (محلي)',
    desc: 'أداة whisper المثبتة على نظامك أو عبر جسر الجهاز المحلي.',
  },
  {
    id: 'aligned_fast',
    title: 'المزامنة النصية الفورية',
    desc: 'مزامنة سريعة مباشرة مع السكريبت دون استدعاء نموذج تفريغ خارجي.',
  },
];

export function SettingsView({
  settings,
  activeTab,
  theme,
  capabilities,
  detecting,
  currentVersion = '1.4.3',
  onTabChange,
  onToggleTheme,
  onRefreshCapabilities,
  onUpdateSettings,
  onOpenUpdates,
}: SettingsViewProps) {
  const [savedNotice, setSavedNotice] = useState(false);

  // Test states
  const [testingAgent, setTestingAgent] = useState(false);
  const [agentTestRes, setAgentTestRes] = useState<{
    ok: boolean;
    msg: string;
    ms?: number;
  } | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);

  const [testingTrans, setTestingTrans] = useState(false);
  const [transTestRes, setTransTestRes] = useState<{
    ok: boolean;
    msg: string;
    ms?: number;
  } | null>(null);

  const [testingHiggs, setTestingHiggs] = useState(false);
  const [higgsTestRes, setHiggsTestRes] = useState<{
    ok: boolean;
    msg: string;
    ms?: number;
  } | null>(null);

  const patch = (updater: (prev: AppSettings) => AppSettings) => {
    onUpdateSettings(updater(settings));
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const selectedAgentForCard: AgentId =
    settings.agent.mode === 'auto'
      ? capabilities?.recommendedAgent || 'aistudio'
      : settings.agent.mode;

  const handleTestAgent = async () => {
    setTestingAgent(true);
    setAgentTestRes(null);
    try {
      const resp = await fetch('/api/system/test-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: settings.agent.mode,
          model: settings.agent.model,
          customCommand: settings.agent.customCommand,
          bridgeUrl: settings.agent.bridgeUrl,
          useLocalBridge: settings.agent.useLocalBridge,
          timeoutMinutes: settings.agent.timeoutMinutes,
          manusCommand: settings.agent.manusCommand,
          freellmapiUrl: settings.agent.freellmapiUrl,
          customApiUrl: settings.agent.customApiUrl,
          customApiPreset: settings.agent.customApiPreset,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setAgentTestRes({
          ok: false,
          msg: data.error || 'فشل الاتصال بالأداة المختارة.',
          ms: data.latencyMs,
        });
      } else {
        setAgentTestRes({
          ok: true,
          msg: `نجح الاتصال (${data.usedEngine}) — الرد: "${data.reply}"`,
          ms: data.latencyMs,
        });
        if (Array.isArray(data.availableModels) && data.availableModels.length > 0) {
          setDiscoveredModels(data.availableModels);
        }
      }
    } catch (err) {
      setAgentTestRes({
        ok: false,
        msg: err instanceof Error ? err.message : 'فشل الاتصال بالخادم',
      });
    } finally {
      setTestingAgent(false);
    }
  };

  const handleTestTranscriber = async () => {
    setTestingTrans(true);
    setTransTestRes(null);
    try {
      const resp = await fetch('/api/system/test-transcriber', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: settings.transcription.provider,
          bridgeUrl: settings.agent.useLocalBridge ? settings.agent.bridgeUrl : '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setTransTestRes({
          ok: false,
          msg: data.error || 'أداة التفريغ غير متاحة حالياً.',
        });
      } else {
        setTransTestRes({
          ok: true,
          msg: `متاح وجاهز: ${data.name} (${data.version})`,
          ms: data.latencyMs,
        });
      }
    } catch (err) {
      setTransTestRes({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر فحص التفريغ',
      });
    } finally {
      setTestingTrans(false);
    }
  };

  const handleTestHiggsfield = async () => {
    setTestingHiggs(true);
    setHiggsTestRes(null);
    try {
      const resp = await fetch('/api/system/test-higgsfield', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: settings.higgsfield.endpointUrl,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setHiggsTestRes({ ok: false, msg: data.error || 'فشل الاتصال بـ Higgsfield.' });
      } else if (data.reachable) {
        setHiggsTestRes({
          ok: true,
          msg: `الخادم يستجيب (${data.status}) وجاهز للربط.`,
          ms: data.latencyMs,
        });
      } else {
        setHiggsTestRes({
          ok: false,
          msg: 'الرابط صالح لكن لم يتم الوصول إلى الخادم من بيئة الخادم الحالية.',
          ms: data.latencyMs,
        });
      }
    } catch (err) {
      setHiggsTestRes({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر اختبار Higgsfield',
      });
    } finally {
      setTestingHiggs(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1180px] px-4 py-7 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold text-[#101820] dark:text-[#F4F7FA]">
            الإعدادات
          </h1>
          <p className="mt-0.5 text-[14px] text-[#7B8794] dark:text-slate-400">
            تُحفظ التعديلات تلقائياً وتُطبق على مشاريعك الجديدة والحالية.
          </p>
        </div>
        {savedNotice && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFE6D4] bg-[#E6F6EF] px-3 py-1 text-xs font-semibold text-[#17A06B] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>تم الحفظ</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[220px_1fr]">
        {/* Original 9-Tab Sidebar */}
        <aside className="sticky top-20 flex flex-row gap-1 overflow-x-auto rounded-[14px] border border-[#E2E7EC] bg-white p-2 shadow-[0_1px_2px_rgba(16,24,32,.05),0_6px_24px_rgba(16,24,32,.06)] md:flex-col dark:border-slate-800/80 dark:bg-[#151C24]">
          {TABS.map((t) => {
            const Icon = t.icon;
            const isOn = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onTabChange(t.id)}
                className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-[9px] px-3 py-2.5 text-[14px] font-medium transition-all ${
                  isOn
                    ? 'bg-[#F4F6F8] font-semibold text-[#101820] shadow-[inset_0_0_0_1px_#E2E7EC] dark:bg-[#0C1014] dark:text-white dark:shadow-[inset_0_0_0_1px_#1E293B]'
                    : 'text-[#4A5562] hover:bg-[#F7F9FA] hover:text-[#101820] dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isOn ? 'text-[#F56A00]' : ''}`} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Settings Panel */}
        <div>
          <div className="rounded-[14px] border border-[#E2E7EC] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,32,.05),0_6px_24px_rgba(16,24,32,.06)] sm:p-6 dark:border-slate-800/80 dark:bg-[#151C24]">
            {/* 1. AGENT TAB */}
            {activeTab === 'agent' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                      المخ (الإيجنت)
                    </h2>
                    <p className="text-[13.5px] text-[#7B8794] dark:text-slate-400">
                      مبدع بيكتشف الأدوات الموجودة على الخادم أو جهازك تلقائياً بدون إعادة تنزيل، مع دعم منصة AI Studio المدمجة.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRefreshCapabilities(settings.agent.bridgeUrl)}
                    disabled={detecting}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-1.5 text-xs font-semibold text-[#101820] hover:bg-[#F7F9FA] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${detecting ? 'animate-spin' : ''}`} />
                    <span>فحص الأدوات الموجودة</span>
                  </button>
                </div>

                {/* Auto toggle */}
                <label className="flex cursor-pointer items-center justify-between gap-4 border-b border-[#E2E7EC] pb-4 dark:border-slate-800">
                  <div>
                    <b className="block text-[14px] text-[#101820] dark:text-slate-200">
                      تلقائي (أول واحد موجود)
                    </b>
                    <small className="block text-[12.5px] text-[#7B8794] dark:text-slate-400">
                      يفضّل استخدام منصة AI Studio المدمجة أو أول أداة متوفرة وجاهزة عندك
                    </small>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.agent.mode === 'auto'}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        agent: {
                          ...s.agent,
                          mode: e.target.checked
                            ? 'auto'
                            : capabilities?.recommendedAgent || 'aistudio',
                        },
                      }))
                    }
                    className="h-5 w-5 cursor-pointer accent-[#17A06B]"
                  />
                </label>

                {/* Agent Grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {AGENT_CARDS.map((card) => {
                    const info = capabilities?.agents?.[card.id];
                    const isSelected =
                      settings.agent.mode === card.id ||
                      (settings.agent.mode === 'auto' && selectedAgentForCard === card.id);
                    const isReady = info?.ready ?? (card.id === 'aistudio' || card.id === 'freellmapi');
                    const isInstalled = info?.installed ?? card.id === 'aistudio';
                    const viaBridge = info?.source === 'bridge';
                    const isApiProvider = ['openrouter', 'freellmapi', 'custom_api'].includes(
                      card.id
                    );

                    let tagText = 'مش متسطب';
                    let tagClass =
                      'bg-[#F7F9FA] text-[#7B8794] dark:bg-slate-800 dark:text-slate-400';
                    if (card.id === 'aistudio' && isReady) {
                      tagText = 'مُفعّل وجاهز';
                      tagClass =
                        'bg-[#E6F6EF] text-[#17A06B] dark:bg-emerald-500/15 dark:text-emerald-400';
                    } else if (card.id === 'freellmapi') {
                      tagText = 'جاهز (API مجاني)';
                      tagClass =
                        'bg-[#E6F6EF] text-[#17A06B] dark:bg-emerald-500/15 dark:text-emerald-400';
                    } else if (isApiProvider) {
                      if (isReady) {
                        tagText = 'مُفعّل وجاهز';
                        tagClass =
                          'bg-[#E6F6EF] text-[#17A06B] dark:bg-emerald-500/15 dark:text-emerald-400';
                      } else {
                        tagText = 'يحتاج مفتاح';
                        tagClass =
                          'bg-[#FFF6DE] text-[#C98A00] dark:bg-amber-500/15 dark:text-amber-300';
                      }
                    } else if (viaBridge) {
                      tagText = 'عبر جهازك';
                      tagClass =
                        'bg-[#E6F6EF] text-[#17A06B] dark:bg-emerald-500/15 dark:text-emerald-400';
                    } else if (isInstalled && card.id !== 'custom') {
                      tagText = 'موجود على جهازك';
                      tagClass =
                        'bg-[#E6F6EF] text-[#17A06B] dark:bg-emerald-500/15 dark:text-emerald-400';
                    } else if (card.id === 'custom') {
                      tagText = 'جاهز للإعداد';
                      tagClass =
                        'bg-[#E5F5F8] text-[#1B9DB5] dark:bg-[#1B9DB5]/15 dark:text-[#1B9DB5]';
                    }

                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setAgentTestRes(null);
                          patch((s) => ({
                            ...s,
                            agent: { ...s.agent, mode: card.id },
                          }));
                        }}
                        className={`flex items-center gap-3 rounded-[14px] border-[1.5px] bg-white p-3.5 text-right transition-all dark:bg-[#0C1014] ${
                          isSelected
                            ? 'border-[#F56A00] shadow-[0_0_0_3px_rgba(245,106,0,0.12)]'
                            : 'border-[#E2E7EC] hover:border-[#D3DAE1] dark:border-slate-800'
                        }`}
                      >
                        <div
                          className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[11px] text-[14px] font-extrabold text-white"
                          style={{ background: card.badgeBg, direction: 'ltr' }}
                        >
                          {card.badgeText}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14.5px] font-bold text-[#101820] dark:text-white">
                            {card.name}
                          </div>
                          <div className="truncate text-[12px] text-[#7B8794] dark:text-slate-400">
                            {info?.version ? `${card.subtitle} · ${info.version}` : card.subtitle}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium ${tagClass}`}
                        >
                          {tagText}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Configuration panel for Manus / OpenRouter / FreeLLMAPI / Custom API */}
                {selectedAgentForCard === 'manus' && (
                  <div className="space-y-2.5 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                    <label className="block text-[13px] font-semibold text-[#101820] dark:text-slate-200">
                      أمر تشغيل Manus Studio (اختياري)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.agent.manusCommand}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          agent: { ...s.agent, manusCommand: e.target.value },
                        }))
                      }
                      placeholder="manus -p (الافتراضي)"
                      className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                    />
                    <p className="text-xs text-[#7B8794] dark:text-slate-400">
                      يعمل Manus Studio كأداة CLI أو وكيل محلي مثل Claude Code، ويمكن ربطه من جهازك عبر الجسر المحلي بدون أي مفتاح API.
                    </p>
                  </div>
                )}

                {selectedAgentForCard === 'openrouter' && (
                  <div className="space-y-2.5 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                    <div className="text-[13px] font-semibold text-[#101820] dark:text-slate-200">
                      اختيارات سريعة لموديلات OpenRouter
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'meta-llama/llama-3.3-70b-instruct:free',
                        'deepseek/deepseek-chat:free',
                        'openai/gpt-4o-mini',
                        'anthropic/claude-3.5-sonnet',
                      ].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            patch((s) => ({
                              ...s,
                              agent: { ...s.agent, model: m },
                            }))
                          }
                          dir="ltr"
                          className="rounded-lg border border-[#D3DAE1] bg-white px-2.5 py-1 font-mono text-[11px] text-[#4A5562] hover:border-[#F56A00] hover:text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-300"
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[#7B8794] dark:text-slate-400">
                      <KeyRound className="h-3.5 w-3.5 text-[#6366F1]" />
                      <span>
                        يقرأ الخادم مفتاح OpenRouter من <code dir="ltr">OPENROUTER_API_KEY</code> في Secrets بالمنصة.
                      </span>
                    </div>
                  </div>
                )}

                {selectedAgentForCard === 'freellmapi' && (
                  <div className="space-y-2.5 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                    <label className="block text-[13px] font-semibold text-[#101820] dark:text-slate-200">
                      رابط FreeLLMAPI Endpoint
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={settings.agent.freellmapiUrl}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          agent: { ...s.agent, freellmapiUrl: e.target.value },
                        }))
                      }
                      placeholder="https://apifreellm.com/api/chat"
                      className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                    />
                  </div>
                )}

                {selectedAgentForCard === 'custom_api' && (() => {
                  const activePreset = CUSTOM_API_PRESETS.find(
                    (p) => p.id === settings.agent.customApiPreset
                  );
                  const keyStatusMap: Record<string, boolean> = {
                    unified: Boolean(capabilities?.apiKeysStatus?.unified),
                    openai: Boolean(capabilities?.apiKeysStatus?.openai),
                    openrouter: Boolean(capabilities?.apiKeysStatus?.openrouter),
                    groq: Boolean(capabilities?.apiKeysStatus?.groq),
                    deepseek: Boolean(capabilities?.apiKeysStatus?.deepseek),
                    together: Boolean(capabilities?.apiKeysStatus?.together),
                    mistral: Boolean(capabilities?.apiKeysStatus?.mistral),
                    custom: Boolean(capabilities?.apiKeysStatus?.custom),
                  };
                  const presetKeyReady =
                    keyStatusMap[settings.agent.customApiPreset] ||
                    Boolean(capabilities?.apiKeysStatus?.unified) ||
                    Boolean(capabilities?.apiKeysStatus?.custom);
                  const envVarName = activePreset?.envName || 'UNIFIED_API_KEY';

                  return (
                    <div className="space-y-3 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                      <div className="rounded-[9px] border border-[#D4EBF2] bg-[#EDF8FA] px-3 py-2 text-xs text-[#0F5D6B] dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200">
                        بديل كامل للإيجنت: يعمل على <b>تحليل الريفرنس، كتابة السكريبت، تصميم المشاهد، وبيانات النشر</b> عبر OpenAI Base URL.
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                            مزود سريع (اختياري)
                          </label>
                          <select
                            value={settings.agent.customApiPreset}
                            onChange={(e) => {
                              const presetId = e.target.value as AppSettings['agent']['customApiPreset'];
                              const found = CUSTOM_API_PRESETS.find((p) => p.id === presetId);
                              setDiscoveredModels([]);
                              patch((s) => ({
                                ...s,
                                agent: {
                                  ...s.agent,
                                  customApiPreset: presetId,
                                  customApiUrl: found ? found.url : s.agent.customApiUrl,
                                  model: found ? found.defaultModel : s.agent.model,
                                },
                              }));
                            }}
                            className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 text-xs text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                          >
                            {CUSTOM_API_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                            OpenAI Base URL
                          </label>
                          <input
                            type="url"
                            dir="ltr"
                            value={settings.agent.customApiUrl}
                            onChange={(e) =>
                              patch((s) => ({
                                ...s,
                                agent: { ...s.agent, customApiUrl: e.target.value },
                              }))
                            }
                            placeholder="https://api.openai.com/v1"
                            className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                          />
                        </div>
                      </div>
                      <p className="text-[11.5px] text-[#7B8794] dark:text-slate-400">
                        اكتب الرابط الأساسي مثل <code dir="ltr">https://api.openai.com/v1</code> وسيضيف الخادم <code dir="ltr">/chat/completions</code> تلقائياً.
                      </p>

                      {/* Server-side API Key status row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#E2E7EC] bg-white px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-[#151C24]">
                        <div className="flex items-center gap-2 text-[#4A5562] dark:text-slate-300">
                          <KeyRound
                            className={`h-4 w-4 shrink-0 ${
                              presetKeyReady ? 'text-[#17A06B]' : 'text-[#C98A00]'
                            }`}
                          />
                          <span>
                            <strong className="font-semibold text-[#101820] dark:text-slate-100">Your unified API key</strong>{' '}
                            (على الخادم فقط):{' '}
                            <code
                              dir="ltr"
                              className="rounded bg-[#F4F6F8] px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800"
                            >
                              {envVarName}
                            </code>
                            {!presetKeyReady && (
                              <span className="mr-1 text-[#7B8794]">
                                — أضفه في Secrets بالمنصة أو ملف .env
                              </span>
                            )}
                          </span>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            presetKeyReady
                              ? 'bg-[#E6F6EF] text-[#17A06B] dark:bg-emerald-500/15 dark:text-emerald-400'
                              : 'bg-[#FFF6DE] text-[#C98A00] dark:bg-amber-500/15 dark:text-amber-300'
                          }`}
                        >
                          {presetKeyReady ? 'مُفعّل' : 'غير مضبوط'}
                        </span>
                      </div>

                      {discoveredModels.length > 0 && (
                        <div>
                          <div className="mb-1 text-[11.5px] font-semibold text-[#4A5562] dark:text-slate-300">
                            موديلات متاحة من هذا الرابط:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {discoveredModels.slice(0, 8).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() =>
                                  patch((s) => ({
                                    ...s,
                                    agent: { ...s.agent, model: m },
                                  }))
                                }
                                dir="ltr"
                                className="rounded-lg border border-[#D3DAE1] bg-white px-2 py-0.5 font-mono text-[11px] text-[#4A5562] hover:border-[#F56A00] hover:text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-300"
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={handleTestAgent}
                          disabled={testingAgent}
                          className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#1B9DB5] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#158398] disabled:opacity-50"
                        >
                          {testingAgent ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>{testingAgent ? 'جارٍ الاختبار...' : 'اختبر الاتصال'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Model + Timeout + Custom command */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                      موديل (اختياري)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.agent.model}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          agent: { ...s.agent, model: e.target.value },
                        }))
                      }
                      placeholder="فارغ = الافتراضي للوكيل"
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                      مهلة (دقائق)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={settings.agent.timeoutMinutes}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          agent: {
                            ...s.agent,
                            timeoutMinutes: Math.max(1, Number(e.target.value) || 15),
                          },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm tabular-nums text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                    أمر مخصص — فقط لو اخترت «أمر مخصص» (يقرأ من stdin)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.agent.customCommand}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        agent: { ...s.agent, customCommand: e.target.value },
                      }))
                    }
                    placeholder="مثال: llm -m claude-3-5-sonnet"
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-sm text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  />
                </div>

                {/* Local Bridge connection box */}
                <div className="rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <b className="block text-[14px] text-[#101820] dark:text-white">
                        ربط أدوات جهازك المحلي (بدون إعادة تثبيت)
                      </b>
                      <small className="block text-[12.5px] text-[#7B8794] dark:text-slate-400">
                        شغّل جسر مبدع على جهازك ليستخدم الموقع أدواتك المثبتة مسبقاً (Claude Code / Codex / Ollama / faster-whisper).
                      </small>
                    </div>
                    <a
                      href="/api/system/bridge-script"
                      download="mobda3-local-bridge.mjs"
                      className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-1.5 text-xs font-semibold text-[#101820] hover:border-[#F56A00] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                    >
                      <Download className="h-3.5 w-3.5 text-[#F56A00]" />
                      <span>تحميل الجسر (.mjs)</span>
                    </a>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                    <input
                      type="url"
                      dir="ltr"
                      value={settings.agent.bridgeUrl}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          agent: { ...s.agent, bridgeUrl: e.target.value },
                        }))
                      }
                      placeholder="http://127.0.0.1:4199"
                      className="rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                    />
                    <label className="flex cursor-pointer items-center gap-2 rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 text-xs font-semibold text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={settings.agent.useLocalBridge}
                        onChange={(e) =>
                          patch((s) => ({
                            ...s,
                            agent: { ...s.agent, useLocalBridge: e.target.checked },
                          }))
                        }
                        className="h-4 w-4 accent-[#F56A00]"
                      />
                      <span>تفعيل الجسر المحلي</span>
                    </label>
                  </div>
                </div>

                {/* Test Agent Connection */}
                {agentTestRes && (
                  <div
                    className={`flex items-center gap-2 rounded-[10px] border px-3.5 py-2.5 text-[13.5px] ${
                      agentTestRes.ok
                        ? 'border-[#BFE6D4] bg-[#E6F6EF] text-[#0E6B47] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : 'border-[#F3C4C4] bg-[#FDECEC] text-[#9B2121] dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
                    }`}
                  >
                    {agentTestRes.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span className="flex-1">{agentTestRes.msg}</span>
                    {typeof agentTestRes.ms === 'number' && (
                      <span className="font-mono text-xs tabular-nums opacity-80" dir="ltr">
                        {agentTestRes.ms}ms
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestAgent}
                    disabled={testingAgent}
                    className="inline-flex items-center gap-2 rounded-[10px] border border-[#D3DAE1] bg-white px-4 py-2 text-[14px] font-semibold text-[#101820] hover:bg-[#F7F9FA] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  >
                    {testingAgent ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#F56A00]" />
                    ) : (
                      <Sparkles className="h-4 w-4 text-[#F56A00]" />
                    )}
                    <span>{testingAgent ? 'جارٍ الاختبار...' : 'جرّب الاتصال'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 2. VOICE TAB */}
            {activeTab === 'voice' && (
              <div className="space-y-5">
                <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                  إعدادات التعليق الصوتي
                </h2>
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                    الصوت الافتراضي (Gemini Voice)
                  </label>
                  <select
                    value={settings.voice.voiceName}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        voice: {
                          ...s.voice,
                          voiceName: e.target.value as AppSettings['voice']['voiceName'],
                        },
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2.5 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.desc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                    توجيه الأداء الصوتي والنبرة
                  </label>
                  <textarea
                    rows={3}
                    value={settings.voice.stylePrompt}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        voice: { ...s.voice, stylePrompt: e.target.value },
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2.5 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  />
                </div>
              </div>
            )}

            {/* 3. TRANSCRIPTION TAB */}
            {activeTab === 'transcription' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                      التفريغ المحلي (توقيت الكلمات)
                    </h2>
                    <p className="text-[13.5px] text-[#7B8794] dark:text-slate-400">
                      يكتشف مبدع أدوات التفريغ المثبتة مسبقاً دون إعادة تنزيل أي نماذج، أو يربطها بالبدائل السحابية الجاهزة.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRefreshCapabilities(settings.agent.bridgeUrl)}
                    disabled={detecting}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-1.5 text-xs font-semibold text-[#101820] hover:bg-[#F7F9FA] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${detecting ? 'animate-spin' : ''}`} />
                    <span>فحص المحركات</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {TRANSCRIPTION_OPTIONS.map((opt) => {
                    const isSelected = settings.transcription.provider === opt.id;
                    const cap =
                      opt.id === 'auto'
                        ? capabilities?.transcribers?.[capabilities.recommendedTranscriber]
                        : capabilities?.transcribers?.[opt.id];
                    const badge =
                      opt.id === 'auto'
                        ? 'مُوصى به'
                        : cap?.ready
                        ? cap.source === 'bridge'
                          ? 'موجود على جهازك'
                          : 'جاهز'
                        : 'غير مثبت';

                    const badgeStyle =
                      opt.id === 'auto'
                        ? 'bg-[#E5F5F8] text-[#1B9DB5] dark:bg-[#1B9DB5]/15'
                        : cap?.ready
                        ? 'bg-[#E6F6EF] text-[#17A06B] dark:bg-emerald-500/15 dark:text-emerald-400'
                        : 'bg-[#F7F9FA] text-[#7B8794] dark:bg-slate-800 dark:text-slate-400';

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTransTestRes(null);
                          patch((s) => ({
                            ...s,
                            transcription: { ...s.transcription, provider: opt.id },
                          }));
                        }}
                        className={`flex w-full items-start justify-between gap-3 rounded-[12px] border-[1.5px] bg-white p-3.5 text-right transition-all dark:bg-[#0C1014] ${
                          isSelected
                            ? 'border-[#F56A00] shadow-[0_0_0_3px_rgba(245,106,0,0.12)]'
                            : 'border-[#E2E7EC] hover:border-[#D3DAE1] dark:border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="text-[14.5px] font-bold text-[#101820] dark:text-white">
                            {opt.title}
                          </div>
                          <div className="mt-0.5 text-[12.5px] text-[#7B8794] dark:text-slate-400">
                            {opt.desc}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${badgeStyle}`}
                        >
                          {badge}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                      حجم موديل faster-whisper (الموجود مسبقاً)
                    </label>
                    <select
                      value={settings.transcription.modelSize}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          transcription: {
                            ...s.transcription,
                            modelSize: e.target.value as AppSettings['transcription']['modelSize'],
                          },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    >
                      <option value="tiny">tiny (الأسرع)</option>
                      <option value="base">base</option>
                      <option value="small">small (متوازن للعربية)</option>
                      <option value="medium">medium (الأدق)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                      نوع الحساب (compute_type)
                    </label>
                    <select
                      value={settings.transcription.computeType}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          transcription: {
                            ...s.transcription,
                            computeType: e.target.value as 'int8' | 'float16',
                          },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    >
                      <option value="int8">int8 (معالج CPU)</option>
                      <option value="float16">float16 (كرت شاشة GPU)</option>
                    </select>
                  </div>
                </div>

                {transTestRes && (
                  <div
                    className={`flex items-center gap-2 rounded-[10px] border px-3.5 py-2.5 text-[13.5px] ${
                      transTestRes.ok
                        ? 'border-[#BFE6D4] bg-[#E6F6EF] text-[#0E6B47] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : 'border-[#F3C4C4] bg-[#FDECEC] text-[#9B2121] dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
                    }`}
                  >
                    {transTestRes.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span className="flex-1">{transTestRes.msg}</span>
                    {typeof transTestRes.ms === 'number' && (
                      <span className="font-mono text-xs tabular-nums" dir="ltr">
                        {transTestRes.ms}ms
                      </span>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleTestTranscriber}
                  disabled={testingTrans}
                  className="inline-flex items-center gap-2 rounded-[10px] border border-[#D3DAE1] bg-white px-4 py-2 text-[14px] font-semibold text-[#101820] hover:bg-[#F7F9FA] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                >
                  {testingTrans ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#1B9DB5]" />
                  ) : (
                    <FileAudio className="h-4 w-4 text-[#1B9DB5]" />
                  )}
                  <span>{testingTrans ? 'جارٍ الاختبار...' : 'اختبار التفريغ'}</span>
                </button>
              </div>
            )}

            {/* 4. HIGGSFIELD TAB */}
            {activeTab === 'higgsfield' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                    Higgsfield (MCP)
                  </h2>
                  <p className="text-[13.5px] text-[#7B8794] dark:text-slate-400">
                    فعّل الربط مع Higgsfield MCP لاستخدام مقاطع B-Roll مولدة في مشاهد الفيديو عند الحاجة.
                  </p>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] px-4 py-3 dark:border-slate-800 dark:bg-[#0C1014]">
                  <div>
                    <b className="block text-[14px] text-[#101820] dark:text-white">
                      تفعيل Higgsfield MCP
                    </b>
                    <small className="block text-[12.5px] text-[#7B8794] dark:text-slate-400">
                      عند الإغلاق يعتمد مبدع بالكامل على محرك الرسوم التوضيحية المدمج فائق السرعة
                    </small>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.higgsfield.enabled}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        higgsfield: { ...s.higgsfield, enabled: e.target.checked },
                      }))
                    }
                    className="h-5 w-5 cursor-pointer accent-[#17A06B]"
                  />
                </label>

                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#101820] dark:text-slate-300">
                    رابط Higgsfield MCP
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={settings.higgsfield.endpointUrl}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        higgsfield: { ...s.higgsfield, endpointUrl: e.target.value },
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2 font-mono text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  />
                </div>

                {higgsTestRes && (
                  <div
                    className={`flex items-center gap-2 rounded-[10px] border px-3.5 py-2.5 text-[13.5px] ${
                      higgsTestRes.ok
                        ? 'border-[#BFE6D4] bg-[#E6F6EF] text-[#0E6B47] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : 'border-[#F3C4C4] bg-[#FDECEC] text-[#9B2121] dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
                    }`}
                  >
                    {higgsTestRes.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span className="flex-1">{higgsTestRes.msg}</span>
                    {typeof higgsTestRes.ms === 'number' && (
                      <span className="font-mono text-xs tabular-nums" dir="ltr">
                        {higgsTestRes.ms}ms
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleTestHiggsfield}
                    disabled={testingHiggs}
                    className="inline-flex items-center gap-2 rounded-[10px] border border-[#D3DAE1] bg-white px-4 py-2 text-[14px] font-semibold text-[#101820] hover:bg-[#F7F9FA] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  >
                    {testingHiggs ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#F56A00]" />
                    ) : (
                      <Sparkles className="h-4 w-4 text-[#F56A00]" />
                    )}
                    <span>{testingHiggs ? 'جارٍ الفحص...' : 'اختبار الاتصال'}</span>
                  </button>

                  <a
                    href="https://higgsfield.ai/mcp"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B9DB5] hover:underline"
                  >
                    <span>صفحة Higgsfield MCP</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            )}

            {/* 5. YOUTUBE TAB */}
            {activeTab === 'youtube' && (
              <div className="space-y-5">
                <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                  إعدادات النشر على يوتيوب
                </h2>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-300">
                    الخصوصية الافتراضية
                  </label>
                  <select
                    value={settings.youtube.privacy}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        youtube: {
                          ...s.youtube,
                          privacy: e.target.value as AppSettings['youtube']['privacy'],
                        },
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2.5 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  >
                    <option value="private">خاص (Private)</option>
                    <option value="unlisted">غير مدرج (Unlisted)</option>
                    <option value="public">عام (Public)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-300">
                    الوسوم الافتراضية
                  </label>
                  <input
                    type="text"
                    value={settings.youtube.tags}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        youtube: { ...s.youtube, tags: e.target.value },
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3.5 py-2.5 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                  />
                </div>
                <div className="space-y-2.5">
                  <label className="flex cursor-pointer items-center justify-between rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] px-4 py-3 dark:border-slate-800 dark:bg-[#0C1014]">
                    <span className="text-sm font-medium text-[#101820] dark:text-slate-200">
                      إضافة #Shorts تلقائياً للوصف
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.youtube.shortsTag}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          youtube: { ...s.youtube, shortsTag: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-[#F56A00]"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] px-4 py-3 dark:border-slate-800 dark:bg-[#0C1014]">
                    <span className="text-sm font-medium text-[#101820] dark:text-slate-200">
                      الإفصاح عن استخدام الذكاء الاصطناعي في التوليد
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.youtube.aiDisclosure}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          youtube: { ...s.youtube, aiDisclosure: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-[#F56A00]"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* 6. STYLE TAB */}
            {activeTab === 'style' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                    أسلوب كتابة السكريبت
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      patch((s) => ({
                        ...s,
                        style: { ...s.style, guide: DEFAULT_SCRIPT_GUIDE },
                      }))
                    }
                    className="flex items-center gap-1.5 rounded-[9px] border border-[#D3DAE1] px-3 py-1.5 text-xs font-medium text-[#4A5562] hover:bg-[#F7F9FA] dark:border-slate-700 dark:text-slate-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>استعادة دليل «عارف ليه؟»</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-300">
                      اسم السلسلة (Intro/Recap)
                    </label>
                    <input
                      type="text"
                      value={settings.style.series}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          style: { ...s.style, series: e.target.value },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-300">
                      التصنيف
                    </label>
                    <input
                      type="text"
                      value={settings.style.category}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          style: { ...s.style, category: e.target.value },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-300">
                      معدل الكلمات / ثانية
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="1.5"
                      max="4"
                      value={settings.style.wordsPerSecond}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          style: {
                            ...s.style,
                            wordsPerSecond: Number(e.target.value) || 2.35,
                          },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm tabular-nums text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-[#101820] dark:text-slate-300">
                    دليل الأسلوب التعليمي للذكاء الاصطناعي
                  </label>
                  <textarea
                    rows={11}
                    value={settings.style.guide}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        style: { ...s.style, guide: e.target.value },
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#D3DAE1] bg-white p-3.5 text-sm leading-relaxed text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-slate-200"
                  />
                </div>
              </div>
            )}

            {/* 7. LOOK & RENDER TAB */}
            {activeTab === 'look' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                    الشكل والرندر
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      patch((s) => ({
                        ...s,
                        look: { ...s.look, palette: DEFAULT_PALETTE },
                      }))
                    }
                    className="flex items-center gap-1.5 rounded-[9px] border border-[#D3DAE1] px-3 py-1.5 text-xs font-medium text-[#4A5562] hover:bg-[#F7F9FA] dark:border-slate-700 dark:text-slate-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>إعادة الألوان الافتراضية</span>
                  </button>
                </div>

                {/* App Theme switcher */}
                <div className="flex items-center justify-between rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-3.5 dark:border-slate-800 dark:bg-[#0C1014]">
                  <div>
                    <b className="block text-sm text-[#101820] dark:text-slate-200">
                      مظهر واجهة الاستوديو
                    </b>
                    <small className="text-xs text-[#7B8794] dark:text-slate-400">
                      التبديل بين المظهر الفاتح الأصلي لمبدع والمظهر الداكن
                    </small>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="inline-flex items-center gap-2 rounded-[9px] border border-[#D3DAE1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="h-3.5 w-3.5 text-[#F56A00]" />
                        <span>التبديل للفاتح</span>
                      </>
                    ) : (
                      <>
                        <Moon className="h-3.5 w-3.5 text-[#1B9DB5]" />
                        <span>التبديل للداكن</span>
                      </>
                    )}
                  </button>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-3.5 dark:border-slate-800 dark:bg-[#0C1014]">
                  <div>
                    <p className="text-sm font-semibold text-[#101820] dark:text-slate-200">
                      اعتماد ألوان الريفرنس تلقائياً
                    </p>
                    <p className="text-xs text-[#7B8794] dark:text-slate-400">
                      عند تحليل فيديو ريفرنس، تُستخدم لوحة الألوان المستخرجة منه بدلاً من الافتراضية.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.look.usePaletteFromReference}
                    onChange={(e) =>
                      patch((s) => ({
                        ...s,
                        look: { ...s.look, usePaletteFromReference: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#F56A00]"
                  />
                </label>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-300">
                      دقة التصدير (9:16)
                    </label>
                    <select
                      value={settings.look.scale}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          look: { ...s.look, scale: e.target.value as '1' | '1.5' },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    >
                      <option value="1">HD (720×1280) — سريع</option>
                      <option value="1.5">Full HD (1080×1920) — عالي الدقة</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#101820] dark:text-slate-300">
                      معدل الإطارات (FPS)
                    </label>
                    <select
                      value={settings.look.fps}
                      onChange={(e) =>
                        patch((s) => ({
                          ...s,
                          look: { ...s.look, fps: e.target.value as '30' | '60' },
                        }))
                      }
                      className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 text-sm text-[#101820] dark:border-slate-700 dark:bg-[#0C1014] dark:text-white"
                    >
                      <option value="30">30 إطار/ثانية</option>
                      <option value="60">60 إطار/ثانية</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(Object.keys(PALETTE_LABELS) as Array<keyof PaletteColors>).map((key) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 rounded-[10px] border border-[#E2E7EC] bg-[#F7F9FA] px-3 py-2 dark:border-slate-800 dark:bg-[#0C1014]"
                    >
                      <span className="text-xs font-medium text-[#101820] dark:text-slate-300">
                        {PALETTE_LABELS[key]}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs uppercase text-[#7B8794]" dir="ltr">
                          {settings.look.palette[key]}
                        </span>
                        <input
                          type="color"
                          value={settings.look.palette[key]}
                          onChange={(e) =>
                            patch((s) => ({
                              ...s,
                              look: {
                                ...s.look,
                                palette: {
                                  ...s.look.palette,
                                  [key]: e.target.value,
                                },
                              },
                            }))
                          }
                          className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 8. APPROVALS TAB */}
            {activeTab === 'approvals' && (
              <div className="space-y-4">
                <h2 className="text-[18px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                  الموافقات
                </h2>
                <p className="text-sm text-[#7B8794] dark:text-slate-400">
                  اختر المراحل التي يمر عليها خط الإنتاج تلقائياً مقابل المراحل التي تتوقف لمراجعتك اليدوية.
                </p>
                <div className="space-y-2.5">
                  {STAGE_ORDER.map((sid) => {
                    const auto = settings.approvals[sid];
                    return (
                      <label
                        key={sid}
                        className="flex cursor-pointer items-center justify-between rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] px-4 py-3 dark:border-slate-800 dark:bg-[#0C1014]"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#101820] dark:text-slate-200">
                            {STAGE_LABELS[sid]}
                          </p>
                          <p className="text-xs text-[#7B8794] dark:text-slate-400">
                            {auto
                              ? 'تمر تلقائياً إلى المرحلة التالية'
                              : 'تتوقف بانتظار موافقتك قبل المتابعة'}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={auto}
                          onChange={(e) =>
                            patch((s) => ({
                              ...s,
                              approvals: { ...s.approvals, [sid]: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 accent-[#F56A00]"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 9. ABOUT TAB */}
            {activeTab === 'about' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold text-[#101820] dark:text-[#F4F7FA]">
                    مبدع (Mobda3)
                  </h2>
                  <p className="mt-1 text-sm text-[#4A5562] dark:text-slate-400">
                    فيديو كامل من عنوان، أو من فيديو عجبك — استوديو ويب متكامل مدعوم بمحرك رسوم 9:16 وذكاء AI Studio والأدوات المحلية.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                  <div>
                    <p className="text-sm font-semibold text-[#101820] dark:text-slate-200">
                      الإصدار المثبت حالياً:{' '}
                      <span className="font-mono text-[#F56A00]" dir="ltr">
                        {currentVersion}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#7B8794] dark:text-slate-400">
                      إدارة التحديثات المستقبلية والنسخ الاحتياطية المحفوظة (تبقى محفوظة حتى تحذفها بنفسك).
                    </p>
                  </div>
                  {onOpenUpdates && (
                    <button
                      type="button"
                      onClick={onOpenUpdates}
                      className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#6088F8] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#4C74EA]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>التحديثات وإدارة الإصدار</span>
                    </button>
                  )}
                </div>

                <div className="rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
                  <p className="text-sm font-semibold text-[#101820] dark:text-slate-200">
                    مدرسة الذكاء الاصطناعي — Arabian AI School
                  </p>
                  <p className="mt-1 text-xs text-[#7B8794] dark:text-slate-400">
                    © 2026 مدرسة الذكاء الاصطناعي — Arabian AI School. جميع الحقوق محفوظة.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {[
                      { label: 'الموقع', url: 'https://arabianaischool.com/' },
                      { label: 'YouTube', url: 'https://www.youtube.com/@ArabianAiSchool' },
                      { label: 'Instagram', url: 'https://www.instagram.com/arabianaischool/' },
                      { label: 'Facebook', url: 'https://www.facebook.com/arabianaischool' },
                      { label: 'X', url: 'https://x.com/arabianaischool' },
                    ].map((lnk) => (
                      <a
                        key={lnk.label}
                        href={lnk.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-1.5 text-xs font-medium text-[#4A5562] hover:border-[#F56A00] hover:text-[#F56A00] dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-300"
                      >
                        <span>{lnk.label}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sticky floating save bar matching original Mobda3 UI */}
          <div className="sticky bottom-4 mt-4 flex items-center justify-end gap-3 rounded-[14px] border border-[#E2E7EC] bg-white/95 px-4 py-3 shadow-[0_2px_4px_rgba(16,24,32,.06),0_12px_32px_rgba(16,24,32,.10)] backdrop-blur-sm dark:border-slate-800 dark:bg-[#151C24]/95">
            <span className="text-xs text-[#7B8794] dark:text-slate-400">
              {savedNotice ? 'تم حفظ الإعدادات محلياً.' : 'الإعدادات تُحفظ فورياً عند التعديل.'}
            </span>
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ ...settings });
                setSavedNotice(true);
                setTimeout(() => setSavedNotice(false), 1800);
              }}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[#F56A00] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#D95E00]"
            >
              <Save className="h-4 w-4" />
              <span>احفظ</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
