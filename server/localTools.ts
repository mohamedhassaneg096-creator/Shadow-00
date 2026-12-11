import { execFile, spawn } from 'node:child_process';
import net from 'node:net';
import { promisify } from 'node:util';
import type { AgentId, DetectedToolInfo, SystemCapabilities, TranscriptionProvider } from '../src/types/mobda3';

const execFileAsync = promisify(execFile);

export function validateExternalApiUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('رابط الـ API غير صالح.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('يجب أن يبدأ رابط الـ API الخارجي بـ https:// للأمان.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('لا يُسمح بالاتصال بعناوين محلية أو داخلية من الخادم. استخدم الجسر المحلي لأدوات جهازك.');
  }
  const ipVer = net.isIP(host);
  if (ipVer === 4) {
    const [a, b] = host.split('.').map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      throw new Error('لا يُسمح بالاتصال بعناوين الشبكة الخاصة أو الـ Metadata من الخادم.');
    }
  } else if (ipVer === 6) {
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      throw new Error('لا يُسمح بالاتصال بعناوين IPv6 الداخلية من الخادم.');
    }
  }
  return parsed;
}

export function validateBridgeUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== '127.0.0.1' && host !== 'localhost') return null;
    return parsed;
  } catch {
    return null;
  }
}

async function probeBinary(
  bin: string,
  args: string[],
  displayName: string
): Promise<DetectedToolInfo> {
  try {
    const whichCmd = process.platform === 'win32' ? 'where' : 'which';
    const { stdout: pathOut } = await execFileAsync(whichCmd, [bin], { timeout: 2000 });
    const resolvedPath = pathOut.split(/\r?\n/)[0]?.trim() || bin;
    let version = '';
    try {
      const { stdout: verOut, stderr: verErr } = await execFileAsync(bin, args, { timeout: 2500 });
      version = (verOut || verErr || '').split(/\r?\n/)[0]?.trim().slice(0, 60) || '';
    } catch {
      version = 'متاح';
    }
    return {
      id: bin,
      name: displayName,
      installed: true,
      ready: true,
      version,
      path: resolvedPath,
      source: 'server',
    };
  } catch {
    return {
      id: bin,
      name: displayName,
      installed: false,
      ready: false,
      source: 'server',
      note: 'غير مثبت على الخادم الحالي',
    };
  }
}

async function probePythonModule(
  moduleName: string,
  displayName: string
): Promise<DetectedToolInfo> {
  const pythonBins = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  for (const py of pythonBins) {
    try {
      const { stdout } = await execFileAsync(
        py,
        ['-c', `import ${moduleName}; print(getattr(${moduleName}, '__version__', 'ready'))`],
        { timeout: 3000 }
      );
      return {
        id: moduleName,
        name: displayName,
        installed: true,
        ready: true,
        version: stdout.trim() || 'ready',
        path: py,
        source: 'server',
      };
    } catch {
      // try next python binary
    }
  }
  return {
    id: moduleName,
    name: displayName,
    installed: false,
    ready: false,
    source: 'server',
    note: 'غير مثبت على الخادم الحالي',
  };
}

export async function detectHostCapabilities(
  hasGeminiKey: boolean,
  bridgeUrl?: string
): Promise<SystemCapabilities> {
  const [claude, codex, geminiCli, manusBin, manusStudioBin, ollama, fasterWhisper, whisperCli, ffmpeg] =
    await Promise.all([
      probeBinary('claude', ['--version'], 'Claude Code CLI'),
      probeBinary('codex', ['--version'], 'OpenAI Codex CLI'),
      probeBinary('gemini', ['--version'], 'Gemini CLI'),
      probeBinary('manus', ['--version'], 'Manus Studio'),
      probeBinary('manus-studio', ['--version'], 'Manus Studio'),
      probeBinary('ollama', ['--version'], 'Ollama'),
      probePythonModule('faster_whisper', 'faster-whisper'),
      probeBinary('whisper', ['--help'], 'OpenAI Whisper CLI'),
      probeBinary('ffmpeg', ['-version'], 'FFmpeg'),
    ]);

  const manus: DetectedToolInfo = manusBin.installed ? manusBin : manusStudioBin;

  let playwrightReady = false;
  try {
    await import.meta.resolve?.('playwright-core');
    playwrightReady = true;
  } catch {
    playwrightReady = false;
  }

  const hasOpenRouterKey = Boolean(process.env.OPENROUTER_API_KEY);
  const hasFreeLlmKey = Boolean(process.env.FREELLMAPI_KEY);
  const hasCustomApiKey = Boolean(
    process.env.CUSTOM_LLM_API_KEY ||
      process.env.GROQ_API_KEY ||
      process.env.DEEPSEEK_API_KEY ||
      process.env.TOGETHER_API_KEY ||
      process.env.MISTRAL_API_KEY ||
      process.env.OPENAI_API_KEY
  );

  const caps: SystemCapabilities = {
    checkedAt: new Date().toISOString(),
    bridgeConnected: false,
    bridgeUrl,
    agents: {
      aistudio: {
        id: 'aistudio',
        name: 'منصة AI Studio (المدمج)',
        installed: true,
        ready: hasGeminiKey,
        version: 'gemini-4-hydrogen',
        source: 'cloud',
        note: hasGeminiKey ? 'مُفعّل وجاهز فوراً' : 'يحتاج مفتاح GEMINI_API_KEY على الخادم',
      },
      manus,
      openrouter: {
        id: 'openrouter',
        name: 'OpenRouter',
        installed: true,
        ready: hasOpenRouterKey,
        version: 'OpenRouter v1',
        source: 'cloud',
        note: hasOpenRouterKey
          ? 'مُفعّل وجاهز عبر OPENROUTER_API_KEY'
          : 'أضف OPENROUTER_API_KEY في إعدادات Secrets بالمنصة',
      },
      freellmapi: {
        id: 'freellmapi',
        name: 'FreeLLMAPI',
        installed: true,
        ready: true,
        version: 'FreeLLMAPI',
        source: 'cloud',
        note: hasFreeLlmKey
          ? 'مُفعّل بمفتاح FREELLMAPI_KEY'
          : 'جاهز (يدعم المسار المجاني أو مفتاح FREELLMAPI_KEY)',
      },
      custom_api: {
        id: 'custom_api',
        name: 'أي API أخرى',
        installed: true,
        ready: hasCustomApiKey,
        version: 'OpenAI-Compatible',
        source: 'cloud',
        note: hasCustomApiKey
          ? 'مفتاح المزود مضبوط على الخادم'
          : 'أضف مفتاح المزود (مثل GROQ_API_KEY أو CUSTOM_LLM_API_KEY) في Secrets',
      },
      claude,
      codex,
      gemini_cli: geminiCli,
      ollama,
      custom: {
        id: 'custom',
        name: 'أمر مخصص (CLI)',
        installed: true,
        ready: true,
        source: 'server',
        note: 'يقرأ النص من stdin أو يتصل بالرابط المحلي',
      },
    },
    transcribers: {
      gemini: {
        id: 'gemini',
        name: 'Gemini 3.5 Transcribe (المدمج)',
        installed: true,
        ready: hasGeminiKey,
        version: 'gemini-3.5-transcribe',
        source: 'cloud',
        note: 'يعمل مباشرة بدون تثبيت محلي',
      },
      faster_whisper: fasterWhisper,
      whisper_cli: whisperCli,
      aligned_fast: {
        id: 'aligned_fast',
        name: 'محرك المزامنة النصية الفوري',
        installed: true,
        ready: true,
        version: 'built-in',
        source: 'cloud',
        note: 'مزامنة سريعة مباشرة مع السكريبت',
      },
    },
    media: {
      ffmpeg,
      playwright: {
        id: 'playwright',
        name: 'Playwright Chromium',
        installed: playwrightReady,
        ready: playwrightReady,
        source: 'server',
      },
    },
    recommendedAgent: 'aistudio',
    recommendedTranscriber: 'gemini',
  };

  // Optional check against local bridge on localhost
  const safeBridge = bridgeUrl ? validateBridgeUrl(bridgeUrl) : null;
  if (safeBridge) {
    try {
      const cleanUrl = safeBridge.toString().replace(/\/+$/, '');
      const resp = await fetch(`${cleanUrl}/detect`, {
        signal: AbortSignal.timeout(2000),
      });
      if (resp.ok) {
        const remote = (await resp.json()) as Partial<SystemCapabilities>;
        caps.bridgeConnected = true;
        if (remote.agents) {
          for (const key of ['manus', 'claude', 'codex', 'gemini_cli', 'ollama'] as AgentId[]) {
            if (remote.agents[key]?.installed) {
              caps.agents[key] = { ...remote.agents[key], source: 'bridge' };
            }
          }
        }
        if (remote.transcribers) {
          for (const key of ['faster_whisper', 'whisper_cli'] as Array<
            Exclude<TranscriptionProvider, 'auto'>
          >) {
            if (remote.transcribers[key]?.installed) {
              caps.transcribers[key] = { ...remote.transcribers[key], source: 'bridge' };
            }
          }
        }
      }
    } catch {
      caps.bridgeConnected = false;
    }
  }

  // Recommend best ready agent (prefer AI Studio if ready, else first installed CLI)
  if (caps.agents.aistudio.ready) {
    caps.recommendedAgent = 'aistudio';
  } else {
    const firstLocal = (['manus', 'claude', 'codex', 'gemini_cli', 'ollama'] as AgentId[]).find(
      (k) => caps.agents[k].installed
    );
    caps.recommendedAgent = firstLocal || 'aistudio';
  }

  // Recommend faster_whisper if already installed locally (zero re-download!), else Gemini Transcribe
  if (caps.transcribers.faster_whisper.installed) {
    caps.recommendedTranscriber = 'faster_whisper';
  } else if (caps.transcribers.gemini.ready) {
    caps.recommendedTranscriber = 'gemini';
  } else if (caps.transcribers.whisper_cli.installed) {
    caps.recommendedTranscriber = 'whisper_cli';
  } else {
    caps.recommendedTranscriber = 'aligned_fast';
  }

  return caps;
}

export function runStdinCommand(
  command: string,
  args: string[],
  stdinText: string,
  timeoutMs = 180_000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`انتهت مهلة تنفيذ الأداة (${Math.round(timeoutMs / 1000)} ثانية).`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout.trim()) {
        resolve(stdout.trim());
      } else {
        reject(new Error(stderr.trim() || `خرج الأمر برمز ${code}`));
      }
    });

    child.stdin.write(stdinText);
    child.stdin.end();
  });
}

function extractTextFromApiResponse(data: any): string {
  if (!data) return '';
  if (typeof data === 'string') return data.trim();
  const choice = data.choices?.[0];
  if (choice?.message?.content) return String(choice.message.content).trim();
  if (choice?.text) return String(choice.text).trim();
  if (typeof data.response === 'string') return data.response.trim();
  if (typeof data.reply === 'string') return data.reply.trim();
  if (typeof data.text === 'string') return data.text.trim();
  if (typeof data.output === 'string') return data.output.trim();
  if (Array.isArray(data.output) && data.output[0]?.content?.[0]?.text) {
    return String(data.output[0].content[0].text).trim();
  }
  if (typeof data.message === 'string') return data.message.trim();
  return '';
}

function resolveCustomApiKey(preset?: string): string | undefined {
  if (preset === 'groq' && process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY;
  if (preset === 'deepseek' && process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;
  if (preset === 'together' && process.env.TOGETHER_API_KEY) return process.env.TOGETHER_API_KEY;
  if (preset === 'mistral' && process.env.MISTRAL_API_KEY) return process.env.MISTRAL_API_KEY;
  if (preset === 'openai' && process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  return (
    process.env.CUSTOM_LLM_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.DEEPSEEK_API_KEY ||
    process.env.TOGETHER_API_KEY ||
    process.env.MISTRAL_API_KEY ||
    process.env.OPENAI_API_KEY
  );
}

export async function runExternalAgentPrompt(params: {
  agentId: AgentId;
  prompt: string;
  model?: string;
  customCommand?: string;
  bridgeUrl?: string;
  useLocalBridge?: boolean;
  timeoutMinutes?: number;
  manusCommand?: string;
  freellmapiUrl?: string;
  customApiUrl?: string;
  customApiPreset?: string;
}): Promise<{ text: string; engine: string }> {
  const timeoutMs = Math.max(30_000, (params.timeoutMinutes || 5) * 60_000);

  // HTTP API-based agents (server-side proxy with Secrets env keys + SSRF URL validation)
  if (params.agentId === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      throw new Error('أضف مفتاح OPENROUTER_API_KEY في إعدادات Secrets بالمنصة أولاً.');
    }
    const model = params.model?.trim() || 'meta-llama/llama-3.3-70b-instruct:free';
    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL || 'https://mobda3.studio',
        'X-Title': 'Mobda3 Studio',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: params.prompt }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || `خطأ من OpenRouter (${resp.status})`);
    }
    const text = extractTextFromApiResponse(data);
    if (!text) throw new Error('لم يُرجع OpenRouter أي نص.');
    return { text, engine: `OpenRouter (${model})` };
  }

  if (params.agentId === 'freellmapi') {
    const endpoint = validateExternalApiUrl(
      params.freellmapiUrl || process.env.FREELLMAPI_BASE || 'https://apifreellm.com/api/chat'
    );
    const apiKey = process.env.FREELLMAPI_KEY;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const model = params.model?.trim() || 'default';
    const resp = await fetch(endpoint.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        message: params.prompt,
        messages: [{ role: 'user', content: params.prompt }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || data?.error || `خطأ من FreeLLMAPI (${resp.status})`);
    }
    const text = extractTextFromApiResponse(data);
    if (!text) throw new Error('لم يُرجع FreeLLMAPI أي نص.');
    return { text, engine: `FreeLLMAPI (${endpoint.hostname})` };
  }

  if (params.agentId === 'custom_api') {
    const rawUrl = (params.customApiUrl || process.env.CUSTOM_LLM_API_BASE || '').trim();
    if (!rawUrl) {
      throw new Error('يرجى إدخال رابط الـ API المتوافق أولاً.');
    }
    const endpoint = validateExternalApiUrl(rawUrl);
    const apiKey = resolveCustomApiKey(params.customApiPreset);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const model = params.model?.trim() || 'gpt-4o-mini';
    const resp = await fetch(endpoint.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: params.prompt }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || data?.message || `خطأ من الـ API (${resp.status})`);
    }
    const text = extractTextFromApiResponse(data);
    if (!text) throw new Error('لم يُرجع الـ API أي نص.');
    return { text, engine: `API خارجي (${endpoint.hostname})` };
  }

  if (params.useLocalBridge && params.bridgeUrl) {
    const safeBridge = validateBridgeUrl(params.bridgeUrl);
    if (!safeBridge) {
      throw new Error('رابط الجسر المحلي غير صالح (يجب أن يكون 127.0.0.1 أو localhost).');
    }
    const cleanUrl = safeBridge.toString().replace(/\/+$/, '');
    const resp = await fetch(`${cleanUrl}/run-agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: params.agentId,
        prompt: params.prompt,
        model: params.model,
        customCommand: params.customCommand,
        manusCommand: params.manusCommand,
        timeoutMs,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await resp.json()) as { text?: string; engine?: string; error?: string };
    if (!resp.ok || !data.text) {
      throw new Error(data.error || 'تعذر تنفيذ الطلب عبر الجسر المحلي');
    }
    return { text: data.text, engine: data.engine || `${params.agentId} (جسر محلي)` };
  }

  if (params.agentId === 'manus') {
    const rawCmd = (params.manusCommand || '').trim();
    if (rawCmd) {
      const parts = rawCmd.split(/\s+/);
      const out = await runStdinCommand(parts[0], parts.slice(1), params.prompt, timeoutMs);
      return { text: out, engine: `Manus Studio (${parts[0]})` };
    }
    const args = ['-p'];
    if (params.model) args.push('--model', params.model);
    const out = await runStdinCommand('manus', args, params.prompt, timeoutMs);
    return { text: out, engine: 'Manus Studio CLI' };
  }

  if (params.agentId === 'claude') {
    const args = ['-p'];
    if (params.model) args.push('--model', params.model);
    const out = await runStdinCommand('claude', args, params.prompt, timeoutMs);
    return { text: out, engine: 'Claude Code CLI' };
  }

  if (params.agentId === 'codex') {
    const args = ['exec'];
    if (params.model) args.push('--model', params.model);
    args.push('-');
    const out = await runStdinCommand('codex', args, params.prompt, timeoutMs);
    return { text: out, engine: 'Codex CLI' };
  }

  if (params.agentId === 'gemini_cli') {
    const args = params.model ? ['-m', params.model] : [];
    const out = await runStdinCommand('gemini', args, params.prompt, timeoutMs);
    return { text: out, engine: 'Gemini CLI' };
  }

  if (params.agentId === 'ollama') {
    const modelName = params.model?.trim() || 'qwen2.5:7b';
    const out = await runStdinCommand('ollama', ['run', modelName], params.prompt, timeoutMs);
    return { text: out, engine: `Ollama (${modelName})` };
  }

  if (params.agentId === 'custom') {
    const raw = (params.customCommand || '').trim();
    if (!raw) throw new Error('يرجى كتابة الأمر المخصص أولاً في الإعدادات.');
    const parts = raw.split(/\s+/);
    const cmd = parts[0];
    const args = parts.slice(1);
    const out = await runStdinCommand(cmd, args, params.prompt, timeoutMs);
    return { text: out, engine: `أمر مخصص (${cmd})` };
  }

  throw new Error('لم يتم تحديد وكيل خارجي صالح.');
}

export const LOCAL_BRIDGE_SCRIPT = `// جسر مبدع المحلي (Mobda3 Local Bridge)
// شغّله على جهازك لربط أدواتك المثبتة مسبقاً (Claude Code / Codex / Gemini CLI / Ollama / faster-whisper)
// التشغيل: node mobda3-local-bridge.mjs
import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const PORT = 4199;

async function hasBin(bin, args = ['--version']) {
  try {
    const whichCmd = process.platform === 'win32' ? 'where' : 'which';
    const { stdout } = await execFileAsync(whichCmd, [bin], { timeout: 2000 });
    let version = '';
    try {
      const r = await execFileAsync(bin, args, { timeout: 2500 });
      version = (r.stdout || r.stderr || '').split(/\\r?\\n/)[0].trim();
    } catch {}
    return { id: bin, installed: true, ready: true, version, path: stdout.split(/\\r?\\n/)[0].trim() };
  } catch {
    return { id: bin, installed: false, ready: false };
  }
}

async function hasFasterWhisper() {
  for (const py of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) {
    try {
      const { stdout } = await execFileAsync(py, ['-c', 'import faster_whisper; print(getattr(faster_whisper, "__version__", "ready"))'], { timeout: 3000 });
      return { id: 'faster_whisper', name: 'faster-whisper', installed: true, ready: true, version: stdout.trim(), path: py };
    } catch {}
  }
  return { id: 'faster_whisper', name: 'faster-whisper', installed: false, ready: false };
}

function runStdin(cmd, args, input, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    let out = '', err = '';
    const t = setTimeout(() => { child.kill(); reject(new Error('Timeout')); }, timeoutMs);
    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => err += d);
    child.on('error', e => { clearTimeout(t); reject(e); });
    child.on('close', c => { clearTimeout(t); c === 0 && out.trim() ? resolve(out.trim()) : reject(new Error(err || 'Exit ' + c)); });
    child.stdin.write(input);
    child.stdin.end();
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.url === '/detect') {
    const [manusA, manusB, claude, codex, gemini_cli, ollama, faster_whisper, whisper_cli] = await Promise.all([
      hasBin('manus'), hasBin('manus-studio'), hasBin('claude'), hasBin('codex'), hasBin('gemini'), hasBin('ollama'), hasFasterWhisper(), hasBin('whisper', ['--help'])
    ]);
    const manus = manusA.installed ? manusA : manusB;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ agents: { manus, claude, codex, gemini_cli, ollama }, transcribers: { faster_whisper, whisper_cli } }));
    return;
  }

  if (req.url === '/run-agent' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const { agentId, prompt, model, customCommand, manusCommand, timeoutMs } = JSON.parse(body || '{}');
        let text = '';
        if (agentId === 'manus') {
          if (manusCommand && manusCommand.trim()) {
            const [mc, ...ma] = manusCommand.trim().split(/\\s+/);
            text = await runStdin(mc, ma, prompt, timeoutMs);
          } else {
            text = await runStdin('manus', model ? ['-p', '--model', model] : ['-p'], prompt, timeoutMs);
          }
        }
        else if (agentId === 'claude') text = await runStdin('claude', model ? ['-p', '--model', model] : ['-p'], prompt, timeoutMs);
        else if (agentId === 'codex') text = await runStdin('codex', model ? ['exec', '--model', model, '-'] : ['exec', '-'], prompt, timeoutMs);
        else if (agentId === 'gemini_cli') text = await runStdin('gemini', model ? ['-m', model] : [], prompt, timeoutMs);
        else if (agentId === 'ollama') text = await runStdin('ollama', ['run', model || 'qwen2.5:7b'], prompt, timeoutMs);
        else if (agentId === 'custom' && customCommand) {
          const [c, ...a] = customCommand.trim().split(/\\s+/);
          text = await runStdin(c, a, prompt, timeoutMs);
        } else throw new Error('أداة غير مدعومة');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text, engine: agentId + ' (جهازك)' }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Mobda3 Local Bridge running at http://127.0.0.1:' + PORT);
});
`;
