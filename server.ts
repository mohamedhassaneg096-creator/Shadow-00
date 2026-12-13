import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  detectHostCapabilities,
  extractJsonObject,
  listOpenAiCompatibleModels,
  LOCAL_BRIDGE_SCRIPT,
  runExternalAgentPrompt,
  runStdinCommand,
  validateExternalApiUrl,
} from './server/localTools';
import {
  applyUpdateFromGithub,
  applyUpdateFromZipBuffer,
  checkForUpdates,
  createBackupSnapshot,
  deleteBackup,
  getBackupArchivePath,
  getUpdateStatus,
  restoreBackup,
  setUpdateSource,
} from './server/updatesManager';
import type { AgentId, TranscriptionProvider } from './src/types/mobda3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function requireApiKey(res: express.Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'مفتاح GEMINI_API_KEY غير مضبوط. يرجى إضافته من إعدادات Secrets في المنصة.',
    });
    return false;
  }
  return true;
}

function getErrMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function resolvePipelineAgent(agentConfig: any): Promise<{
  useExternal: boolean;
  agentId: AgentId;
}> {
  const requested = String(agentConfig?.mode || 'auto');
  if (requested === 'aistudio') {
    return { useExternal: false, agentId: 'aistudio' };
  }
  if (requested !== 'auto') {
    return { useExternal: true, agentId: requested as AgentId };
  }
  // auto mode: use AI Studio if GEMINI_API_KEY exists, otherwise automatically use ready API/agent replacement
  if (process.env.GEMINI_API_KEY) {
    return { useExternal: false, agentId: 'aistudio' };
  }
  const caps = await detectHostCapabilities(false, agentConfig?.bridgeUrl);
  if (caps.recommendedAgent !== 'aistudio') {
    return { useExternal: true, agentId: caps.recommendedAgent };
  }
  return { useExternal: false, agentId: 'aistudio' };
}

function buildExternalAgentArgs(agentId: AgentId, agentConfig: any) {
  return {
    agentId,
    model: agentConfig?.model,
    customCommand: agentConfig?.customCommand,
    timeoutMinutes: agentConfig?.timeoutMinutes,
    bridgeUrl: agentConfig?.bridgeUrl,
    useLocalBridge: Boolean(agentConfig?.useLocalBridge),
    manusCommand: agentConfig?.manusCommand,
    freellmapiUrl: agentConfig?.freellmapiUrl,
    customApiUrl: agentConfig?.customApiUrl,
    customApiPreset: agentConfig?.customApiPreset,
  };
}

function wavDurationSeconds(buf: Buffer): number {
  if (buf.length <= 44) return 0;
  // Standard Gemini unary TTS output is 24kHz mono 16-bit PCM WAV (48000 bytes/sec)
  const byteRate = buf.readUInt32LE(28);
  const effectiveByteRate = byteRate > 0 ? byteRate : 48000;
  return Math.max(0.5, Number(((buf.length - 44) / effectiveByteRate).toFixed(2)));
}

function alignWordsToDuration(
  rawText: string,
  totalDuration: number
): Array<{ w: string; s: number; e: number; weak?: boolean }> {
  const tokens = rawText
    .replace(/\r\n/g, '\n')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) return [];

  const dur = Math.max(1.5, totalDuration);
  const weights = tokens.map((w) => {
    const cleanLen = Math.max(2, w.replace(/[.,،؟?!…"«»()]/g, '').length);
    let pause = 0;
    if (/[.؟?!…]$/.test(w)) pause = 2.6;
    else if (/[،,:]$/.test(w)) pause = 1.4;
    return cleanLen + pause;
  });

  const sumW = weights.reduce((a, b) => a + b, 0) || tokens.length;
  const leadPad = Math.min(0.18, dur * 0.03);
  const tailPad = Math.min(0.25, dur * 0.04);
  const usable = Math.max(0.8, dur - leadPad - tailPad);

  let cursor = leadPad;
  return tokens.map((w, idx) => {
    const segDur = (weights[idx] / sumW) * usable;
    const s = Number(cursor.toFixed(3));
    const e = Number((cursor + segDur).toFixed(3));
    cursor += segDur;
    return { w, s, e };
  });
}

const app = express();
app.use(express.json({ limit: '50mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
  });
});

// System detection (never downloads or installs anything; probes existing tools only)
app.get('/api/system/detect', async (req, res) => {
  try {
    const bridgeUrl = typeof req.query.bridgeUrl === 'string' ? req.query.bridgeUrl : undefined;
    const caps = await detectHostCapabilities(Boolean(process.env.GEMINI_API_KEY), bridgeUrl);
    res.json(caps);
  } catch (err) {
    res.status(500).json({ error: `تعذر فحص الأدوات: ${getErrMessage(err)}` });
  }
});

app.get('/api/system/bridge-script', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="mobda3-local-bridge.mjs"');
  res.send(LOCAL_BRIDGE_SCRIPT);
});

app.post('/api/system/test-agent', async (req, res) => {
  const started = Date.now();
  try {
    const {
      agentId = 'auto',
      model = '',
      customCommand = '',
      bridgeUrl = '',
      useLocalBridge = false,
      timeoutMinutes = 2,
      manusCommand = '',
      freellmapiUrl = '',
      customApiUrl = '',
      customApiPreset = 'custom',
    } = req.body || {};

    let target: AgentId = agentId === 'auto' ? 'aistudio' : (agentId as AgentId);
    if (agentId === 'auto') {
      const caps = await detectHostCapabilities(Boolean(process.env.GEMINI_API_KEY), bridgeUrl);
      target = caps.recommendedAgent;
    }

    if (target === 'aistudio') {
      if (!requireApiKey(res)) return;
      const response = await ai.models.generateContent({
        model: model || 'gemini-4-hydrogen',
        contents: 'أجب بكلمة واحدة فقط: جاهز',
      });
      const reply = (response.text ?? '').trim() || 'جاهز';
      res.json({
        ok: true,
        agentId: 'aistudio',
        usedEngine: `منصة AI Studio (${model || 'gemini-4-hydrogen'})`,
        reply,
        latencyMs: Date.now() - started,
      });
      return;
    }

    const out = await runExternalAgentPrompt({
      agentId: target,
      prompt: 'أجب بكلمة واحدة فقط: جاهز',
      model,
      customCommand,
      timeoutMinutes: Math.min(2, Number(timeoutMinutes) || 2),
      bridgeUrl,
      useLocalBridge: Boolean(useLocalBridge),
      manusCommand,
      freellmapiUrl,
      customApiUrl,
      customApiPreset,
    });

    let availableModels: string[] = [];
    if (target === 'custom_api' && (customApiUrl || process.env.OPENAI_BASE_URL)) {
      availableModels = await listOpenAiCompatibleModels({
        baseUrl: customApiUrl || process.env.OPENAI_BASE_URL || '',
        preset: customApiPreset,
      }).catch(() => []);
    } else if (target === 'openrouter') {
      availableModels = await listOpenAiCompatibleModels({
        baseUrl: 'https://openrouter.ai/api/v1',
        preset: 'openrouter',
      }).catch(() => []);
    }

    res.json({
      ok: true,
      agentId: target,
      usedEngine: out.engine,
      reply: out.text.slice(0, 120),
      availableModels,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: `فشل اختبار الاتصال: ${getErrMessage(err)}`,
      latencyMs: Date.now() - started,
    });
  }
});

app.post('/api/system/test-transcriber', async (req, res) => {
  const started = Date.now();
  try {
    const { provider = 'auto', bridgeUrl = '' } = req.body || {};
    const caps = await detectHostCapabilities(Boolean(process.env.GEMINI_API_KEY), bridgeUrl);
    const chosen: Exclude<TranscriptionProvider, 'auto'> =
      provider === 'auto' ? caps.recommendedTranscriber : provider;
    const info = caps.transcribers[chosen];
    if (!info || !info.ready) {
      res.status(400).json({
        ok: false,
        error: `أداة التفريغ (${info?.name || chosen}) غير متاحة أو غير مثبتة حالياً.`,
      });
      return;
    }
    res.json({
      ok: true,
      provider: chosen,
      name: info.name,
      version: info.version || 'جاهز',
      source: info.source,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: getErrMessage(err) });
  }
});

app.post('/api/system/test-higgsfield', async (req, res) => {
  const started = Date.now();
  try {
    const { endpointUrl = 'https://higgsfield.ai/mcp' } = req.body || {};
    const safeUrl = validateExternalApiUrl(String(endpointUrl));
    const resp = await fetch(safeUrl.toString(), {
      method: 'HEAD',
      signal: AbortSignal.timeout(4000),
    }).catch(() => null);
    res.json({
      ok: true,
      reachable: Boolean(resp),
      status: resp?.status || 0,
      endpointUrl: safeUrl.toString(),
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: getErrMessage(err) });
  }
});

// Updates & Version Backup Management APIs (old backups stay until user explicitly deletes them)
app.get('/api/updates/status', (_req, res) => {
  try {
    res.json(getUpdateStatus());
  } catch (err) {
    res.status(500).json({ error: getErrMessage(err) });
  }
});

app.post('/api/updates/source', (req, res) => {
  try {
    const { repo = '', branch = 'main' } = req.body || {};
    res.json(setUpdateSource(repo, branch));
  } catch (err) {
    res.status(400).json({ error: getErrMessage(err) });
  }
});

app.post('/api/updates/check', async (_req, res) => {
  try {
    const result = await checkForUpdates();
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: getErrMessage(err), updateAvailable: false });
  }
});

app.post('/api/updates/backup', async (req, res) => {
  try {
    const { version, note } = req.body || {};
    const out = await createBackupSnapshot(version, note || 'نسخة احتياطية يدوية');
    res.json(out);
  } catch (err) {
    res.status(500).json({ error: getErrMessage(err) });
  }
});

app.post('/api/updates/restore', async (req, res) => {
  try {
    const { backupId = '' } = req.body || {};
    const out = await restoreBackup(String(backupId));
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: getErrMessage(err) });
  }
});

app.delete('/api/updates/backup/:id', (req, res) => {
  try {
    const out = deleteBackup(String(req.params.id || ''));
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: getErrMessage(err) });
  }
});

app.get('/api/updates/backup/:id/download', (req, res) => {
  try {
    const { path: filePath, filename } = getBackupArchivePath(String(req.params.id || ''));
    res.download(filePath, filename);
  } catch (err) {
    res.status(404).json({ error: getErrMessage(err) });
  }
});

app.post('/api/updates/install-github', async (req, res) => {
  try {
    const { targetVersion } = req.body || {};
    const out = await applyUpdateFromGithub(targetVersion);
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: getErrMessage(err) });
  }
});

app.post('/api/updates/upload', async (req, res) => {
  try {
    const { zipBase64 = '', version = '', note = '' } = req.body || {};
    if (!zipBase64 || typeof zipBase64 !== 'string') {
      res.status(400).json({ error: 'يرجى إرفاق ملف التحديث بصيغة ZIP.' });
      return;
    }
    const buf = Buffer.from(zipBase64, 'base64');
    if (buf.length > 35 * 1024 * 1024) {
      res.status(400).json({ error: 'حجم ملف التحديث كبير جداً (الحد الأقصى 35 ميجابايت).' });
      return;
    }
    const out = await applyUpdateFromZipBuffer(
      buf,
      String(version || '').trim() || '1.4.4',
      note || 'نسخة تلقائية قبل التحديث من ملف'
    );
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: getErrMessage(err) });
  }
});

// 1. Analyze Reference Videos / Topic
app.post('/api/pipeline/reference', async (req, res) => {
  try {
    const { topic, refs = [], refNotes = '', refLang = 'ar', defaultPalette, agentConfig } = req.body || {};
    const resolvedAgent = await resolvePipelineAgent(agentConfig);

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    const imageDataUrls: string[] = [];

    for (const r of refs as Array<{
      kind: string;
      url?: string;
      name?: string;
      frames?: Array<{ t: number; dataUrl: string }>;
    }>) {
      if (r.frames && r.frames.length > 0) {
        for (const frame of r.frames.slice(0, 6)) {
          const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(frame.dataUrl);
          if (match) {
            imageDataUrls.push(frame.dataUrl);
            parts.push({
              inlineData: {
                mimeType: match[1],
                data: match[2],
              },
            });
          }
        }
      }
    }

    const refSummaryText = (refs as Array<{ kind: string; url?: string; name?: string }>)
      .map((r, i) => `${i + 1}. ${r.kind === 'url' ? `رابط: ${r.url}` : `ملف فيديو: ${r.name}`}`)
      .join('\n');

    const promptText = `أنت محلل إخراج ومونتاج ريلز محترف لمنصة «مبدع».
الموضوع المطلوب للفيديو الجديد: "${topic || 'فيديو علمي قصير'}"
ملاحظات المستخدم عما أعجبه في الريفرنس: "${refNotes || 'إيقاع سريع وخطّاف قوي ورسومات توضيحية واضحة'}"
لغة الريفرنس: ${refLang === 'en' ? 'إنجليزي' : 'عربي'}
الريفرنس المرفق:
${refSummaryText || 'لا يوجد ريفرنس محدد — أنشئ دليلاً بصرياً وإخراجياً متقناً يناسب الريلز العلمي العصري.'}

حلل الفريمات المرفقة (إن وجدت) والريفرنس، وأعد كائن JSON دقيق بالعربية فقط بدون أي مقدمات أو نصوص خارجه ويضم المفاتيح التالية:
- summary: ملخص سريع لأسلوب الريفرنس (جملتان)
- liked: أهم نقاط القوة التي جذبت المشاهد
- hookStyle: أسلوب الخطّاف في أول 3 ثوانٍ
- visualStyle: الأسلوب البصري والحركة والتكوين
- pacing: الإيقاع وسرعة التبديل بين المشاهد
- structure: مصفوفة من 4 إلى 6 خطوات لبناء الفيديو
- voiceTone: نبرة الصوت والسرعة المناسبة
- doThis: مصفوفة من 3 إلى 4 قواعد يجب تطبيقها في الفيديو الجديد
- avoid: مصفوفة من 2 إلى 3 أخطاء يجب تجنبها
- palette: لوحة ألوان Hex مستوحاة من الريفرنس (داكنة وعالية التباين للنصوص الفاتحة) تشمل: bg, card, film, el, tx, tx2, a, b, o, g, skin.`;

    let parsed: Record<string, any> = {};
    let usedEngine = 'AI Studio (Gemini)';

    if (resolvedAgent.useExternal) {
      const ext = await runExternalAgentPrompt({
        ...buildExternalAgentArgs(resolvedAgent.agentId, agentConfig),
        prompt: promptText,
        systemPrompt: 'أنت محلل إخراج ريلز محترف. أرجع كائن JSON صالح فقط بدون أي نص خارجه.',
        jsonMode: true,
        images: imageDataUrls.slice(0, 4),
      });
      parsed = extractJsonObject(ext.text);
      usedEngine = ext.engine;
    } else {
      if (!requireApiKey(res)) return;
      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: agentConfig?.model || 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              liked: { type: Type.STRING },
              hookStyle: { type: Type.STRING },
              visualStyle: { type: Type.STRING },
              pacing: { type: Type.STRING },
              structure: { type: Type.ARRAY, items: { type: Type.STRING } },
              voiceTone: { type: Type.STRING },
              doThis: { type: Type.ARRAY, items: { type: Type.STRING } },
              avoid: { type: Type.ARRAY, items: { type: Type.STRING } },
              palette: {
                type: Type.OBJECT,
                properties: {
                  bg: { type: Type.STRING },
                  card: { type: Type.STRING },
                  film: { type: Type.STRING },
                  el: { type: Type.STRING },
                  tx: { type: Type.STRING },
                  tx2: { type: Type.STRING },
                  a: { type: Type.STRING },
                  b: { type: Type.STRING },
                  o: { type: Type.STRING },
                  g: { type: Type.STRING },
                  skin: { type: Type.STRING },
                },
              },
            },
            required: ['summary', 'liked', 'hookStyle', 'visualStyle', 'pacing', 'structure', 'voiceTone', 'doThis', 'avoid', 'palette'],
          },
        },
      });
      parsed = JSON.parse((response.text ?? '{}').trim());
    }

    const palette = {
      ...defaultPalette,
      ...(parsed.palette || {}),
    };

    res.json({
      brief: {
        summary: String(parsed.summary || ''),
        liked: String(parsed.liked || ''),
        hookStyle: String(parsed.hookStyle || ''),
        visualStyle: String(parsed.visualStyle || ''),
        pacing: String(parsed.pacing || ''),
        structure: Array.isArray(parsed.structure) ? parsed.structure.map(String) : [],
        voiceTone: String(parsed.voiceTone || ''),
        doThis: Array.isArray(parsed.doThis) ? parsed.doThis.map(String) : [],
        avoid: Array.isArray(parsed.avoid) ? parsed.avoid.map(String) : [],
        palette,
      },
      usedEngine,
    });
  } catch (err) {
    res.status(500).json({ error: `فشل تحليل الريفرنس: ${getErrMessage(err)}` });
  }
});

// 2. Stream Script Generation (SSE)
app.post('/api/pipeline/script/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  try {
    const {
      topic,
      seconds = 30,
      notes = '',
      referenceBrief,
      guide = '',
      series = 'عارف ليه؟',
      wordsPerSecond = 2.35,
      agentConfig,
    } = req.body || {};

    const targetWords = Math.max(25, Math.round(Number(seconds) * Number(wordsPerSecond)));
    const refContext = referenceBrief
      ? `\nتوجيهات الريفرنس:\n- أسلوب الخطّاف: ${referenceBrief.hookStyle}\n- الإيقاع: ${referenceBrief.pacing}\n- النبرة: ${referenceBrief.voiceTone}\n- طبق الآتي: ${(referenceBrief.doThis || []).join('، ')}`
      : '';

    const prompt = `اكتب سكريبت فيديو ريلز قصير عن الموضوع التالي:
الموضوع: "${topic}"
المدة المطلوبة: ${seconds} ثانية (حوالي ${targetWords} كلمة بالضبط).
اسم السلسلة: "${series}"
ملاحظات إضافية من المستخدم: "${notes || 'لا توجد'}"
${refContext}

اتبع دليل الأسلوب التالي بدقة:
${guide}

مهم جداً: أخرج النتيجة بهذا التنسيق الدقيق فقط بدون أي مقدمات أو علامات Markdown:
TITLE: <عنوان قصير جذاب للفيديو>
HOOK: <أول جملة صادمة>
SOURCES: <مصدر علمي موثوق 1 | مصدر علمي موثوق 2>
---SCRIPT---
<جملة 1>
<جملة 2>
<جملة 3>
...`;

    let fullText = '';
    let usedEngine = `AI Studio (${agentConfig?.model || 'gemini-4-hydrogen'})`;
    const resolvedAgent = await resolvePipelineAgent(agentConfig);
    const systemInstruction =
      'أنت كاتب سكريبتات ريلز علمية محترف بالعامية المصرية. تكتب جملاً قصيرة جداً قابلة للرسم البصري، وتكتب الأرقام بالحروف العربية دائماً لينطقها الصوت بشكل صحيح، ولا تكتب أي حشو.';

    if (resolvedAgent.useExternal) {
      const ext = await runExternalAgentPrompt({
        ...buildExternalAgentArgs(resolvedAgent.agentId, agentConfig),
        prompt,
        systemPrompt: systemInstruction,
      });
      fullText = ext.text;
      usedEngine = ext.engine;
      res.write(`data: ${JSON.stringify({ chunk: fullText, text: fullText })}\n\n`);
    } else {
      if (!process.env.GEMINI_API_KEY) {
        res.write(`data: ${JSON.stringify({ error: 'مفتاح GEMINI_API_KEY غير مضبوط على الخادم. يمكنك تفعيل OpenAI-Compatible API أو أداة محلية كبديل كامل.' })}\n\n`);
        res.end();
        return;
      }
      const stream = await ai.models.generateContentStream({
        model: agentConfig?.model || 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
        },
      });

      for await (const chunk of stream) {
        const piece = chunk.text ?? '';
        if (piece) {
          fullText += piece;
          res.write(`data: ${JSON.stringify({ chunk: piece, text: fullText })}\n\n`);
        }
      }
    }

    // Parse structured sections from streamed plain format
    const lines = fullText.replace(/\r\n/g, '\n').split('\n');
    let title = String(topic || 'فيديو جديد').slice(0, 90);
    let hook = '';
    let sources: string[] = [];
    let scriptBody = fullText;

    const sepIdx = lines.findIndex((l) => l.trim().startsWith('---SCRIPT---'));
    if (sepIdx !== -1) {
      const headerLines = lines.slice(0, sepIdx);
      for (const hl of headerLines) {
        if (hl.startsWith('TITLE:')) title = hl.replace('TITLE:', '').trim() || title;
        else if (hl.startsWith('HOOK:')) hook = hl.replace('HOOK:', '').trim();
        else if (hl.startsWith('SOURCES:')) {
          sources = hl
            .replace('SOURCES:', '')
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }
      scriptBody = lines
        .slice(sepIdx + 1)
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n');
    }

    if (!hook && scriptBody) {
      hook = scriptBody.split('\n')[0] || '';
    }

    res.write(
      `data: ${JSON.stringify({
        done: true,
        usedEngine,
        result: { title, hook, sources, script: scriptBody },
      })}\n\n`
    );
    res.end();
  } catch (err) {
    res.write(`data: ${JSON.stringify({ error: `فشل كتابة السكريبت: ${getErrMessage(err)}` })}\n\n`);
    res.end();
  }
});

// 3. Generate Arabic Voiceover (Gemini 3.8 Flash Lite TTS)
app.post('/api/pipeline/voice', async (req, res) => {
  if (!requireApiKey(res)) return;
  try {
    const {
      script,
      voiceName = 'Charon',
      stylePrompt = 'متحدث مصري واثق، واضح ومشوق، يشرح العلوم ببساطة وبسرعة ريلز جذابة',
    } = req.body || {};

    if (!script || !String(script).trim()) {
      res.status(400).json({ error: 'السكريبت فارغ. اكتب السكريبت أولاً.' });
      return;
    }

    const spokenText = String(script)
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' ');

    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: spokenText,
              speechMetadata: {
                style: stylePrompt,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: 'لم يتمكن محرك الصوت من توليد ملف صوتي.' });
      return;
    }

    const wavBuffer = Buffer.from(base64Audio, 'base64');
    const duration = wavDurationSeconds(wavBuffer);

    res.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
      duration,
    });
  } catch (err) {
    res.status(500).json({ error: `فشل توليد الصوت: ${getErrMessage(err)}` });
  }
});

// 4. Word-Level Timing Alignment (with Gemini 3.5 Transcribe or local faster-whisper for uploaded audio)
app.post('/api/pipeline/timing', async (req, res) => {
  try {
    const {
      script = '',
      audioBase64,
      mimeType = 'audio/wav',
      audioDuration = 30,
      uploadedAudio = false,
      transcriptionConfig,
    } = req.body || {};

    let textToAlign = String(script).trim();
    let directWords: Array<{ w: string; s: number; e: number; weak?: boolean }> | null = null;
    const provider = transcriptionConfig?.provider || 'auto';

    // Try already-installed faster_whisper on server host if selected & audio present (no downloads!)
    if ((provider === 'faster_whisper' || (provider === 'auto' && uploadedAudio)) && audioBase64) {
      const caps = await detectHostCapabilities(Boolean(process.env.GEMINI_API_KEY));
      if (caps.transcribers.faster_whisper.installed && caps.transcribers.faster_whisper.path) {
        const tmpAudio = path.join(os.tmpdir(), `mobda3_${Date.now()}.wav`);
        try {
          fs.writeFileSync(tmpAudio, Buffer.from(audioBase64, 'base64'));
          const pyCode = [
            'import json, sys',
            'from faster_whisper import WhisperModel',
            `m = WhisperModel("${transcriptionConfig?.modelSize || 'small'}", device="cpu", compute_type="${transcriptionConfig?.computeType || 'int8'}")`,
            'segs, info = m.transcribe(sys.argv[1], language="ar", word_timestamps=True, local_files_only=True)',
            'words = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for s in segs for w in (s.words or []) if w.word.strip()]',
            'print(json.dumps({"duration": round(info.duration, 2), "words": words}, ensure_ascii=False))',
          ].join('\n');
          const out = await runStdinCommand(caps.transcribers.faster_whisper.path, ['-c', pyCode, tmpAudio], '', 120_000);
          const parsedFw = JSON.parse(out);
          if (Array.isArray(parsedFw.words) && parsedFw.words.length > 0) {
            directWords = parsedFw.words;
            textToAlign = parsedFw.words.map((x: { w: string }) => x.w).join(' ');
          }
        } catch {
          // Gracefully fall through to Gemini Transcribe / fast alignment
        } finally {
          if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio);
        }
      }
    }

    if (!directWords && (uploadedAudio || provider === 'gemini') && audioBase64 && provider !== 'aligned_fast') {
      if (process.env.GEMINI_API_KEY) {
        const transcribeResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: 'فرّغ هذا الصوت بدقة كاملة كما نُطق باللغة العربية دون تلخيص أو إضافة أي تعليقات.',
              },
            ],
          },
        });
        const transcribed = (transcribeResp.text ?? '').trim();
        if (transcribed) {
          textToAlign = transcribed;
        }
      } else if (provider === 'gemini') {
        if (!requireApiKey(res)) return;
      }
    }

    if (!textToAlign && !directWords) {
      res.status(400).json({ error: 'لا يوجد نص أو صوت لاستخراج التوقيت.' });
      return;
    }

    const words = directWords || alignWordsToDuration(textToAlign, Number(audioDuration) || 30);
    const duration = words.length > 0 ? words[words.length - 1].e + 0.35 : Number(audioDuration) || 30;

    res.json({
      words,
      duration: Number(duration.toFixed(2)),
      transcribedText: uploadedAudio ? textToAlign : undefined,
      usedEngine: directWords
        ? 'faster-whisper (محلي)'
        : provider === 'aligned_fast' || !process.env.GEMINI_API_KEY
        ? 'المزامنة الفورية'
        : 'Gemini 3.5 Transcribe',
    });
  } catch (err) {
    res.status(500).json({ error: `فشل استخراج توقيت الكلمات: ${getErrMessage(err)}` });
  }
});

// 5. Generate Synchronized Motion Storyboard (18+ Template Scene Types)
app.post('/api/pipeline/storyboard', async (req, res) => {
  try {
    const {
      topic,
      title,
      words = [],
      duration = 30,
      referenceBrief,
      iconNames = [],
      agentConfig,
    } = req.body || {};

    const resolvedAgent = await resolvePipelineAgent(agentConfig);

    const wordList = (words as Array<{ w: string; s: number; e: number }>)
      .map((item, idx) => `${idx}:${item.w}`)
      .join(' ');

    const prompt = `أنت مخرج موشن جرافيك ومصمم إنفوجرافيك علمي لمنصة «مبدع».
الموضوع: "${title || topic}"
المدة الكلية: ${duration} ثانية
عدد الكلمات: ${words.length} كلمة (الفهارس من 0 إلى ${Math.max(0, words.length - 1)})
الكلمات المرقمة:
${wordList}

${referenceBrief ? `الأسلوب البصري المطلوب: ${referenceBrief.visualStyle} | الإيقاع: ${referenceBrief.pacing}` : ''}

الأيقونات المتاحة (استخدم فقط أسماء من هذه القائمة):
${(iconNames as string[]).join(', ')}

صمم لوحة مشاهد (Storyboard) متزامنة مع فهارس الكلمات، بحيث يظهر مشهد جديد كل 3 إلى 6 ثوانٍ تقريباً (حوالي ${Math.max(4, Math.min(10, Math.round(duration / 4.5)))} مشاهد).
أنواع المشاهد المدعومة:
1. "intro": الافتتاحية (أول مشهد دائماً at: 0). يحتاج hero: { icon, side: [icon1, icon2] }.
2. "question": سؤال تشويقي دائري. يحتاج icon.
3. "concept": مفهوم مركزي تتفرع منه 2–3 نقاط. يحتاج icon و items: [{ icon, text, word }].
4. "process": خطوات متسلسلة (2–4 خطوات). يحتاج steps: [{ icon, text, word }].
5. "compare": مقارنة بين فكرتين (يسار/يمين مع علامة صح/خطأ). يحتاج left: { icon, text, word }, right: { icon, text, word }, wrong: "left"|"right", verdictWord.
6. "stat": إحصائية بارزة. يحتاج kind: "big"|"counter"|"bar"|"waffle", value (رقم), unit (مثل "%"), label (عربي قصير), icon, color: "a"|"b"|"o"|"g", word.
7. "symbol": رمز أو رقم عملاق في المنتصف. يحتاج symbol (كلمة/رمز قصير), sub (توضيح), subWord.
8. "body": تشريح جسم الإنسان (للمواضيع الطبية/البيولوجية فقط). يحتاج organs: [{ name: "brain"|"lungs"|"heart"|"liver"|"stomach"|"kidneys"|"intestines"|"bones"|"vessels", label, word, tone }].
9. "zoom": تكبير متدرج من الكلي إلى الدقيق (2–4 مستويات). يحتاج levels: [{ icon, label, word }].
10. "flow": تدفق جزيئات بين عنصرين مع حاجز اختياري. يحتاج from: { icon, label, word }, to: { icon, label, word }, barrier: { label, word, pass: 0.3 }.
11. "cycle": دورة مغلقة (3–4 مراحل). يحتاج center (أيقونة), stages: [{ icon, label, word }].
12. "timeline": خط زمني تاريخي (2–4 أحداث). يحتاج events: [{ year, icon, text, word }].
13. "chart": رسم بياني بأعمدة (2–4 أعمدة). يحتاج unit, bars: [{ label, value, icon, tone, word }].
14. "layers": طبقات متراصة (3–4 طبقات). يحتاج layers: [{ label, icon, tone, word }].
15. "cards": بطاقات مقارنة (2–4 بطاقات). يحتاج items: [{ icon, text, tone, word }].
16. "meter": عداد قياس بمؤشر. يحتاج min, max, value, unit, label, icon, word.
17. "recap": مشهد الختام والملخص (في الثلث الأخير إن كانت المدة >= 20 ثانية). يحتاج icons: [3-4 icons], stat: { big, text }, points: [3 نصوص قصيرة], extra (معلومة سريعة).

قواعد مهمة:
- كل فهرس كلمة (at, word, verdictWord, subWord) يجب أن يكون رقماً صحيحاً بين 0 و ${Math.max(0, words.length - 1)}.
- اجعل قيم at مرتبة تصاعدياً وتبدأ بـ 0.
- أضف accents: مصفوفة من 4–10 أشياء { wordIndex, tone } لتمييز كلمات مهمة بألوان ("a" برتقالي، "b" سماوي، "o" أحمر، "g" أخضر، "u" خط تحتي).
- اكتب كل التسميات والنصوص باللغة العربية القصيرة الواضحة (2–5 كلمات للتسمية).
- أرجع كائن JSON فقط يحتوي على "scenes" و "accents".`;

    let raw: Record<string, any> = {};
    let usedEngine = `AI Studio (${agentConfig?.model || 'gemini-4-hydrogen'})`;

    if (resolvedAgent.useExternal) {
      const ext = await runExternalAgentPrompt({
        ...buildExternalAgentArgs(resolvedAgent.agentId, agentConfig),
        prompt,
        systemPrompt: 'أنت مخرج موشن جرافيك محترف. أرجع كائن JSON صالح فقط يحتوي على scenes و accents بدون أي نص خارجه.',
        jsonMode: true,
      });
      raw = extractJsonObject(ext.text);
      usedEngine = ext.engine;
    } else {
      if (!requireApiKey(res)) return;
      const response = await ai.models.generateContent({
        model: agentConfig?.model || 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    at: { type: Type.INTEGER },
                    icon: { type: Type.STRING },
                    hero: {
                      type: Type.OBJECT,
                      properties: {
                        icon: { type: Type.STRING },
                        side: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                    },
                    items: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          icon: { type: Type.STRING },
                          text: { type: Type.STRING },
                          tone: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    steps: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          icon: { type: Type.STRING },
                          text: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    left: {
                      type: Type.OBJECT,
                      properties: {
                        icon: { type: Type.STRING },
                        text: { type: Type.STRING },
                        word: { type: Type.INTEGER },
                      },
                    },
                    right: {
                      type: Type.OBJECT,
                      properties: {
                        icon: { type: Type.STRING },
                        text: { type: Type.STRING },
                        word: { type: Type.INTEGER },
                      },
                    },
                    wrong: { type: Type.STRING },
                    verdictWord: { type: Type.INTEGER },
                    kind: { type: Type.STRING },
                    value: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    label: { type: Type.STRING },
                    color: { type: Type.STRING },
                    word: { type: Type.INTEGER },
                    symbol: { type: Type.STRING },
                    sub: { type: Type.STRING },
                    subWord: { type: Type.INTEGER },
                    icons: { type: Type.ARRAY, items: { type: Type.STRING } },
                    stat: {
                      type: Type.OBJECT,
                      properties: {
                        big: { type: Type.STRING },
                        text: { type: Type.STRING },
                      },
                    },
                    points: { type: Type.ARRAY, items: { type: Type.STRING } },
                    extra: { type: Type.STRING },
                    organs: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: { type: Type.STRING },
                          label: { type: Type.STRING },
                          tone: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    levels: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          icon: { type: Type.STRING },
                          label: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    from: {
                      type: Type.OBJECT,
                      properties: {
                        icon: { type: Type.STRING },
                        label: { type: Type.STRING },
                        word: { type: Type.INTEGER },
                      },
                    },
                    to: {
                      type: Type.OBJECT,
                      properties: {
                        icon: { type: Type.STRING },
                        label: { type: Type.STRING },
                        word: { type: Type.INTEGER },
                      },
                    },
                    barrier: {
                      type: Type.OBJECT,
                      properties: {
                        label: { type: Type.STRING },
                        word: { type: Type.INTEGER },
                        pass: { type: Type.NUMBER },
                      },
                    },
                    center: { type: Type.STRING },
                    stages: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          icon: { type: Type.STRING },
                          label: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    events: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          year: { type: Type.STRING },
                          icon: { type: Type.STRING },
                          text: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    bars: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: { type: Type.STRING },
                          value: { type: Type.NUMBER },
                          icon: { type: Type.STRING },
                          tone: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    layers: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: { type: Type.STRING },
                          icon: { type: Type.STRING },
                          tone: { type: Type.STRING },
                          word: { type: Type.INTEGER },
                        },
                      },
                    },
                    min: { type: Type.NUMBER },
                    max: { type: Type.NUMBER },
                  },
                  required: ['type', 'at'],
                },
              },
              accents: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    wordIndex: { type: Type.INTEGER },
                    tone: { type: Type.STRING },
                  },
                  required: ['wordIndex', 'tone'],
                },
              },
            },
            required: ['scenes'],
          },
        },
      });
      raw = JSON.parse((response.text ?? '{}').trim());
    }
    const maxWord = Math.max(0, words.length - 1);
    const clampIdx = (n: unknown, fallback = 0) => {
      const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
      return Math.max(0, Math.min(maxWord, v));
    };

    const warnings: string[] = [];
    const allowedIcons = new Set(iconNames as string[]);
    const safeIcon = (name: unknown, fb = 'question') =>
      typeof name === 'string' && allowedIcons.has(name) ? name : fb;

    const scenes: Array<Record<string, any>> = (Array.isArray(raw.scenes) ? raw.scenes : [])
      .map((sc: Record<string, any>) => ({
        ...sc,
        at: clampIdx(sc.at, 0),
        icon: sc.icon ? safeIcon(sc.icon) : undefined,
      }))
      .sort((a: Record<string, any>, b: Record<string, any>) => a.at - b.at);

    if (scenes.length === 0) {
      scenes.push({
        type: 'intro',
        at: 0,
        hero: { icon: 'lamp', side: ['atom', 'question'] },
      });
      warnings.push('تمت إضافة مشهد افتتاحي افتراضي');
    } else if (scenes[0].at !== 0) {
      scenes[0].at = 0;
      warnings.push('تم ضبط بداية المشهد الأول عند الكلمة 0');
    }

    // Deduplicate identical `at` indices
    for (let i = 1; i < scenes.length; i++) {
      if (scenes[i].at <= scenes[i - 1].at) {
        scenes[i].at = Math.min(maxWord, scenes[i - 1].at + 2);
        warnings.push(`تم تعديل تداخل توقيت المشهد رقم ${i + 1}`);
      }
    }

    const validTones = new Set(['a', 'b', 'o', 'g', 'u']);
    const accents: Array<[number, string]> = (Array.isArray(raw.accents) ? raw.accents : [])
      .map((a: any) =>
        Array.isArray(a)
          ? ([clampIdx(a[0], 0), validTones.has(String(a[1])) ? String(a[1]) : 'a'] as [number, string])
          : ([clampIdx(a?.wordIndex, 0), validTones.has(String(a?.tone)) ? String(a?.tone) : 'a'] as [number, string])
      );

    res.json({
      storyboard: { scenes, accents },
      warnings,
      usedEngine,
    });
  } catch (err) {
    res.status(500).json({ error: `فشل تصميم المشاهد: ${getErrMessage(err)}` });
  }
});

// 6. Generate YouTube Shorts Publish Metadata
app.post('/api/pipeline/publish-meta', async (req, res) => {
  try {
    const { topic, title, script = '', tags = '', shortsTag = true, agentConfig } = req.body || {};
    const resolvedAgent = await resolvePipelineAgent(agentConfig);

    const prompt = `اكتب بيانات نشر يوتيوب شورتس باللغة العربية لهذا الفيديو:
العنوان المبدئي: "${title || topic}"
السكريبت:
${script}

الوسوم الافتراضية: ${tags}
أعد كائن JSON فقط بدون أي نص خارجه يحتوي على:
- title: عنوان يوتيوب جذاب أقل من 85 حرف
- description: وصف قصير مشوق في 3 أسطر مع دعوة للاشتراك${shortsTag ? ' وهاشتاج #Shorts' : ''}
- tags: وسوم مفصولة بفاصلة`;

    let parsed: Record<string, any> = {};
    let usedEngine = `AI Studio (${agentConfig?.model || 'gemini-4-hydrogen'})`;

    if (resolvedAgent.useExternal) {
      const ext = await runExternalAgentPrompt({
        ...buildExternalAgentArgs(resolvedAgent.agentId, agentConfig),
        prompt,
        systemPrompt: 'أنت خبير نشر يوتيوب شورتس. أرجع كائن JSON صالح فقط بدون أي نص خارجه.',
        jsonMode: true,
      });
      parsed = extractJsonObject(ext.text);
      usedEngine = ext.engine;
    } else {
      if (!requireApiKey(res)) return;
      const response = await ai.models.generateContent({
        model: agentConfig?.model || 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              tags: { type: Type.STRING },
            },
            required: ['title', 'description', 'tags'],
          },
        },
      });
      parsed = JSON.parse((response.text ?? '{}').trim());
    }

    res.json({
      title: String(parsed.title || title || topic || ''),
      description: String(parsed.description || ''),
      tags: Array.isArray(parsed.tags) ? parsed.tags.join(', ') : String(parsed.tags || tags || ''),
      usedEngine,
    });
  } catch (err) {
    res.status(500).json({ error: `فشل تجهيز بيانات النشر: ${getErrMessage(err)}` });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mobda3 Studio server listening on http://localhost:${PORT}`);
  });
}

startServer();
