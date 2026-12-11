import { Moon, RefreshCw, Sun } from 'lucide-react';
import { AGENT_CARDS } from '../data/defaultGuide';
import type { AppSettings, SystemCapabilities } from '../types/mobda3';

export type AppRoute = 'new' | 'projects' | 'settings' | 'workspace' | 'agent-picker';
export type SettingsTabId =
  | 'agent'
  | 'voice'
  | 'transcription'
  | 'higgsfield'
  | 'youtube'
  | 'style'
  | 'look'
  | 'approvals'
  | 'about';

interface HeaderProps {
  route: AppRoute;
  projectCount: number;
  theme: 'dark' | 'light';
  settings: AppSettings;
  capabilities: SystemCapabilities | null;
  currentVersion: string;
  onNavigate: (route: 'new' | 'projects' | 'settings') => void;
  onOpenSettingsTab: (tab: SettingsTabId) => void;
  onOpenUpdates: () => void;
  onToggleTheme: () => void;
}

export function Header({
  route,
  projectCount,
  theme,
  settings,
  capabilities,
  currentVersion,
  onNavigate,
  onOpenSettingsTab,
  onOpenUpdates,
  onToggleTheme,
}: HeaderProps) {
  const effectiveAgent =
    settings.agent.mode === 'auto'
      ? capabilities?.recommendedAgent || 'aistudio'
      : settings.agent.mode;
  const agentInfo = capabilities?.agents?.[effectiveAgent];
  const agentCard = AGENT_CARDS.find((c) => c.id === effectiveAgent);
  const agentReady = agentInfo?.ready ?? effectiveAgent === 'aistudio';

  const effectiveTrans =
    settings.transcription.provider === 'auto'
      ? capabilities?.recommendedTranscriber || 'gemini'
      : settings.transcription.provider;
  const transInfo = capabilities?.transcribers?.[effectiveTrans];
  const transLabel =
    effectiveTrans === 'faster_whisper'
      ? 'faster-whisper'
      : effectiveTrans === 'whisper_cli'
      ? 'Whisper CLI'
      : effectiveTrans === 'aligned_fast'
      ? 'مزامنة فورية'
      : 'Gemini Transcribe';

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E7EC] bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0C1014]/90">
      <div className="mx-auto flex max-w-[1260px] flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate('new')}
          className="flex shrink-0 items-center gap-2.5 text-right transition-opacity hover:opacity-90"
        >
          <div className="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-[#E2E7EC] bg-white shadow-xs dark:border-slate-700 dark:bg-[#151C24]">
            <svg viewBox="0 0 36 36" className="h-7 w-7" aria-hidden="true">
              <circle cx="18" cy="18" r="15" fill="none" stroke="#1B9DB5" strokeWidth="2.2" />
              <path
                d="M11 22c2-7 6-11 11-11 2.2 0 3.7 1.4 3.7 3.3 0 2.5-2.6 4.7-6.7 5.7"
                fill="none"
                stroke="#F56A00"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle cx="24" cy="23" r="2.2" fill="#101820" className="dark:fill-white" />
            </svg>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-[15px] font-bold text-[#101820] dark:text-[#F4F7FA]">
              مبدع
            </span>
            <span className="text-[12px] text-[#7B8794] dark:text-slate-400">
              مدرسة الذكاء الاصطناعي
            </span>
          </div>
        </button>

        {/* Segmented Navigation Tabs */}
        <nav
          aria-label="التنقل"
          className="flex items-center gap-1 rounded-[12px] border border-[#E2E7EC] bg-[#F4F6F8] p-1 sm:mr-2 dark:border-slate-800 dark:bg-[#151C24]"
        >
          <button
            type="button"
            onClick={() => onNavigate('new')}
            className={`rounded-[9px] px-3.5 py-1.5 text-[14px] font-medium whitespace-nowrap transition-all ${
              route === 'new' || route === 'agent-picker'
                ? 'bg-white font-semibold text-[#101820] shadow-xs dark:bg-[#0C1014] dark:text-white'
                : 'text-[#4A5562] hover:bg-white/60 hover:text-[#101820] dark:text-slate-300 dark:hover:bg-slate-800/60'
            }`}
          >
            فيديو جديد
          </button>

          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className={`flex items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[14px] font-medium whitespace-nowrap transition-all ${
              route === 'projects' || route === 'workspace'
                ? 'bg-white font-semibold text-[#101820] shadow-xs dark:bg-[#0C1014] dark:text-white'
                : 'text-[#4A5562] hover:bg-white/60 hover:text-[#101820] dark:text-slate-300 dark:hover:bg-slate-800/60'
            }`}
          >
            <span>مشاريعي</span>
            {projectCount > 0 && (
              <span className="rounded-full bg-[#E2E7EC] px-1.5 py-0.2 text-[11px] font-semibold tabular-nums text-[#4A5562] dark:bg-slate-800 dark:text-slate-300">
                {projectCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={`rounded-[9px] px-3.5 py-1.5 text-[14px] font-medium whitespace-nowrap transition-all ${
              route === 'settings'
                ? 'bg-white font-semibold text-[#101820] shadow-xs dark:bg-[#0C1014] dark:text-white'
                : 'text-[#4A5562] hover:bg-white/60 hover:text-[#101820] dark:text-slate-300 dark:hover:bg-slate-800/60'
            }`}
          >
            الإعدادات
          </button>
        </nav>

        {/* Interactive Status Shortcuts + Theme Switch */}
        <div className="mr-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenSettingsTab('agent')}
            title="إعدادات المخ (الإيجنت)"
            className="hidden items-center gap-1.5 rounded-full border border-[#E2E7EC] bg-[#F7F9FA] px-2.5 py-1 text-[12px] font-medium text-[#4A5562] transition-colors hover:border-[#F56A00] hover:text-[#101820] lg:inline-flex dark:border-slate-800 dark:bg-[#151C24] dark:text-slate-300"
          >
            <span
              className={`h-[7px] w-[7px] rounded-full ${
                agentReady ? 'bg-[#17A06B]' : 'bg-[#D93A3A]'
              }`}
            />
            <span>{agentCard?.name || 'AI Studio'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSettingsTab('transcription')}
            title="إعدادات التفريغ"
            className="hidden items-center gap-1.5 rounded-full border border-[#E2E7EC] bg-[#F7F9FA] px-2.5 py-1 text-[12px] font-medium text-[#4A5562] transition-colors hover:border-[#1B9DB5] hover:text-[#101820] xl:inline-flex dark:border-slate-800 dark:bg-[#151C24] dark:text-slate-300"
          >
            <span
              className={`h-[7px] w-[7px] rounded-full ${
                transInfo?.ready ? 'bg-[#17A06B]' : 'bg-[#C98A00]'
              }`}
            />
            <span>تفريغ: {transLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSettingsTab('higgsfield')}
            title="إعدادات Higgsfield"
            className="hidden items-center gap-1.5 rounded-full border border-[#E2E7EC] bg-[#F7F9FA] px-2.5 py-1 text-[12px] font-medium text-[#4A5562] transition-colors hover:border-[#1B9DB5] hover:text-[#101820] xl:inline-flex dark:border-slate-800 dark:bg-[#151C24] dark:text-slate-300"
          >
            <span
              className={`h-[7px] w-[7px] rounded-full ${
                settings.higgsfield.enabled ? 'bg-[#17A06B]' : 'bg-[#7B8794]'
              }`}
            />
            <span>Higgsfield {settings.higgsfield.enabled ? 'مُفعّل' : 'مقفول'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSettingsTab('youtube')}
            title="إعدادات النشر على يوتيوب"
            className="hidden items-center gap-1.5 rounded-full border border-[#E2E7EC] bg-[#F7F9FA] px-2.5 py-1 text-[12px] font-medium text-[#4A5562] transition-colors hover:border-[#F56A00] hover:text-[#101820] lg:inline-flex dark:border-slate-800 dark:bg-[#151C24] dark:text-slate-300"
          >
            <span className="h-[7px] w-[7px] rounded-full bg-[#1B9DB5]" />
            <span>يوتيوب</span>
          </button>

          <button
            type="button"
            onClick={onOpenUpdates}
            title="التحديثات وإدارة الإصدار"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E7EC] bg-[#F7F9FA] px-3 py-1 text-[12px] font-semibold text-[#101820] transition-colors hover:border-[#6095FF] hover:text-[#1B9DB5] dark:border-slate-700 dark:bg-[#151C24] dark:text-slate-200 dark:hover:border-[#6095FF]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#6095FF]" />
            <span>التحديثات</span>
            <span className="font-mono text-[11px] text-[#7B8794] dark:text-slate-400" dir="ltr">
              {currentVersion}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
            aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E2E7EC] bg-[#F7F9FA] text-[#4A5562] transition-colors hover:border-[#F56A00] hover:text-[#101820] dark:border-slate-800 dark:bg-[#151C24] dark:text-slate-300"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
