import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FolderOpen,
  Loader2,
  PauseCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { STAGE_LABELS, STAGE_ORDER } from '../lib/pipelineRunner';
import type { Project, StageStatus } from '../types/mobda3';

interface ProjectsViewProps {
  projects: Project[];
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onCreateNew: () => void;
}

function getOverallStatus(project: Project): {
  label: string;
  tone: string;
  icon: typeof CheckCircle2;
} {
  const statuses = STAGE_ORDER.map((s) => project.stages[s]?.status || 'idle');
  if (statuses.includes('error')) {
    return {
      label: 'يوجد خطأ',
      tone: 'border-red-500/30 bg-red-500/10 text-red-400',
      icon: AlertCircle,
    };
  }
  if (statuses.includes('running')) {
    return {
      label: 'قيد التنفيذ',
      tone: 'border-[#1B9DB5]/40 bg-[#1B9DB5]/10 text-[#1B9DB5]',
      icon: Loader2,
    };
  }
  if (statuses.includes('review')) {
    return {
      label: 'بانتظار المراجعة',
      tone: 'border-[#F56A00]/40 bg-[#F56A00]/10 text-[#F56A00]',
      icon: PauseCircle,
    };
  }
  if (project.stages.render?.status === 'done') {
    return {
      label: 'جاهز للنشر',
      tone: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
      icon: CheckCircle2,
    };
  }
  return {
    label: 'مسودة',
    tone: 'border-slate-500/30 bg-slate-500/10 text-slate-400',
    icon: Clock,
  };
}

function barColor(st: StageStatus, skipped?: boolean): string {
  if (skipped) return 'bg-slate-600/50';
  if (st === 'done') return 'bg-emerald-500';
  if (st === 'running') return 'bg-[#1B9DB5] animate-pulse';
  if (st === 'review') return 'bg-[#F56A00]';
  if (st === 'error') return 'bg-red-500';
  return 'bg-slate-200 dark:bg-slate-800';
}

export function ProjectsView({
  projects,
  onOpenProject,
  onDeleteProject,
  onCreateNew,
}: ProjectsViewProps) {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#101820] dark:text-[#F4F7FA]">مشاريعي</h1>
          <p className="mt-1 text-sm text-[#7B8794] dark:text-slate-400">
            تابع مراحل الإنتاج أو عدّل أي سكريبت أو مشهد من حيث توقفت.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="flex shrink-0 items-center gap-2 rounded-[10px] bg-[#F56A00] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#D95E00]"
        >
          <Plus className="h-4 w-4" />
          <span>مشروع جديد</span>
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-[#E2E7EC] bg-white px-6 py-14 text-center shadow-[0_1px_2px_rgba(16,24,32,.05),0_6px_24px_rgba(16,24,32,.06)] dark:border-slate-800 dark:bg-[#151C24]">
          <FolderOpen className="mb-3 h-10 w-10 text-[#D3DAE1] dark:text-slate-600" />
          <h2 className="text-base font-medium text-[#7B8794] dark:text-slate-300">
            لسه معملتش أي فيديو.
          </h2>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-5 inline-flex items-center gap-2 rounded-[10px] bg-[#F56A00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D95E00]"
          >
            <span>ابدأ أول فيديو</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => {
            const st = getOverallStatus(p);
            const StatusIcon = st.icon;
            return (
              <div
                key={p.id}
                className="group flex flex-col justify-between rounded-[14px] border border-[#E2E7EC] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,32,.05),0_6px_24px_rgba(16,24,32,.06)] transition-all hover:border-[#F56A00]/60 dark:border-slate-800/80 dark:bg-[#151C24]"
              >
                <div>
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${st.tone}`}
                    >
                      <StatusIcon
                        className={`h-3.5 w-3.5 ${st.icon === Loader2 ? 'animate-spin' : ''}`}
                      />
                      <span>{st.label}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(p.id)}
                      title="حذف المشروع"
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenProject(p.id)}
                    className="block w-full text-right"
                  >
                    <h3 className="line-clamp-2 text-base font-bold text-slate-900 transition-colors group-hover:text-[#F56A00] dark:text-[#F4F7FA]">
                      {p.title || p.topic}
                    </h3>
                  </button>

                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{p.mode === 'ref' ? 'من ريفرنس' : 'من عنوان'}</span>
                    <span>•</span>
                    <span>{p.duration || p.seconds} ثانية</span>
                    <span>•</span>
                    <span>{new Date(p.updatedAt).toLocaleDateString('ar-EG')}</span>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 grid grid-cols-6 gap-1.5">
                    {STAGE_ORDER.map((sid) => {
                      const sState = p.stages[sid];
                      return (
                        <div
                          key={sid}
                          title={STAGE_LABELS[sid]}
                          className={`h-1.5 rounded-full ${barColor(
                            sState?.status || 'idle',
                            sState?.skipped
                          )}`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {p.storyboard?.scenes?.length
                        ? `${p.storyboard.scenes.length} مشهد`
                        : 'قيد التجهيز'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenProject(p.id)}
                      className="text-xs font-semibold text-[#F56A00] hover:underline"
                    >
                      فتح الاستوديو ←
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
