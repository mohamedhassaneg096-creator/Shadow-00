import { ICON_NAMES } from '../reel/icons';
import { renderReelToVideoBlob } from '../reel/engine';
import {
  base64ToBlob,
  blobToBase64,
  getAudioBlob,
  saveAudioBlob,
  saveVideoBlob,
} from './storage';
import type {
  AppSettings,
  LogEntry,
  PaletteColors,
  Project,
  ReelComposition,
  StageId,
  ViewStageId,
} from '../types/mobda3';

export const STAGE_ORDER: StageId[] = [
  'reference',
  'script',
  'voice',
  'timing',
  'storyboard',
  'render',
];

export const STAGE_LABELS: Record<ViewStageId, string> = {
  reference: 'تحليل الريفرنس',
  script: 'السكريبت',
  voice: 'الصوت',
  timing: 'توقيت الكلام',
  storyboard: 'المشاهد',
  render: 'الرندر',
  publish: 'النشر',
};

function makeLog(msg: string): LogEntry {
  const t = new Date().toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return { t, msg };
}

export function resolveProjectPalette(project: Project, settings: AppSettings): PaletteColors {
  if (
    settings.look.usePaletteFromReference &&
    project.reference?.brief?.palette
  ) {
    return {
      ...settings.look.palette,
      ...project.reference.brief.palette,
    };
  }
  return settings.look.palette;
}

export function buildReelComposition(
  project: Project,
  settings: AppSettings
): ReelComposition | null {
  if (!project.words?.length || !project.storyboard?.scenes?.length) return null;
  const dur =
    project.duration ||
    project.audioDuration ||
    (project.words.length ? project.words[project.words.length - 1].e + 0.4 : project.seconds);

  return {
    words: project.words,
    duration: dur,
    storyboard: project.storyboard,
    look: {
      series: settings.style.series || 'عارف ليه؟',
      category: settings.style.category || 'علوم',
      palette: resolveProjectPalette(project, settings),
      font: { family: 'IBM Plex Sans Arabic' },
    },
  };
}

export interface PipelineCallbacks {
  getProject: () => Project | undefined;
  updateProject: (updater: (prev: Project) => Project) => void;
  onActiveStageChange?: (stage: StageId) => void;
  onScriptStream?: (text: string) => void;
  onRenderProgress?: (pct: number, currentSec: number, totalSec: number) => void;
  onRenderFrame?: (dataUrl: string) => void;
  signal?: AbortSignal;
}

export async function runPipelineFrom(
  startStage: StageId,
  settings: AppSettings,
  cb: PipelineCallbacks,
  options: { singleStageOnly?: boolean } = {}
): Promise<void> {
  const startIdx = STAGE_ORDER.indexOf(startStage);
  if (startIdx < 0) return;

  const appendStageLog = (stage: StageId, msg: string) => {
    cb.updateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      stages: {
        ...p.stages,
        [stage]: {
          ...p.stages[stage],
          log: [...(p.stages[stage]?.log || []), makeLog(msg)],
        },
      },
    }));
  };

  const setStageStatus = (
    stage: StageId,
    status: Project['stages'][StageId]['status'],
    extra: Partial<Project['stages'][StageId]> = {}
  ) => {
    cb.updateProject((p) => ({
      ...p,
      updatedAt: new Date().toISOString(),
      stages: {
        ...p.stages,
        [stage]: {
          ...p.stages[stage],
          status,
          ...extra,
        },
      },
    }));
  };

  for (let idx = startIdx; idx < STAGE_ORDER.length; idx++) {
    if (cb.signal?.aborted) break;
    const stage = STAGE_ORDER[idx];
    const current = cb.getProject();
    if (!current) break;

    cb.onActiveStageChange?.(stage);
    setStageStatus(stage, 'running', { error: undefined, skipped: false });

    try {
      if (stage === 'reference') {
        const hasRefs = (current.refs || []).length > 0;
        if (current.mode === 'title' && !hasRefs) {
          appendStageLog(stage, 'تم تخطي تحليل الريفرنس لعدم وجود مراجع مرفقة.');
          setStageStatus(stage, 'done', { skipped: true });
          if (options.singleStageOnly) break;
          continue;
        }

        appendStageLog(stage, 'جارٍ تحليل أسلوب الريفرنس والفريمات...');
        const resp = await fetch('/api/pipeline/reference', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: current.topic,
            refs: current.refs,
            refNotes: current.refNotes,
            refLang: current.refLang,
            defaultPalette: settings.look.palette,
            agentConfig: settings.agent,
          }),
          signal: cb.signal,
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'فشل تحليل الريفرنس');

        const items = (current.refs || []).map((r) => ({
          name: r.name || r.url || 'مرجع',
          url: r.url,
          duration: r.duration || 30,
          shots: Math.max(4, Math.round((r.duration || 30) / 3.5)),
          avgShot: 3.5,
          vertical: (r.height || 1280) >= (r.width || 720),
          width: r.width || 720,
          height: r.height || 1280,
          frames: r.frames || [],
        }));

        cb.updateProject((p) => ({
          ...p,
          reference: { items, brief: data.brief },
          updatedAt: new Date().toISOString(),
        }));
        appendStageLog(
          stage,
          `تم استخلاص دليل الأسلوب البصري ولوحة الألوان بنجاح${data.usedEngine ? ` (${data.usedEngine})` : ''}.`
        );
      } else if (stage === 'script') {
        appendStageLog(stage, 'جارٍ كتابة السكريبت بالعامية المصرية...');
        cb.onScriptStream?.('');

        const resp = await fetch('/api/pipeline/script/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: current.topic,
            seconds: current.seconds,
            notes: current.notes,
            referenceBrief: current.reference?.brief,
            guide: settings.style.guide,
            series: settings.style.series,
            wordsPerSecond: settings.style.wordsPerSecond,
            agentConfig: settings.agent,
          }),
          signal: cb.signal,
        });

        if (!resp.ok || !resp.body) {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson.error || 'فشل الاتصال بخدمة كتابة السكريبت');
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalResult: Project['script'] | null = null;
        let scriptEngine = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';
          for (const rawEv of events) {
            const line = rawEv
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;
            const payload = JSON.parse(line.slice(6));
            if (payload.error) throw new Error(payload.error);
            if (typeof payload.text === 'string') {
              cb.onScriptStream?.(payload.text);
            }
            if (payload.done && payload.result) {
              finalResult = payload.result;
              if (payload.usedEngine) scriptEngine = String(payload.usedEngine);
            }
          }
        }

        if (!finalResult) throw new Error('لم يكتمل استلام السكريبت');

        cb.updateProject((p) => ({
          ...p,
          title: finalResult!.title || p.title,
          script: finalResult!,
          publish: {
            ...p.publish,
            title: finalResult!.title || p.publish.title,
          },
          updatedAt: new Date().toISOString(),
        }));
        appendStageLog(
          stage,
          `اكتمل تأليف السكريبت${scriptEngine ? ` (${scriptEngine})` : ''}.`
        );
      } else if (stage === 'voice') {
        const latest = cb.getProject() || current;
        if (latest.voiceProvider === 'uploaded') {
          const existingBlob = await getAudioBlob(latest.id);
          if (!existingBlob) {
            throw new Error('يرجى رفع ملفك الصوتي أولاً في مرحلة الصوت.');
          }
          appendStageLog(stage, 'تم اعتماد الملف الصوتي المرفوع.');
        } else {
          if (!latest.script?.script) {
            throw new Error('لا يوجد سكريبت لتوليد الصوت.');
          }
          appendStageLog(stage, `جارٍ توليد التعليق الصوتي بصوت ${latest.voiceName}...`);
          const resp = await fetch('/api/pipeline/voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              script: latest.script.script,
              voiceName: latest.voiceName || settings.voice.voiceName,
              stylePrompt: settings.voice.stylePrompt,
            }),
            signal: cb.signal,
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.error || 'فشل توليد الصوت');

          const wavBlob = base64ToBlob(data.audioBase64, data.mimeType || 'audio/wav');
          await saveAudioBlob(latest.id, wavBlob);

          cb.updateProject((p) => ({
            ...p,
            hasAudio: true,
            uploadedAudio: false,
            audioDuration: data.duration,
            updatedAt: new Date().toISOString(),
          }));
          appendStageLog(stage, `تم توليد الصوت (${data.duration} ثانية).`);
        }
      } else if (stage === 'timing') {
        const latest = cb.getProject() || current;
        appendStageLog(stage, 'جارٍ مزامنة توقيت الكلمات...');
        const audioBlob = await getAudioBlob(latest.id);
        let audioBase64: string | undefined;
        let mimeType = 'audio/wav';
        if (latest.uploadedAudio && audioBlob) {
          audioBase64 = await blobToBase64(audioBlob);
          mimeType = audioBlob.type || 'audio/wav';
        }

        const resp = await fetch('/api/pipeline/timing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            script: latest.script?.script || '',
            audioBase64,
            mimeType,
            audioDuration: latest.audioDuration || latest.seconds,
            uploadedAudio: Boolean(latest.uploadedAudio),
            transcriptionConfig: settings.transcription,
          }),
          signal: cb.signal,
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'فشل استخراج التوقيت');

        const wps =
          data.duration > 0
            ? Number((data.words.length / data.duration).toFixed(2))
            : settings.style.wordsPerSecond;

        cb.updateProject((p) => ({
          ...p,
          words: data.words,
          duration: data.duration,
          wps,
          script: data.transcribedText
            ? {
                title: p.script?.title || p.title,
                script: data.transcribedText,
                sources: p.script?.sources || [],
              }
            : p.script,
          updatedAt: new Date().toISOString(),
        }));
        appendStageLog(
          stage,
          `تمت مزامنة ${data.words.length} كلمة بدقة${data.usedEngine ? ` (${data.usedEngine})` : ''}.`
        );
      } else if (stage === 'storyboard') {
        const latest = cb.getProject() || current;
        if (!latest.words?.length) {
          throw new Error('يرجى تشغيل مرحلة توقيت الكلام أولاً.');
        }
        appendStageLog(stage, 'جارٍ تصميم المشاهد والرسومات التوضيحية...');
        const resp = await fetch('/api/pipeline/storyboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: latest.topic,
            title: latest.script?.title || latest.title,
            words: latest.words,
            duration: latest.duration || latest.seconds,
            referenceBrief: latest.reference?.brief,
            iconNames: ICON_NAMES,
            agentConfig: settings.agent,
          }),
          signal: cb.signal,
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'فشل تصميم المشاهد');

        cb.updateProject((p) => ({
          ...p,
          storyboard: data.storyboard,
          storyboardWarnings: data.warnings || [],
          updatedAt: new Date().toISOString(),
        }));
        appendStageLog(
          stage,
          `تم توليد ${data.storyboard.scenes.length} مشهداً حركياً بنجاح${data.usedEngine ? ` (${data.usedEngine})` : ''}.`
        );
      } else if (stage === 'render') {
        const latest = cb.getProject() || current;
        const comp = buildReelComposition(latest, settings);
        if (!comp) {
          throw new Error('المشاهد أو توقيت الكلمات غير مكتمل للرندر.');
        }
        appendStageLog(stage, 'جارٍ تصدير الفيديو العمودي 9:16 بالصوت...');
        const audioBlob = await getAudioBlob(latest.id);
        const videoBlob = await renderReelToVideoBlob(comp, audioBlob, {
          fps: Number(settings.look.fps) || 30,
          scale: settings.look.scale === '1.5' ? 1.5 : 1,
          onProgress: cb.onRenderProgress,
          onFramePreview: cb.onRenderFrame,
          signal: cb.signal,
        });
        await saveVideoBlob(latest.id, videoBlob);
        cb.updateProject((p) => ({
          ...p,
          hasVideo: true,
          updatedAt: new Date().toISOString(),
        }));
        appendStageLog(stage, 'اكتمل تصدير الفيديو النهائي بنجاح.');
      }

      const hasMoreStages = idx < STAGE_ORDER.length - 1;
      const autoApprove = settings.approvals[stage];
      if (!autoApprove && hasMoreStages && !options.singleStageOnly) {
        setStageStatus(stage, 'review');
        appendStageLog(stage, 'بانتظار مراجعتك والموافقة للمتابعة.');
        break;
      } else {
        setStageStatus(stage, 'done');
        if (options.singleStageOnly) break;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStageStatus(stage, 'idle');
        appendStageLog(stage, 'تم إيقاف التشغيل بناءً على طلبك.');
      } else {
        setStageStatus(stage, 'error', { error: msg });
        appendStageLog(stage, `خطأ: ${msg}`);
      }
      break;
    }
  }
}
