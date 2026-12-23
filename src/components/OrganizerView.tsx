import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  Calendar,
  CheckCircle2,
  Copy,
  FolderKanban,
  FolderOpen,
  Play,
  ScanSearch,
  Sparkles,
  Square,
} from 'lucide-react';
import { formatBytes } from '../presets';
import {
  OrganizeAnalysis,
  OrganizeOptions,
  OrganizeProgress,
  OrganizeResult,
} from '../types';

interface OrganizerViewProps {
  defaultSourceDir: string;
}

export const OrganizerView: React.FC<OrganizerViewProps> = ({ defaultSourceDir }) => {
  const [sourceDir, setSourceDir] = useState(defaultSourceDir);
  const [destDir, setDestDir] = useState('');
  const [mode, setMode] = useState<'copy' | 'move'>('copy');
  const [structure, setStructure] = useState<OrganizeOptions['structure']>('category-date');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [corruptedAction, setCorruptedAction] =
    useState<OrganizeOptions['corruptedAction']>('quarantine');
  const [minSizeKb, setMinSizeKb] = useState(0);
  const [minImageDimension, setMinImageDimension] = useState(300);
  const [useExifDate, setUseExifDate] = useState(true);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<OrganizeAnalysis | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<OrganizeProgress | null>(null);
  const [result, setResult] = useState<OrganizeResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inspectTab, setInspectTab] = useState<'corrupted' | 'duplicates'>('corrupted');

  useEffect(() => {
    if (!sourceDir && defaultSourceDir) {
      setSourceDir(defaultSourceDir);
    }
  }, [defaultSourceDir, sourceDir]);

  useEffect(() => {
    const off = window.photorecAPI.onOrganizeProgress((p) => setProgress(p));
    return () => off();
  }, []);

  const pickSource = async () => {
    const p = await window.photorecAPI.pickOutputFolder();
    if (p) {
      setSourceDir(p);
      setAnalysis(null);
      setResult(null);
      setErrorMsg(null);
    }
  };

  const pickDest = async () => {
    const p = await window.photorecAPI.pickOutputFolder();
    if (p) setDestDir(p);
  };

  const handleAnalyze = async () => {
    if (!sourceDir) return;
    setAnalyzing(true);
    setResult(null);
    setErrorMsg(null);
    setProgress(null);
    try {
      const res = await window.photorecAPI.analyzeFolder(sourceDir);
      setAnalysis(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRun = async () => {
    if (!sourceDir || !destDir) return;
    setRunning(true);
    setProgress(null);
    setResult(null);
    setErrorMsg(null);
    try {
      const res = await window.photorecAPI.runOrganize({
        sourceDir,
        destDir,
        mode,
        structure,
        skipDuplicates,
        corruptedAction,
        minSizeBytes: Math.max(0, Math.round(minSizeKb * 1024)),
        minImageDimension: Math.max(0, minImageDimension),
        useExifDate,
      });
      setResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const handleCancel = async () => {
    await window.photorecAPI.cancelOrganize();
    setAnalyzing(false);
    setRunning(false);
  };

  const isBusy = analyzing || running;

  return (
    <div className="h-full overflow-y-auto px-6 py-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11151f] px-4 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
            <FolderKanban className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Post-Recovery Organizer</h2>
            <p className="text-xs text-slate-400">
              Runs in a background Worker thread — sorts by EXIF/MP4 capture date or type,
              deduplicates by SHA-256, filters tiny EXIF thumbnails, and quarantines corrupted files.
            </p>
          </div>
        </div>
        {isBusy && (
          <button
            onClick={handleCancel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 transition cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Cancel Worker
          </button>
        )}
      </div>

      {/* Config Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Folders & Rules */}
        <div className="lg:col-span-6 space-y-4">
          <section className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                1. Source Recovery Folder (recup_dir.*)
              </span>
              <button
                onClick={pickSource}
                className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 transition cursor-pointer"
              >
                Browse...
              </button>
            </div>
            <input
              type="text"
              value={sourceDir}
              onChange={(e) => setSourceDir(e.target.value)}
              placeholder="Folder containing recup_dir.1, recup_dir.2, ..."
              className="w-full rounded-lg border border-white/10 bg-[#090b10] px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
            />
            <button
              onClick={handleAnalyze}
              disabled={!sourceDir || isBusy}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition cursor-pointer disabled:opacity-40"
            >
              <ScanSearch className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
              {analyzing ? 'Analyzing in background worker...' : 'Analyze Duplicates, EXIF & Corruption'}
            </button>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">2. Organized Output Folder</span>
              <button
                onClick={pickDest}
                className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 transition cursor-pointer"
              >
                Browse...
              </button>
            </div>
            <input
              type="text"
              value={destDir}
              onChange={(e) => setDestDir(e.target.value)}
              placeholder="Destination folder for clean sorted files"
              className="w-full rounded-lg border border-white/10 bg-[#090b10] px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
            />

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMode('copy')}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer ${
                  mode === 'copy'
                    ? 'border-cyan-500/70 bg-cyan-500/15 text-white'
                    : 'border-white/8 bg-[#0c0f17] text-slate-400'
                }`}
              >
                <div className="font-semibold">Copy Files (Safe)</div>
                <div className="text-[11px] opacity-75">Keeps originals untouched</div>
              </button>
              <button
                type="button"
                onClick={() => setMode('move')}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer ${
                  mode === 'move'
                    ? 'border-amber-500/70 bg-amber-500/15 text-white'
                    : 'border-white/8 bg-[#0c0f17] text-slate-400'
                }`}
              >
                <div className="font-semibold">Move Files</div>
                <div className="text-[11px] opacity-75">Saves disk space</div>
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-slate-400">Folder Layout</label>
              <select
                value={structure}
                onChange={(e) => setStructure(e.target.value as OrganizeOptions['structure'])}
                className="w-full rounded-lg border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-slate-200 focus:outline-none"
              >
                <option value="category-date">Category / Capture Year-Month (e.g. Images/2024-08/)</option>
                <option value="category-ext">Category / Extension (e.g. Images/jpg/)</option>
                <option value="ext-only">Extension Only (e.g. jpg/, mp4/, pdf/)</option>
                <option value="date-only">Capture Year-Month Only (e.g. 2024-08/)</option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Corrupted</label>
                <select
                  value={corruptedAction}
                  onChange={(e) =>
                    setCorruptedAction(e.target.value as OrganizeOptions['corruptedAction'])
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#090b10] px-2 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="quarantine">Quarantine</option>
                  <option value="skip">Skip</option>
                  <option value="include">Include</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-400">
                  Min Image (px)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={minImageDimension}
                  onChange={(e) => setMinImageDimension(Number(e.target.value) || 0)}
                  title="Skip tiny EXIF thumbnails (e.g. 300 skips 160x120 icons; 0 keeps all)"
                  className="w-full rounded-lg border border-white/10 bg-[#090b10] px-2 py-1.5 font-mono text-xs text-slate-200 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Min Size (KB)</label>
                <input
                  type="number"
                  min={0}
                  value={minSizeKb}
                  onChange={(e) => setMinSizeKb(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-white/10 bg-[#090b10] px-2 py-1.5 font-mono text-xs text-slate-200 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="accent-cyan-500"
                />
                Deduplicate exact duplicates via SHA-256 hash
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useExifDate}
                  onChange={(e) => setUseExifDate(e.target.checked)}
                  className="accent-cyan-500"
                />
                <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                Use embedded EXIF / MP4 capture date (instead of recovery timestamp)
              </label>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              onClick={handleRun}
              disabled={!sourceDir || !destDir || isBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:brightness-110 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Play className="h-4 w-4 fill-current" />
              {running ? 'Organizing Files in Worker...' : 'Run Post-Recovery Organizer'}
            </button>

            {progress && isBusy && (
              <div className="rounded-lg border border-white/10 bg-[#090b10] p-3 space-y-1.5 text-xs">
                <div className="flex justify-between font-mono text-cyan-300">
                  <span className="capitalize">
                    {progress.phase}: {progress.processed.toLocaleString()} /{' '}
                    {progress.total.toLocaleString()}
                  </span>
                  <span>
                    {progress.total > 0
                      ? `${Math.round((progress.processed / progress.total) * 100)}%`
                      : '0%'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all"
                    style={{
                      width: `${progress.total > 0 ? (progress.processed / progress.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {result && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Organization Complete
                  </span>
                  <button
                    onClick={() => window.photorecAPI.openExternalFile(result.destDir)}
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Open Folder
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1 font-mono text-[11px] text-slate-300">
                  <div>Organized: {result.organized.toLocaleString()}</div>
                  <div>Dupes skipped: {result.skippedDuplicates.toLocaleString()}</div>
                  <div>Thumbnails skipped: {result.skippedThumbnails.toLocaleString()}</div>
                  <div>Quarantined: {result.quarantined.toLocaleString()}</div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right: Analysis Inspector */}
        <div className="lg:col-span-6 space-y-4">
          {!analysis ? (
            <div className="h-full min-h-[420px] rounded-xl border border-dashed border-white/10 bg-[#11151f]/50 flex flex-col items-center justify-center text-center p-8 space-y-2">
              <Sparkles className="h-8 w-8 text-slate-600" />
              <div className="text-sm font-medium text-slate-300">
                Inspect Duplicates, EXIF Dates & Corrupted Files
              </div>
              <p className="max-w-xs text-xs text-slate-500">
                Click &ldquo;Analyze Duplicates, EXIF &amp; Corruption&rdquo; to scan your recovery
                folder off the main UI thread.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-4">
              {/* Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-lg border border-white/8 bg-[#0c0f17] p-2.5">
                  <div className="text-[11px] text-slate-400">Scanned</div>
                  <div className="font-mono text-sm font-bold text-white mt-0.5">
                    {analysis.totalFiles.toLocaleString()}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {formatBytes(analysis.totalBytes)}
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-[#0c0f17] p-2.5">
                  <div className="text-[11px] text-slate-400">Duplicates</div>
                  <div className="font-mono text-sm font-bold text-cyan-300 mt-0.5">
                    {analysis.duplicateFileCount.toLocaleString()}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {formatBytes(analysis.duplicateBytesReclaimable)}
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-[#0c0f17] p-2.5">
                  <div className="text-[11px] text-slate-400">Corrupted</div>
                  <div className="font-mono text-sm font-bold text-amber-300 mt-0.5">
                    {analysis.corruptedCount.toLocaleString()}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">Header/EOI</div>
                </div>
                <div className="rounded-lg border border-white/8 bg-[#0c0f17] p-2.5">
                  <div className="text-[11px] text-slate-400">Thumbnails / EXIF</div>
                  <div className="font-mono text-sm font-bold text-violet-300 mt-0.5">
                    {analysis.tinyThumbnailCount.toLocaleString()}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {analysis.exifDatedCount.toLocaleString()} w/ capture date
                  </div>
                </div>
              </div>

              {/* Sub-tabs */}
              <div className="flex gap-2 border-b border-white/10 pb-2">
                <button
                  onClick={() => setInspectTab('corrupted')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    inspectTab === 'corrupted'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-slate-400 hover:bg-white/5'
                  }`}
                >
                  <AlertOctagon className="h-3.5 w-3.5" />
                  Corrupted ({analysis.corruptedCount})
                </button>
                <button
                  onClick={() => setInspectTab('duplicates')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    inspectTab === 'duplicates'
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-slate-400 hover:bg-white/5'
                  }`}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate Groups ({analysis.duplicateGroupCount})
                </button>
              </div>

              {/* List */}
              <div className="max-h-[360px] overflow-y-auto space-y-2 pr-1">
                {inspectTab === 'corrupted' ? (
                  analysis.corruptedFiles.length === 0 ? (
                    <div className="py-10 text-center text-xs text-emerald-300">
                      No corrupted or zero-byte files detected!
                    </div>
                  ) : (
                    analysis.corruptedFiles.map((item) => (
                      <div
                        key={item.path}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0c0f17] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs text-slate-200">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-amber-300">{item.reason}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatBytes(item.sizeBytes)}
                          </span>
                          <button
                            onClick={() => window.photorecAPI.revealInExplorer(item.path)}
                            className="rounded border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 cursor-pointer"
                          >
                            Show
                          </button>
                        </div>
                      </div>
                    ))
                  )
                ) : analysis.duplicateGroups.length === 0 ? (
                  <div className="py-10 text-center text-xs text-emerald-300">
                    No exact duplicate files found!
                  </div>
                ) : (
                  analysis.duplicateGroups.map((g) => (
                    <div
                      key={g.hash}
                      className="rounded-lg border border-white/8 bg-[#0c0f17] px-3 py-2 space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-cyan-300">
                          #{g.hash} · .{g.ext} · {formatBytes(g.sizeBytes)}
                        </span>
                        <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                          +{g.duplicatePaths.length} duplicate
                          {g.duplicatePaths.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="truncate font-mono text-[11px] text-slate-400">
                        Keep: {g.keepPath}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
