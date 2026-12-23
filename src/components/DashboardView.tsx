import React, { useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  Clock,
  Files,
  FolderOpen,
  HardDriveDownload,
  Square,
  Terminal,
} from 'lucide-react';
import { formatBytes, formatDuration } from '../presets';
import { LogEntry, ScanTelemetry } from '../types';

interface DashboardViewProps {
  telemetry: ScanTelemetry;
  logs: LogEntry[];
  onStopScan: () => void;
  onOpenGallery: () => void;
  onRevealOutput: () => void;
}

const BAR_COLORS = [
  'bg-cyan-400',
  'bg-emerald-400',
  'bg-violet-400',
  'bg-amber-400',
  'bg-rose-400',
  'bg-sky-400',
  'bg-indigo-400',
  'bg-teal-400',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  telemetry,
  logs,
  onStopScan,
  onOpenGallery,
  onRevealOutput,
}) => {
  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length]);

  const sortedStats = useMemo(() => {
    return Object.entries(telemetry.fileStats)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [telemetry.fileStats]);

  const maxCount = sortedStats[0]?.[1] ?? 1;
  const isRunning = telemetry.state === 'running' || telemetry.state === 'starting';

  const statusPillColor =
    telemetry.state === 'running' || telemetry.state === 'starting'
      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
      : telemetry.state === 'completed'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : telemetry.state === 'error'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-white/8 text-slate-300 border-white/10';

  return (
    <div className="h-full overflow-y-auto px-6 py-5 space-y-5">
      {/* Header Status Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11151f] px-4 py-3.5">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold capitalize ${statusPillColor}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isRunning
                  ? 'bg-cyan-400 animate-pulse'
                  : telemetry.state === 'completed'
                  ? 'bg-emerald-400'
                  : telemetry.state === 'error'
                  ? 'bg-rose-400'
                  : 'bg-slate-400'
              }`}
            />
            {telemetry.state}
          </span>
          <div>
            <div className="text-sm font-medium text-white">{telemetry.statusMessage}</div>
            <div className="text-[11px] font-mono text-slate-400">
              Telemetry: {telemetry.mode}
              {telemetry.pid ? ` · PID ${telemetry.pid}` : ''}
              {telemetry.pass > 0 ? ` · Pass ${telemetry.pass}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {telemetry.outputDir && (
            <button
              onClick={onRevealOutput}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
              Open Output
            </button>
          )}
          <button
            onClick={onOpenGallery}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 transition cursor-pointer"
          >
            <Files className="h-3.5 w-3.5" />
            View Live Gallery ({telemetry.filesFound.toLocaleString()})
          </button>
          {isRunning && (
            <button
              onClick={onStopScan}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 transition cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop Scan
            </button>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#11151f] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Sector Progress</span>
            <Activity className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white">
            {telemetry.percent !== null ? `${telemetry.percent.toFixed(1)}%` : isRunning ? 'Active' : '—'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-400 truncate">
            {telemetry.currentSector !== null && telemetry.totalSectors
              ? `${telemetry.currentSector.toLocaleString()} / ${telemetry.totalSectors.toLocaleString()} sectors`
              : 'Watching recup_dir.* live'}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#11151f] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Files Recovered</span>
            <Files className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white">
            {telemetry.filesFound.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {sortedStats.length} distinct format{sortedStats.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#11151f] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Data Recovered</span>
            <HardDriveDownload className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white">
            {formatBytes(telemetry.totalBytesRecovered)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {telemetry.elapsedSec > 0 && telemetry.totalBytesRecovered > 0
              ? `${formatBytes(telemetry.totalBytesRecovered / telemetry.elapsedSec)}/s avg`
              : 'Disk output size'}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#11151f] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Elapsed / ETA</span>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white">
            {formatDuration(telemetry.elapsedSec)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-400">
            ETA: {formatDuration(telemetry.estimatedSec)}
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300 font-medium">Recovery Scan Progress</span>
          <span className="font-mono text-cyan-300">
            {telemetry.percent !== null
              ? `${telemetry.percent.toFixed(2)}%`
              : isRunning
              ? 'Scanning sectors...'
              : 'Idle'}
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/8">
          {telemetry.percent !== null ? (
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(2, telemetry.percent)}%` }}
            />
          ) : isRunning ? (
            <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 animate-pulse" />
          ) : null}
        </div>
      </div>

      {/* Breakdown & Live Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Per-Extension Breakdown */}
        <section className="lg:col-span-5 rounded-xl border border-white/10 bg-[#11151f] p-4 flex flex-col">
          <h3 className="text-sm font-semibold text-white mb-3">Recovered Files by Extension</h3>
          {sortedStats.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/10 p-8 text-xs text-slate-500">
              No recovered files recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {sortedStats.slice(0, 20).map(([ext, count], idx) => {
                const pct = Math.max(4, Math.round((count / maxCount) * 100));
                return (
                  <div key={ext} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-200 uppercase">
                        .{ext}
                      </span>
                      <span className="font-mono text-slate-400">{count.toLocaleString()}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/6 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${BAR_COLORS[idx % BAR_COLORS.length]} transition-all duration-300`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Telemetry Log Console */}
        <section className="lg:col-span-7 rounded-xl border border-white/10 bg-[#11151f] p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">Live Engine Log</h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">{logs.length} events</span>
          </div>
          <div className="flex-1 min-h-[260px] max-h-[340px] overflow-y-auto rounded-lg border border-white/8 bg-[#090b10] p-3 font-mono text-[11px] space-y-1">
            {logs.length === 0 ? (
              <div className="text-slate-500">Waiting for PhotoRec output...</div>
            ) : (
              logs.map((entry, idx) => (
                <div key={idx} className="flex gap-2 leading-relaxed">
                  <span className="text-slate-600 shrink-0">[{entry.timestamp}]</span>
                  <span
                    className={
                      entry.level === 'error'
                        ? 'text-rose-400'
                        : entry.level === 'warning'
                        ? 'text-amber-300'
                        : entry.level === 'progress'
                        ? 'text-cyan-300'
                        : 'text-slate-300'
                    }
                  >
                    {entry.message}
                  </span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </section>
      </div>
    </div>
  );
};
