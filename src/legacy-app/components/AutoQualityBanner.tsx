// @ts-nocheck
import React from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle, Play, Pause, Sliders } from 'lucide-react';
import { REAL_QUALITIES } from '../utils/qualityPlan';

interface AutoQualityBannerProps {
  stats: {
    totalVideos: number;
    readyCount: number;
    pendingCount: number;
    failedCount: number;
  };
  autoEnabled: boolean;
  onToggleAuto: () => void;
  activeJob: {
    mediaId: string;
    title: string;
    quality: string;
    percent: number;
  } | null;
  onBuildPendingNow: () => void;
  onRetryFailed: () => void;
}

export const AutoQualityBanner: React.FC<AutoQualityBannerProps> = ({
  stats,
  autoEnabled,
  onToggleAuto,
  activeJob,
  onBuildPendingNow,
  onRetryFailed,
}) => {
  if (stats.totalVideos === 0) return null;
  if (!activeJob && stats.pendingCount === 0 && stats.failedCount === 0) return null;

  return (
    <div className="mb-4 p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-purple-950/60 via-slate-900 to-indigo-950/60 border border-purple-500/30 shadow-lg space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
            activeJob
              ? 'bg-purple-600/25 border-purple-400/50 text-purple-300'
              : stats.failedCount > 0 && stats.pendingCount === 0
              ? 'bg-rose-600/20 border-rose-500/40 text-rose-300'
              : 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
          }`}>
            {activeJob ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : stats.failedCount > 0 && stats.pendingCount === 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <Sliders className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-white">
                {activeJob
                  ? `Auto Quality Builder: ${activeJob.title}`
                  : 'Masti Video Auto Quality Builder (260p – 1080p)'}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                autoEnabled
                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}>
                {autoEnabled ? 'AUTO ON' : 'PAUSED'}
              </span>
            </div>

            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              {activeJob
                ? `${activeJob.quality} MP4 ban rahi hai — ${activeJob.percent}%`
                : `Ready: ${stats.readyCount} • Pending: ${stats.pendingCount}${stats.failedCount > 0 ? ` • Failed: ${stats.failedCount}` : ''}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={onToggleAuto}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {autoEnabled ? <Pause className="w-3.5 h-3.5 text-amber-400" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{autoEnabled ? 'Pause Auto' : 'Resume Auto'}</span>
          </button>

          {stats.pendingCount > 0 && !activeJob && (
            <button
              type="button"
              onClick={onBuildPendingNow}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Build Pending ({stats.pendingCount})</span>
            </button>
          )}

          {stats.failedCount > 0 && !activeJob && (
            <button
              type="button"
              onClick={onRetryFailed}
              className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Failed ({stats.failedCount})</span>
            </button>
          )}
        </div>
      </div>

      {activeJob && (
        <div className="space-y-1.5">
          <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-purple-500 via-indigo-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${Math.max(4, activeJob.percent)}%` }}
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {REAL_QUALITIES.map((q) => {
              const isCurrent = activeJob.quality === q;
              const currentIdx = REAL_QUALITIES.indexOf(activeJob.quality as any);
              const thisIdx = REAL_QUALITIES.indexOf(q);
              const isDone = currentIdx > thisIdx;
              return (
                <span
                  key={q}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border flex items-center gap-1 ${
                    isCurrent
                      ? 'bg-purple-600 text-white border-purple-400'
                      : isDone
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
                      : 'bg-slate-950/80 text-slate-400 border-slate-800'
                  }`}
                >
                  {isDone && <CheckCircle2 className="w-2.5 h-2.5" />}
                  <span>{q}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
