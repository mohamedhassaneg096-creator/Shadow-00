import type { ReferenceInput } from '../types/mobda3';

export async function extractReferenceVideoInfo(file: File): Promise<ReferenceInput> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error(`تعذر قراءة ملف الفيديو: ${file.name}`));
      setTimeout(() => reject(new Error('انتهت مهلة قراءة الفيديو')), 12000);
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
    const width = video.videoWidth || 720;
    const height = video.videoHeight || 1280;

    const canvas = document.createElement('canvas');
    const maxW = 420;
    const scale = Math.min(1, maxW / width);
    canvas.width = Math.max(160, Math.round(width * scale));
    canvas.height = Math.max(160, Math.round(height * scale));
    const ctx = canvas.getContext('2d');

    const ratios = [0.1, 0.34, 0.62, 0.86];
    const frames: Array<{ t: number; dataUrl: string }> = [];

    if (ctx) {
      for (const r of ratios) {
        const targetT = Math.min(Math.max(0.1, duration * r), Math.max(0.1, duration - 0.1));
        await new Promise<void>((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            frames.push({
              t: Number(targetT.toFixed(1)),
              dataUrl: canvas.toDataURL('image/jpeg', 0.72),
            });
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          video.currentTime = targetT;
          setTimeout(() => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          }, 1500);
        });
      }
    }

    return {
      kind: 'file',
      name: file.name,
      mimeType: file.type || 'video/mp4',
      size: file.size,
      duration: Number(duration.toFixed(1)),
      width,
      height,
      frames,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function readAudioDurationFromBlob(blob: Blob): Promise<number> {
  const url = URL.createObjectURL(blob);
  const audio = document.createElement('audio');
  audio.preload = 'metadata';
  audio.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      audio.onloadedmetadata = () => resolve();
      audio.onerror = () => reject(new Error('تعذر قراءة مدة الملف الصوتي'));
      setTimeout(() => reject(new Error('انتهت مهلة قراءة الملف الصوتي')), 8000);
    });
    return Number((Number.isFinite(audio.duration) ? audio.duration : 15).toFixed(2));
  } finally {
    URL.revokeObjectURL(url);
  }
}
