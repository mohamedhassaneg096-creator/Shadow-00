import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { bootReel, type BootedReel } from '../reel/engine';
import type { ReelComposition } from '../types/mobda3';

interface ReelPreviewPlayerProps {
  composition: ReelComposition;
  audioUrl: string | null;
}

export function ReelPreviewPlayer({ composition, audioUrl }: ReelPreviewPlayerProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const bootedRef = useRef<BootedReel | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const duration = Math.max(1, composition.duration || 10);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const booted = bootReel(el, composition);
    bootedRef.current = booted;
    booted.drawFrame(0);
    setCurrentTime(0);
    setPlaying(false);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      booted.destroy();
      bootedRef.current = null;
    };
  }, [composition]);

  useEffect(() => {
    if (!audioUrl) {
      audioRef.current = null;
      return;
    }
    const audio = new Audio(audioUrl);
    audio.muted = muted;
    audioRef.current = audio;
    return () => {
      audio.pause();
      audioRef.current = null;
    };
  }, [audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioRef.current?.pause();
      return;
    }

    let startPerf = performance.now() - currentTime * 1000;
    if (audioRef.current) {
      audioRef.current.currentTime = currentTime;
      audioRef.current.play().catch(() => {});
    }

    const tick = () => {
      const audio = audioRef.current;
      const t =
        audio && !audio.paused && Number.isFinite(audio.currentTime)
          ? audio.currentTime
          : (performance.now() - startPerf) / 1000;

      if (t >= duration) {
        bootedRef.current?.drawFrame(duration);
        setCurrentTime(duration);
        setPlaying(false);
        audio?.pause();
        return;
      }
      bootedRef.current?.drawFrame(t);
      setCurrentTime(t);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, duration]);

  const handleSeek = (val: number) => {
    const t = Math.max(0, Math.min(duration, val));
    setCurrentTime(t);
    bootedRef.current?.drawFrame(t);
    if (audioRef.current) {
      audioRef.current.currentTime = t;
    }
  };

  const handleRestart = () => {
    handleSeek(0);
    setPlaying(true);
  };

  // Scale 720x1280 stage cleanly inside a 324x576 preview box (scale = 0.45)
  const scale = 0.45;

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0C1014] shadow-2xl"
        style={{ width: Math.round(720 * scale), height: Math.round(1280 * scale) }}
      >
        <div
          ref={stageRef}
          className="reel-stage"
          style={{
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            position: 'absolute',
            left: 0,
            top: 0,
          }}
        />
      </div>

      <div className="mt-3 w-full max-w-[324px] rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0C1014]">
        <input
          type="range"
          min={0}
          max={duration}
          step={0.05}
          value={currentTime}
          onChange={(e) => handleSeek(Number(e.target.value))}
          dir="ltr"
          className="mb-2 h-1.5 w-full cursor-pointer accent-[#F56A00]"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (currentTime >= duration - 0.1) handleRestart();
                else setPlaying((p) => !p);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F56A00] text-white hover:bg-[#e06000]"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              title="إعادة من البداية"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            {audioUrl && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                title={muted ? 'إلغاء الكتم' : 'كتم الصوت'}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            )}
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300" dir="ltr">
            {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
          </span>
        </div>
      </div>
    </div>
  );
}
