import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Laptop,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AGENT_CARDS, CUSTOM_API_PRESETS } from '../data/defaultGuide';
import type { AgentId, AppSettings, SystemCapabilities } from '../types/mobda3';

interface AgentPickerProps {
  settings: AppSettings;
  capabilities: SystemCapabilities | null;
  detecting: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onRefreshCapabilities: (bridgeUrl?: string) => Promise<void>;
  onContinue: () => void;
}

const OPENROUTER_QUICK_MODELS = [
  'meta-llama/llama-3.3-70b-instruct:free',
  'deepseek/deepseek-chat:free',
  'openai/gpt-4o-mini',
  'anthropic/claude-3.5-sonnet',
];

export function AgentPicker({
  settings,
  capabilities,
  detecting,
  onUpdateSettings,
  onRefreshCapabilities,
  onContinue,
}: AgentPickerProps) {
  const selectedAgent: AgentId =
    settings.agent.mode === 'auto'
      ? capabilities?.recommendedAgent || 'aistudio'
      : settings.agent.mode;

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [showBridgePanel, setShowBridgePanel] = useState(settings.agent.useLocalBridge);

  const selectAgent = (id: AgentId) => {
    setTestResult(null);
    onUpdateSettings({
      ...settings,
      agent: {
        ...settings.agent,
        mode: id,
      },
    });
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const resp = await fetch('/api/system/test-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: selectedAgent,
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
        setTestResult({
          ok: false,
          message: data.error || 'تعذر الاتصال بالأداة المختارة.',
          latencyMs: data.latencyMs,
        });
      } else {
        setTestResult({
          ok: true,
          message: `تم الاتصال بنجاح بـ ${data.usedEngine} — الرد: "${data.reply}"`,
          latencyMs: data.latencyMs,
        });
        if (Array.isArray(data.availableModels) && data.availableModels.length > 0) {
          setDiscoveredModels(data.availableModels);
        }
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'فشل الاتصال بالخادم',
      });
    } finally {
      setTesting(false);
    }
  };

  const selectedCard = AGENT_CARDS.find((c) => c.id === selectedAgent);
  const selectedCap = capabilities?.agents?.[selectedAgent];

  return (
    <div className="mx-auto max-w-[820px] px-4 py-8 sm:px-6">
      {/* 3 Step Dots */}
      <div className="mb-4 flex items-center justify-center gap-1.5" aria-hidden="true">
        <span className="h-2 w-2 rounded-full bg-[#D3DAE1] dark:bg-slate-700" />
        <span className="h-2 w-2 rounded-full bg-[#D3DAE1] dark:bg-slate-700" />
        <span className="h-2 w-7 rounded-full bg-[#F56A00]" />
      </div>

      <div className="mb-6 text-center">
        <h1 className="text-[28px] font-bold tracking-tight text-[#101820] sm:text-[32px] dark:text-[#F4F7FA]">
          اختار المخ بتاعك
        </h1>
        <p className="mt-1.5 text-[15px] text-[#4A5562] dark:text-slate-400">
          مبدع بيدعم منصة AI Studio وManus Studio وOpenRouter وFreeLLMAPI وأي API خارجي أو أدوات جهازك المثبتة.
        </p>
      </div>

      <div className="rounded-[14px] border border-[#E2E7EC] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,32,.05),0_6px_24px_rgba(16,24,32,.06)] sm:p-6 dark:border-slate-800 dark:bg-[#151C24]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {AGENT_CARDS.map((card) => {
            const info = capabilities?.agents?.[card.id];
            const isSelected = selectedAgent === card.id;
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
                onClick={() => selectAgent(card.id)}
                className={`flex items-center gap-3 rounded-[14px] border-[1.5px] bg-white p-3.5 text-right transition-all dark:bg-[#0C1014] ${
                  isSelected
                    ? 'border-[#F56A00] shadow-[0_0_0_3px_rgba(245,106,0,0.12)]'
                    : 'border-[#E2E7EC] hover:border-[#D3DAE1] hover:shadow-sm dark:border-slate-800 dark:hover:border-slate-700'
                }`}
              >
                <div
                  className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[11px] text-[14px] font-extrabold text-white"
                  style={{ background: card.badgeBg, direction: 'ltr' }}
                >
                  {card.badgeText}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-bold text-[#101820] dark:text-[#F4F7FA]">
                    {card.name}
                  </div>
                  <div className="truncate text-[12px] text-[#7B8794] dark:text-slate-400">
                    {card.subtitle}
                  </div>
                </div>
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${tagClass}`}
                >
                  {tagText}
                </span>
              </button>
            );
          })}
        </div>

        {/* Configuration panel for selected external CLI or HTTP API */}
        {selectedAgent === 'manus' && (
          <div className="mt-4 space-y-2.5 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                  أمر تشغيل Manus Studio (اختياري)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.agent.manusCommand}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      agent: { ...settings.agent, manusCommand: e.target.value },
                    })
                  }
                  placeholder="manus -p (الافتراضي)"
                  className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                  الموديل (اختياري)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.agent.model}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      agent: { ...settings.agent, model: e.target.value },
                    })
                  }
                  placeholder="الافتراضي للوكيل"
                  className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                />
              </div>
            </div>
            <p className="text-xs text-[#7B8794] dark:text-slate-400">
              يعمل Manus Studio مثل Claude Code عبر سطر الأوامر أو من جهازك الشخصي باستخدام الجسر المحلي بالأسفل (من غير مفتاح API).
            </p>
          </div>
        )}

        {selectedAgent === 'openrouter' && (
          <div className="mt-4 space-y-3 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                موديل OpenRouter
              </label>
              <input
                type="text"
                dir="ltr"
                value={settings.agent.model}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    agent: { ...settings.agent, model: e.target.value },
                  })
                }
                placeholder="meta-llama/llama-3.3-70b-instruct:free"
                className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {OPENROUTER_QUICK_MODELS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        agent: { ...settings.agent, model: m },
                      })
                    }
                    className="rounded-lg border border-[#D3DAE1] bg-white px-2 py-1 font-mono text-[11px] text-[#4A5562] hover:border-[#F56A00] hover:text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-300"
                    dir="ltr"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {!selectedCap?.ready && (
              <div className="flex items-center gap-2 text-xs text-[#7A5600] dark:text-amber-300">
                <KeyRound className="h-3.5 w-3.5 shrink-0" />
                <span>
                  أضف المتغير <code dir="ltr">OPENROUTER_API_KEY</code> في إعدادات Secrets بالمنصة لتشغيل OpenRouter.
                </span>
              </div>
            )}
          </div>
        )}

        {selectedAgent === 'freellmapi' && (
          <div className="mt-4 grid grid-cols-1 gap-3 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-[#0C1014]">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                رابط FreeLLMAPI Endpoint
              </label>
              <input
                type="url"
                dir="ltr"
                value={settings.agent.freellmapiUrl}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    agent: { ...settings.agent, freellmapiUrl: e.target.value },
                  })
                }
                placeholder="https://apifreellm.com/api/chat"
                className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#101820] dark:text-slate-200">
                اسم الموديل (اختياري)
              </label>
              <input
                type="text"
                dir="ltr"
                value={settings.agent.model}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    agent: { ...settings.agent, model: e.target.value },
                  })
                }
                placeholder="default"
                className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
              />
            </div>
          </div>
        )}

        {selectedAgent === 'custom_api' && (() => {
          const activePreset = CUSTOM_API_PRESETS.find((p) => p.id === settings.agent.customApiPreset);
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
            <div className="mt-4 space-y-3 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-4 dark:border-slate-800 dark:bg-[#0C1014]">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#D4EBF2] bg-[#EDF8FA] px-3 py-2 text-xs text-[#0F5D6B] dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200">
                <span>
                  بديل كامل للإيجنت: يشغّل <b>تحليل الريفرنس، السكريبت، تصميم المشاهد، وبيانات النشر</b> مباشرة عبر الـ API.
                </span>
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
                      onUpdateSettings({
                        ...settings,
                        agent: {
                          ...settings.agent,
                          customApiPreset: presetId,
                          customApiUrl: found ? found.url : settings.agent.customApiUrl,
                          model: found ? found.defaultModel : settings.agent.model,
                        },
                      });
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
                    اسم الموديل (Model)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.agent.model}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        agent: { ...settings.agent, model: e.target.value },
                      })
                    }
                    placeholder="gpt-4o-mini / llama-3.3-70b-versatile"
                    className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                  />
                </div>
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
                    onUpdateSettings({
                      ...settings,
                      agent: { ...settings.agent, customApiUrl: e.target.value },
                    })
                  }
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-xs text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                />
                <p className="mt-1 text-[11.5px] text-[#7B8794] dark:text-slate-400">
                  اكتب الرابط الأساسي فقط مثل <code dir="ltr">https://api.openai.com/v1</code> وسيضيف الخادم <code dir="ltr">/chat/completions</code> تلقائياً.
                </p>
              </div>

              {/* Server-side API Key status row */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#E2E7EC] bg-white px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-[#151C24]">
                <div className="flex items-center gap-2 text-[#4A5562] dark:text-slate-300">
                  <KeyRound className={`h-4 w-4 shrink-0 ${presetKeyReady ? 'text-[#17A06B]' : 'text-[#C98A00]'}`} />
                  <span>
                    <strong className="font-semibold text-[#101820] dark:text-slate-100">Your unified API key</strong>{' '}
                    (على الخادم فقط):{' '}
                    <code dir="ltr" className="rounded bg-[#F4F6F8] px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                      {envVarName}
                    </code>
                    {!presetKeyReady && (
                      <span className="mr-1 text-[#7B8794]">— أضفه في Secrets بالمنصة أو ملف .env</span>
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
                          onUpdateSettings({
                            ...settings,
                            agent: { ...settings.agent, model: m },
                          })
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
                  onClick={handleTestConnection}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#1B9DB5] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#158398] disabled:opacity-50"
                >
                  {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  <span>{testing ? 'جارٍ اختبار الاتصال...' : 'اختبر الاتصال'}</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Custom command input when custom CLI is selected */}
        {selectedAgent === 'custom' && (
          <div className="mt-4 rounded-[10px] border border-[#E2E7EC] bg-[#F7F9FA] p-3.5 dark:border-slate-800 dark:bg-[#0C1014]">
            <label className="mb-1.5 block text-[13px] font-semibold text-[#101820] dark:text-slate-200">
              الأمر المخصص (يقرأ النص من stdin)
            </label>
            <input
              type="text"
              dir="ltr"
              value={settings.agent.customCommand}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  agent: { ...settings.agent, customCommand: e.target.value },
                })
              }
              placeholder="مثال: llm -m gpt-4o"
              className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-sm text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
            />
          </div>
        )}

        {/* Ollama / Model input */}
        {selectedAgent === 'ollama' && (
          <div className="mt-4 rounded-[10px] border border-[#E2E7EC] bg-[#F7F9FA] p-3.5 dark:border-slate-800 dark:bg-[#0C1014]">
            <label className="mb-1.5 block text-[13px] font-semibold text-[#101820] dark:text-slate-200">
              اسم الموديل المحلي في Ollama
            </label>
            <input
              type="text"
              dir="ltr"
              value={settings.agent.model}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  agent: { ...settings.agent, model: e.target.value },
                })
              }
              placeholder="qwen2.5:7b"
              className="w-full rounded-[10px] border border-[#D3DAE1] bg-white px-3 py-2 font-mono text-sm text-[#101820] focus:border-[#1B9DB5] focus:outline-none dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
            />
          </div>
        )}

        {/* Local Bridge Connection */}
        <div className="mt-4 rounded-[12px] border border-[#E2E7EC] bg-[#F7F9FA] p-3.5 dark:border-slate-800 dark:bg-[#0C1014]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowBridgePanel((v) => !v)}
              className="flex items-center gap-2 text-[13.5px] font-semibold text-[#101820] dark:text-slate-200"
            >
              <Laptop className="h-4 w-4 text-[#1B9DB5]" />
              <span>عندك أدوات مثبتة على جهازك (Claude Code / Codex / Ollama / faster-whisper)؟</span>
            </button>
            <button
              type="button"
              onClick={() => void onRefreshCapabilities(settings.agent.bridgeUrl)}
              disabled={detecting}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#D3DAE1] bg-white px-2.5 py-1 text-xs font-medium text-[#4A5562] hover:border-[#1B9DB5] hover:text-[#101820] disabled:opacity-50 dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${detecting ? 'animate-spin' : ''}`} />
              <span>فحص الأدوات</span>
            </button>
          </div>

          {showBridgePanel && (
            <div className="mt-3 space-y-3 border-t border-[#E2E7EC] pt-3 text-[13px] text-[#4A5562] dark:border-slate-800 dark:text-slate-400">
              <p>
                بدل ما تعيد تنزيل أي أداة، شغّل ملف الجسر المحلي الخفيف على جهازك عشان «مبدع» يربط أدواتك الموجودة فوراً:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/system/bridge-script"
                  download="mobda3-local-bridge.mjs"
                  className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-1.5 text-xs font-semibold text-[#101820] hover:border-[#F56A00] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                >
                  <Download className="h-3.5 w-3.5 text-[#F56A00]" />
                  <span>تحميل جسر الجهاز المحلي</span>
                </a>
                <code
                  dir="ltr"
                  className="rounded-[8px] bg-[#101820] px-2.5 py-1.5 text-xs text-slate-100"
                >
                  node mobda3-local-bridge.mjs
                </code>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                <input
                  type="url"
                  dir="ltr"
                  value={settings.agent.bridgeUrl}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      agent: { ...settings.agent, bridgeUrl: e.target.value },
                    })
                  }
                  placeholder="http://127.0.0.1:4199"
                  className="rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-1.5 font-mono text-xs text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-white"
                />
                <label className="flex cursor-pointer items-center gap-2 rounded-[9px] border border-[#D3DAE1] bg-white px-3 py-1.5 text-xs font-semibold text-[#101820] dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={settings.agent.useLocalBridge}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        agent: { ...settings.agent, useLocalBridge: e.target.checked },
                      })
                    }
                    className="h-4 w-4 accent-[#F56A00]"
                  />
                  <span>استخدام جسر جهازي</span>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Live test result */}
        {testResult && (
          <div
            className={`mt-4 flex items-center gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[13.5px] ${
              testResult.ok
                ? 'border-[#BFE6D4] bg-[#E6F6EF] text-[#0E6B47] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'border-[#F3C4C4] bg-[#FDECEC] text-[#9B2121] dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span className="flex-1">{testResult.message}</span>
            {typeof testResult.latencyMs === 'number' && (
              <span className="font-mono text-xs tabular-nums opacity-80" dir="ltr">
                {testResult.latencyMs}ms
              </span>
            )}
          </div>
        )}

        {/* Bottom action row */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E7EC] pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#D3DAE1] bg-white px-4 py-2.5 text-[14px] font-semibold text-[#101820] transition-colors hover:bg-[#F7F9FA] disabled:opacity-50 dark:border-slate-700 dark:bg-[#0C1014] dark:text-white dark:hover:bg-slate-800"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#F56A00]" />
            ) : (
              <Sparkles className="h-4 w-4 text-[#4A5562] dark:text-slate-300" />
            )}
            <span>
              {testing
                ? `جارٍ اختبار ${selectedCard?.name || ''}...`
                : 'جرّب الاتصال'}
            </span>
          </button>

          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center gap-2 rounded-[10px] bg-[#F56A00] px-7 py-2.5 text-[15px] font-bold text-white shadow-sm transition-colors hover:bg-[#D95E00]"
          >
            <span>التالي</span>
          </button>
        </div>
      </div>

      {/* Quick links */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] text-[#7B8794] dark:text-slate-400">
        <span>روابط الأدوات:</span>
        {AGENT_CARDS.filter((c) => c.installUrl).map((c) => (
          <a
            key={c.id}
            href={c.installUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[#1B9DB5] hover:underline"
          >
            <span>{c.name}</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        ))}
      </div>
    </div>
  );
}
