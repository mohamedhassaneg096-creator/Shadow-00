export type StageId =
  | 'reference'
  | 'script'
  | 'voice'
  | 'timing'
  | 'storyboard'
  | 'render';

export type ViewStageId = StageId | 'publish';

export type StageStatus =
  | 'idle'
  | 'running'
  | 'review'
  | 'done'
  | 'error'
  | 'skipped';

export type AccentTone = 'a' | 'b' | 'o' | 'g' | 'u';

export type AgentId =
  | 'aistudio'
  | 'manus'
  | 'openrouter'
  | 'freellmapi'
  | 'custom_api'
  | 'claude'
  | 'codex'
  | 'gemini_cli'
  | 'ollama'
  | 'custom';

export type TranscriptionProvider =
  | 'auto'
  | 'gemini'
  | 'faster_whisper'
  | 'whisper_cli'
  | 'aligned_fast';

export interface DetectedToolInfo {
  id: string;
  name: string;
  installed: boolean;
  ready: boolean;
  version?: string;
  path?: string;
  source: 'cloud' | 'server' | 'bridge';
  note?: string;
}

export interface SystemCapabilities {
  checkedAt: string;
  bridgeConnected: boolean;
  bridgeUrl?: string;
  agents: Record<AgentId, DetectedToolInfo>;
  transcribers: Record<Exclude<TranscriptionProvider, 'auto'>, DetectedToolInfo>;
  media: {
    ffmpeg: DetectedToolInfo;
    playwright: DetectedToolInfo;
  };
  recommendedAgent: AgentId;
  recommendedTranscriber: Exclude<TranscriptionProvider, 'auto'>;
  apiKeysStatus?: {
    gemini: boolean;
    unified?: boolean;
    openrouter: boolean;
    freellmapi: boolean;
    openai: boolean;
    groq: boolean;
    deepseek: boolean;
    together: boolean;
    mistral: boolean;
    custom: boolean;
  };
  serverOpenAiBaseUrl?: string;
}

export interface PaletteColors {
  bg: string;
  card: string;
  film: string;
  el: string;
  tx: string;
  tx2: string;
  a: string;
  b: string;
  o: string;
  g: string;
  skin: string;
}

export interface ReferenceInput {
  kind: 'url' | 'file';
  url?: string;
  name?: string;
  mimeType?: string;
  size?: number;
  duration?: number;
  width?: number;
  height?: number;
  frames?: Array<{ t: number; dataUrl: string }>;
}

export interface ReferenceBrief {
  summary: string;
  liked: string;
  hookStyle: string;
  visualStyle: string;
  pacing: string;
  structure: string[];
  voiceTone: string;
  doThis: string[];
  avoid: string[];
  palette: PaletteColors;
}

export interface ReferenceAnalysis {
  items: Array<{
    name: string;
    topic?: string;
    url?: string;
    duration: number;
    shots: number;
    avgShot: number;
    wps?: number;
    vertical: boolean;
    width: number;
    height: number;
    frames: Array<{ t: number; dataUrl: string }>;
  }>;
  brief: ReferenceBrief;
}

export interface ScriptData {
  title: string;
  script: string;
  sources: string[];
  hook?: string;
}

export interface WordTiming {
  w: string;
  s: number;
  e: number;
  weak?: boolean;
}

export type SceneType =
  | 'intro'
  | 'question'
  | 'world'
  | 'concept'
  | 'process'
  | 'compare'
  | 'stat'
  | 'symbol'
  | 'recap'
  | 'body'
  | 'zoom'
  | 'flow'
  | 'cycle'
  | 'timeline'
  | 'chart'
  | 'layers'
  | 'cards'
  | 'meter'
  | 'stock';

export interface StoryboardScene {
  type: SceneType;
  at: number;
  icon?: string;
  hero?: { icon?: string; side?: string[]; svg?: string };
  ring?: { x?: number; y?: number; r?: number; word: number };
  svg?: string;
  camera?: Array<{ word: number; cx?: number; cy?: number; zoom?: number }>;
  labels?: Array<{
    word: number;
    until?: number;
    text: string;
    x: number;
    y: number;
    to?: [number, number];
    size?: number;
    color?: 'a' | 'b' | 'o' | 'g' | 'tx' | 'tx2';
  }>;
  iconBox?: { name: string; word: number };
  items?: Array<Record<string, any>>;
  steps?: Array<{ icon?: string; text: string; word: number }>;
  left?: { icon?: string; text: string; word: number };
  right?: { icon?: string; text: string; word: number };
  wrong?: 'left' | 'right';
  wrongWord?: number;
  verdictWord?: number;
  kind?: 'big' | 'counter' | 'bar' | 'waffle';
  value?: number | string;
  unit?: string;
  label?: string;
  color?: 'a' | 'b' | 'o' | 'g' | 'tx';
  word?: number;
  symbol?: string;
  sub?: string;
  subWord?: number;
  titleFrom?: number;
  icons?: string[];
  stat?: { big: string; text: string };
  points?: string[];
  extra?: string;
  organs?: Array<{ name: string; word: number; label?: string; tone?: string }>;
  tint?: { tone?: string; word: number };
  flow?: {
    what?: 'heat' | 'flow' | string;
    dir?: 'in' | 'out';
    tone?: string;
    word: number;
    until?: number;
  };
  levels?: Array<{ icon: string; label?: string; word: number }>;
  from?: { icon: string; label?: string; word?: number };
  to?: { icon: string; label?: string; word?: number };
  barrier?: { label?: string; word?: number; pass?: number };
  tone?: string;
  speed?: number;
  stages?: Array<{ icon: string; label?: string; word: number }>;
  center?: string;
  events?: Array<{ year?: string; icon?: string; text: string; word: number }>;
  bars?: Array<{ label: string; value: number; icon?: string; tone?: string; word: number }>;
  layers?: Array<{ label: string; icon?: string; tone?: string; word: number }>;
  probe?: { depth: number; tone?: string; word: number };
  min?: number;
  max?: number;
  src?: string;
  mediaKind?: 'image' | 'video';
  t0?: number;
  t1?: number;
  wEnd?: number;
}

export interface StoryboardData {
  scenes: StoryboardScene[];
  accents: Array<[number, AccentTone]>;
}

export interface ReelComposition {
  words: WordTiming[];
  duration: number;
  storyboard: StoryboardData;
  look: {
    series: string;
    category: string;
    palette: PaletteColors;
    font: {
      family: string;
    };
  };
}

export interface LogEntry {
  t: string;
  msg: string;
}

export interface StageState {
  status: StageStatus;
  error?: string;
  skipped?: boolean;
  log: LogEntry[];
}

export interface PublishState {
  status: 'idle' | 'running' | 'done' | 'error';
  title: string;
  description: string;
  privacy: 'private' | 'unlisted' | 'public';
  tags: string;
  shortsTag: boolean;
  aiDisclosure: boolean;
  url?: string;
  error?: string;
  log: LogEntry[];
}

export interface Project {
  id: string;
  topic: string;
  title: string;
  mode: 'title' | 'ref';
  seconds: number;
  notes: string;
  refs: ReferenceInput[];
  refNotes: string;
  refLang: 'ar' | 'en';
  voiceProvider: 'gemini' | 'uploaded';
  voiceName: 'Charon' | 'Kore' | 'Puck' | 'Fenrir' | 'Zephyr';
  uploadedAudio?: boolean;
  audioDuration?: number;
  wps?: number;
  reference?: ReferenceAnalysis;
  script?: ScriptData;
  words?: WordTiming[];
  duration?: number;
  storyboard?: StoryboardData;
  storyboardWarnings?: string[];
  hasAudio?: boolean;
  hasVideo?: boolean;
  stages: Record<StageId, StageState>;
  publish: PublishState;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  agent: {
    mode: 'auto' | AgentId;
    model: string;
    timeoutMinutes: number;
    customCommand: string;
    bridgeUrl: string;
    useLocalBridge: boolean;
    manusCommand: string;
    freellmapiUrl: string;
    customApiUrl: string;
    customApiPreset: 'custom' | 'openai' | 'openrouter' | 'groq' | 'deepseek' | 'together' | 'mistral';
  };
  transcription: {
    provider: TranscriptionProvider;
    modelSize: 'tiny' | 'base' | 'small' | 'medium';
    computeType: 'int8' | 'float16';
  };
  higgsfield: {
    enabled: boolean;
    endpointUrl: string;
  };
  voice: {
    provider: 'gemini' | 'uploaded';
    voiceName: 'Charon' | 'Kore' | 'Puck' | 'Fenrir' | 'Zephyr';
    stylePrompt: string;
  };
  style: {
    series: string;
    category: string;
    wordsPerSecond: number;
    guide: string;
  };
  look: {
    usePaletteFromReference: boolean;
    palette: PaletteColors;
    scale: '1' | '1.5';
    fps: '30' | '60';
  };
  approvals: Record<StageId, boolean>;
  youtube: {
    privacy: 'private' | 'unlisted' | 'public';
    tags: string;
    shortsTag: boolean;
    aiDisclosure: boolean;
  };
}

export interface UpdateSourceConfig {
  repo: string;
  branch: string;
}

export interface UpdateBackupItem {
  id: string;
  version: string;
  createdAt: string;
  displayTime: string;
  fileCount: number;
  sizeBytes: number;
  note?: string;
}

export interface UpdateCheckResult {
  ok: boolean;
  currentVersion: string;
  latestVersion?: string;
  latestCommitSha?: string;
  commitMessage?: string;
  publishedAt?: string;
  updateAvailable: boolean;
  source: UpdateSourceConfig;
  error?: string;
}

export interface UpdateStatusResponse {
  currentVersion: string;
  source: UpdateSourceConfig;
  backups: UpdateBackupItem[];
}

