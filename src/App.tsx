import { useCallback, useEffect, useRef, useState } from 'react';
import { Globe, X, Youtube } from 'lucide-react';
import { AgentPicker } from './components/AgentPicker';
import { Header, type AppRoute, type SettingsTabId } from './components/Header';
import { NewProjectView } from './components/NewProjectView';
import { ProjectsView } from './components/ProjectsView';
import { ProjectWorkspace } from './components/ProjectWorkspace';
import { SettingsView } from './components/SettingsView';
import { UpdatesModal } from './components/UpdatesModal';
import { runPipelineFrom, STAGE_ORDER } from './lib/pipelineRunner';
import {
  createNewProject,
  deleteProjectMedia,
  loadOnboardingDone,
  loadProjects,
  loadSettings,
  loadSubscribeDismissed,
  loadTheme,
  saveAudioBlob,
  saveOnboardingDone,
  saveProjects,
  saveSettings,
  saveSubscribeDismissed,
  saveTheme,
} from './lib/storage';
import type {
  AppSettings,
  Project,
  ReferenceInput,
  StageId,
  SystemCapabilities,
  ViewStageId,
} from './types/mobda3';

const SCHOOL_SOCIAL_LINKS = [
  { label: 'الموقع', url: 'https://arabianaischool.com/', icon: 'web' },
  { label: 'YouTube', url: 'https://www.youtube.com/@ArabianAiSchool', icon: 'youtube' },
  { label: 'Instagram', url: 'https://www.instagram.com/arabianaischool/', icon: 'instagram' },
  { label: 'Facebook', url: 'https://www.facebook.com/arabianaischool', icon: 'facebook' },
  { label: 'X', url: 'https://x.com/arabianaischool', icon: 'x' },
] as const;

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    loadOnboardingDone() ? 'new' : 'agent-picker'
  );
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('agent');
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [subDismissed, setSubDismissed] = useState<boolean>(() =>
    loadSubscribeDismissed()
  );
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [detectingCaps, setDetectingCaps] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [appVersion, setAppVersion] = useState('1.4.3');

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<ViewStageId>('script');
  const [runningProjectId, setRunningProjectId] = useState<string | null>(null);
  const [scriptStreamText, setScriptStreamText] = useState('');
  const [renderProgress, setRenderProgress] = useState<{
    pct: number;
    currentSec: number;
    totalSec: number;
  } | null>(null);
  const [renderFrameUrl, setRenderFrameUrl] = useState<string | null>(null);

  const projectsRef = useRef<Project[]>(projects);
  projectsRef.current = projects;

  const abortRef = useRef<AbortController | null>(null);

  const refreshCapabilities = useCallback(
    async (customBridgeUrl?: string) => {
      setDetectingCaps(true);
      try {
        const bUrl =
          customBridgeUrl !== undefined
            ? customBridgeUrl
            : settings.agent.useLocalBridge
            ? settings.agent.bridgeUrl
            : '';
        const q = bUrl ? `?bridgeUrl=${encodeURIComponent(bUrl)}` : '';
        const resp = await fetch(`/api/system/detect${q}`);
        if (resp.ok) {
          const data = (await resp.json()) as SystemCapabilities;
          setCapabilities(data);
        }
      } catch {
        // silent network probe failure
      } finally {
        setDetectingCaps(false);
      }
    },
    [settings.agent.bridgeUrl, settings.agent.useLocalBridge]
  );

  useEffect(() => {
    void refreshCapabilities();
  }, [refreshCapabilities]);

  useEffect(() => {
    fetch('/api/updates/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.currentVersion) {
          setAppVersion(String(data.currentVersion));
        }
      })
      .catch(() => {
        // silent initial version check
      });
  }, []);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveTheme(theme);
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  const updateProjectById = useCallback(
    (projectId: string, updater: (prev: Project) => Project) => {
      setProjects((prevList) => {
        const nextList = prevList.map((p) => (p.id === projectId ? updater(p) : p));
        projectsRef.current = nextList;
        return nextList;
      });
    },
    []
  );

  const startPipeline = useCallback(
    async (
      projectId: string,
      fromStage: StageId,
      opts: { singleStageOnly?: boolean } = {}
    ) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setRunningProjectId(projectId);
      setScriptStreamText('');
      setRenderProgress(null);
      setRenderFrameUrl(null);

      try {
        await runPipelineFrom(
          fromStage,
          settings,
          {
            getProject: () => projectsRef.current.find((p) => p.id === projectId),
            updateProject: (updater) => updateProjectById(projectId, updater),
            onActiveStageChange: (st) => {
              setActiveStage(st);
              if (st !== 'render') setRenderProgress(null);
            },
            onScriptStream: (txt) => setScriptStreamText(txt),
            onRenderProgress: (pct, currentSec, totalSec) =>
              setRenderProgress({ pct, currentSec, totalSec }),
            onRenderFrame: (url) => setRenderFrameUrl(url),
            signal: controller.signal,
          },
          opts
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setRunningProjectId(null);
          setRenderProgress(null);
        }
      }
    },
    [settings, updateProjectById]
  );

  const handleCreateProject = async (params: {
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
  }) => {
    const project = createNewProject({
      topic: params.topic,
      mode: params.mode,
      seconds: params.seconds,
      notes: params.notes,
      refs: params.refs,
      refNotes: params.refNotes,
      refLang: params.refLang,
      voiceProvider: params.voiceProvider,
      voiceName: params.voiceName,
      defaultYoutube: settings.youtube,
    });

    if (params.voiceProvider === 'uploaded' && params.uploadedAudioFile) {
      await saveAudioBlob(project.id, params.uploadedAudioFile);
      project.hasAudio = true;
      project.uploadedAudio = true;
      project.audioDuration = params.uploadedAudioDuration || params.seconds;
    }

    const nextList = [project, ...projectsRef.current];
    projectsRef.current = nextList;
    setProjects(nextList);
    setActiveProjectId(project.id);
    setActiveStage(params.mode === 'ref' || params.refs.length > 0 ? 'reference' : 'script');
    setRoute('workspace');

    const startStage: StageId =
      params.mode === 'ref' || params.refs.length > 0 ? 'reference' : 'reference';
    void startPipeline(project.id, startStage);
  };

  const handleOpenProject = (id: string) => {
    const found = projects.find((p) => p.id === id);
    if (!found) return;
    setActiveProjectId(id);

    const focusStage =
      STAGE_ORDER.find((s) =>
        ['review', 'running', 'error'].includes(found.stages[s]?.status || '')
      ) ||
      STAGE_ORDER.find((s) => found.stages[s]?.status !== 'done') ||
      'render';
    setActiveStage(focusStage);
    setRoute('workspace');
  };

  const handleDeleteProject = async (id: string) => {
    if (runningProjectId === id) {
      abortRef.current?.abort();
    }
    await deleteProjectMedia(id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProjectId === id) {
      setActiveProjectId(null);
      setRoute('projects');
    }
  };

  const handleApproveAndContinue = (stage: StageId) => {
    if (!activeProjectId) return;
    updateProjectById(activeProjectId, (prev) => ({
      ...prev,
      stages: {
        ...prev.stages,
        [stage]: {
          ...prev.stages[stage],
          status: 'done',
        },
      },
      updatedAt: new Date().toISOString(),
    }));
    const idx = STAGE_ORDER.indexOf(stage);
    const nextStage = idx >= 0 && idx < STAGE_ORDER.length - 1 ? STAGE_ORDER[idx + 1] : null;
    if (nextStage) {
      void startPipeline(activeProjectId, nextStage);
    }
  };

  const activeProject = projects.find((p) => p.id === activeProjectId);

  return (
    <div className="flex min-h-screen flex-col text-[#101820] transition-colors dark:text-[#F4F7FA]">
      <Header
        route={route}
        projectCount={projects.length}
        theme={theme}
        settings={settings}
        capabilities={capabilities}
        currentVersion={appVersion}
        onNavigate={(r) => setRoute(r)}
        onOpenSettingsTab={(tabId) => {
          setSettingsTab(tabId);
          setRoute('settings');
        }}
        onOpenUpdates={() => setUpdatesOpen(true)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      {/* Subscribe Reminder Banner */}
      {!subDismissed && (
        <div
          className="border-b border-[#FFD9D9] dark:border-red-900/40"
          style={{
            background:
              theme === 'dark'
                ? 'linear-gradient(90deg, rgba(127,29,29,0.22), rgba(21,28,36,0.9))'
                : 'linear-gradient(90deg, #fff5f5, #ffffff)',
          }}
        >
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-3 px-4 py-2 sm:px-6">
            <Youtube className="h-[22px] w-[22px] shrink-0 text-[#FF0033]" />
            <p className="flex-1 text-[13.5px] font-semibold text-[#101820] dark:text-slate-200">
              متنساش تشترك في قناة مدرسة الذكاء الاصطناعي على يوتيوب
            </p>
            <a
              href="https://www.youtube.com/@ArabianAiSchool?sub_confirmation=1"
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[9px] bg-[#FF0033] px-3.5 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#e0002d]"
            >
              <span>اشترك في القناة</span>
            </a>
            <button
              type="button"
              aria-label="إغلاق التذكير"
              onClick={() => {
                setSubDismissed(true);
                saveSubscribeDismissed(true);
              }}
              className="rounded p-1 text-[#7B8794] hover:bg-black/5 hover:text-[#101820] dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 pb-12">
        {route === 'agent-picker' && (
          <AgentPicker
            settings={settings}
            capabilities={capabilities}
            detecting={detectingCaps}
            onUpdateSettings={setSettings}
            onRefreshCapabilities={refreshCapabilities}
            onContinue={() => {
              saveOnboardingDone(true);
              setRoute('new');
            }}
          />
        )}

        {route === 'new' && (
          <NewProjectView
            settings={settings}
            capabilities={capabilities}
            onOpenAgentPicker={() => setRoute('agent-picker')}
            onCreateProject={handleCreateProject}
          />
        )}

        {route === 'projects' && (
          <ProjectsView
            projects={projects}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            onCreateNew={() => setRoute('new')}
          />
        )}

        {route === 'settings' && (
          <SettingsView
            settings={settings}
            activeTab={settingsTab}
            theme={theme}
            capabilities={capabilities}
            detecting={detectingCaps}
            currentVersion={appVersion}
            onTabChange={setSettingsTab}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onRefreshCapabilities={refreshCapabilities}
            onUpdateSettings={setSettings}
            onOpenUpdates={() => setUpdatesOpen(true)}
          />
        )}

        {route === 'workspace' && activeProject && (
          <ProjectWorkspace
            project={activeProject}
            settings={settings}
            activeStage={activeStage}
            isPipelineRunning={runningProjectId === activeProject.id}
            scriptStreamText={scriptStreamText}
            renderProgress={
              runningProjectId === activeProject.id ? renderProgress : null
            }
            renderFrameUrl={
              runningProjectId === activeProject.id ? renderFrameUrl : null
            }
            onSelectStage={setActiveStage}
            onUpdateProject={(updater) => updateProjectById(activeProject.id, updater)}
            onRunFromStage={(st, opts) => void startPipeline(activeProject.id, st, opts)}
            onApproveAndContinue={handleApproveAndContinue}
            onStopPipeline={() => abortRef.current?.abort()}
            onBackToProjects={() => setRoute('projects')}
          />
        )}
      </main>

      {/* Arabian AI School Footer */}
      <footer className="border-t border-[#E2E7EC] bg-white/75 dark:border-slate-800/80 dark:bg-[#0C1014]/80">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 text-[13px] text-[#7B8794] sm:px-6 dark:text-slate-400">
          <span>© 2026 مدرسة الذكاء الاصطناعي — Arabian AI School. جميع الحقوق محفوظة.</span>
          <nav className="flex items-center gap-1.5" aria-label="روابط السوشيال">
            {SCHOOL_SOCIAL_LINKS.map((lnk) => (
              <a
                key={lnk.label}
                href={lnk.url}
                target="_blank"
                rel="noreferrer"
                title={lnk.label}
                aria-label={lnk.label}
                className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border border-[#E2E7EC] bg-white text-[#4A5562] transition-colors hover:border-[#F56A00] hover:text-[#F56A00] dark:border-slate-800 dark:bg-[#151C24] dark:text-slate-300"
              >
                {lnk.icon === 'web' && <Globe className="h-4 w-4" />}
                {lnk.icon === 'youtube' && <Youtube className="h-4 w-4" />}
                {lnk.icon === 'instagram' && (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2">
                    <rect x="3" y="3" width="18" height="18" rx="5" />
                    <circle cx="12" cy="12" r="4" />
                    <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
                  </svg>
                )}
                {lnk.icon === 'facebook' && (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                    <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
                  </svg>
                )}
                {lnk.icon === 'x' && (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                )}
              </a>
            ))}
          </nav>
        </div>
      </footer>

      <UpdatesModal
        open={updatesOpen}
        onClose={() => setUpdatesOpen(false)}
        onVersionChanged={setAppVersion}
      />
    </div>
  );
}
