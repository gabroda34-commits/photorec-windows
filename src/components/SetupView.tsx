import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Disc,
  FileImage,
  FolderOpen,
  HardDrive,
  HeartPulse,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Terminal,
} from 'lucide-react';
import { FORMAT_PRESETS, formatBytes, PHOTOREC_FAMILY_TOKENS } from '../presets';
import { BinaryInfo, DiskInfo, ScanConfig, SessionInfo } from '../types';

interface SetupViewProps {
  disks: DiskInfo[];
  loadingDisks: boolean;
  onRefreshDisks: () => void;
  binaryInfo: BinaryInfo | null;
  onPickBinary: () => void;
  config: ScanConfig;
  onChangeConfig: (patch: Partial<ScanConfig>) => void;
  commandPreview: string;
  isAdmin: boolean;
  isRunning: boolean;
  startError: string | null;
  onStartScan: () => void;
  onResumeSession: () => void;
  onInspectFolder: () => void;
}

export const SetupView: React.FC<SetupViewProps> = ({
  disks,
  loadingDisks,
  onRefreshDisks,
  binaryInfo,
  onPickBinary,
  config,
  onChangeConfig,
  commandPreview,
  isAdmin,
  isRunning,
  startError,
  onStartScan,
  onResumeSession,
  onInspectFolder,
}) => {
  const [showCustomExts, setShowCustomExts] = useState(false);
  const [destFreeBytes, setDestFreeBytes] = useState<number | null>(null);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);

  useEffect(() => {
    if (!config.outputDir) {
      setDestFreeBytes(null);
      setSessionInfo(null);
      return;
    }
    window.photorecAPI.getDriveFreeSpace(config.outputDir).then(setDestFreeBytes);
    window.photorecAPI.checkSession(config.outputDir).then(setSessionInfo);
  }, [config.outputDir]);

  const selectedDisk = useMemo(
    () =>
      config.sourceType === 'disk'
        ? disks.find((d) => d.devicePath === config.devicePath) ?? null
        : null,
    [disks, config.sourceType, config.devicePath]
  );

  const sameDiskWarning = useMemo(() => {
    if (!selectedDisk || !config.outputDir) return false;
    const outDrive = config.outputDir.slice(0, 2).toUpperCase();
    return selectedDisk.partitions.some(
      (p) => p.driveLetter && p.driveLetter.toUpperCase() === outDrive
    );
  }, [selectedDisk, config.outputDir]);

  const diskHealthWarning = useMemo(() => {
    if (!selectedDisk) return null;
    const h = selectedDisk.health;
    if (h.healthStatus && h.healthStatus !== 'Healthy' && h.healthStatus !== 'Unknown') {
      return `Drive reports SMART status "${h.healthStatus}". Consider imaging this drive first to avoid worsening bad sectors.`;
    }
    if (h.readErrorsUncorrected && h.readErrorsUncorrected > 0) {
      return `Drive has ${h.readErrorsUncorrected.toLocaleString()} uncorrected read error(s). Scanning directly may stress failing sectors.`;
    }
    return null;
  }, [selectedDisk]);

  const lowSpaceWarning = destFreeBytes !== null && destFreeBytes < 10 * 1024 * 1024 * 1024;

  const activePresetId = useMemo(() => {
    if (config.useAllDefaultFormats) return 'all';
    const sorted = [...config.enabledExtensions].sort().join(',');
    const match = FORMAT_PRESETS.find(
      (p) => !p.useAllDefault && [...p.extensions].sort().join(',') === sorted
    );
    return match ? match.id : 'custom';
  }, [config.useAllDefaultFormats, config.enabledExtensions]);

  const handleSelectPreset = (presetId: string) => {
    const preset = FORMAT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.useAllDefault) {
      onChangeConfig({ useAllDefaultFormats: true, enabledExtensions: [] });
    } else {
      onChangeConfig({ useAllDefaultFormats: false, enabledExtensions: [...preset.extensions] });
    }
  };

  const toggleExtension = (token: string) => {
    const set = new Set(config.enabledExtensions);
    if (set.has(token)) set.delete(token);
    else set.add(token);
    onChangeConfig({
      useAllDefaultFormats: set.size === 0,
      enabledExtensions: Array.from(set),
    });
  };

  const handlePickImage = async () => {
    const p = await window.photorecAPI.pickImageFile();
    if (p) {
      onChangeConfig({
        sourceType: 'image',
        devicePath: p,
        partitionNumber: null,
        elevate: false,
      });
    }
  };

  const handlePickOutput = async () => {
    const p = await window.photorecAPI.pickOutputFolder();
    if (p) {
      onChangeConfig({ outputDir: p });
    }
  };

  const canStart =
    !isRunning &&
    Boolean(binaryInfo?.exists) &&
    Boolean(config.devicePath) &&
    Boolean(config.outputDir);

  return (
    <div className="h-full overflow-y-auto px-6 py-5 space-y-5">
      {/* Top Engine Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11151f] px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
            <Cpu className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                PhotoRec Engine
              </span>
              {binaryInfo?.exists ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  {binaryInfo.version ?? 'Detected'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                  Not found
                </span>
              )}
              {binaryInfo?.exists && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    binaryInfo.supportsLogJson
                      ? 'bg-cyan-500/15 text-cyan-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {binaryInfo.supportsLogJson
                    ? '/logjson telemetry'
                    : '/log + live folder watcher'}
                </span>
              )}
            </div>
            <p className="truncate font-mono text-xs text-slate-400 mt-0.5">{config.binaryPath}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onInspectFolder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5 text-cyan-400" />
            Inspect Existing recup_dir
          </button>
          <button
            onClick={onPickBinary}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 transition cursor-pointer"
          >
            Change Binary
          </button>
        </div>
      </div>

      {/* Main 2-column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN: Source & Destination */}
        <div className="lg:col-span-7 space-y-5">
          {/* Source Card */}
          <section className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-cyan-400" />
                <h2 className="text-sm font-semibold text-white">1. Source Drive or Disk Image</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePickImage}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
                >
                  <Disc className="h-3.5 w-3.5 text-indigo-400" />
                  Load Disk Image (.dd / .img)
                </button>
                <button
                  onClick={onRefreshDisks}
                  disabled={loadingDisks}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDisks ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {diskHealthWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <HeartPulse className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{diskHealthWarning}</span>
              </div>
            )}

            {config.sourceType === 'image' && (
              <div className="flex items-center justify-between rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-indigo-300">Selected Disk Image</div>
                  <div className="truncate font-mono text-xs text-slate-200 mt-0.5">
                    {config.devicePath}
                  </div>
                </div>
                <button
                  onClick={() =>
                    onChangeConfig({
                      sourceType: 'disk',
                      devicePath: disks[0]?.devicePath ?? '',
                      partitionNumber: null,
                      elevate: !isAdmin,
                    })
                  }
                  className="ml-3 shrink-0 text-xs text-slate-300 hover:text-white underline cursor-pointer"
                >
                  Switch to Physical Disk
                </button>
              </div>
            )}

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {disks.length === 0 && !loadingDisks && (
                <div className="rounded-lg border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                  No physical drives detected. Click Refresh or load a disk image file.
                </div>
              )}
              {disks.map((disk) => {
                const isDiskSelected =
                  config.sourceType === 'disk' && config.devicePath === disk.devicePath;
                const isHealthy = disk.health?.healthStatus === 'Healthy';
                const hasErrors =
                  (disk.health?.readErrorsUncorrected ?? 0) > 0 ||
                  (disk.health?.healthStatus &&
                    disk.health.healthStatus !== 'Healthy' &&
                    disk.health.healthStatus !== 'Unknown');
                return (
                  <div
                    key={disk.devicePath}
                    className={`rounded-lg border transition ${
                      isDiskSelected
                        ? 'border-cyan-500/60 bg-cyan-500/[0.07]'
                        : 'border-white/8 bg-[#0c0f17] hover:border-white/20'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onChangeConfig({
                          sourceType: 'disk',
                          devicePath: disk.devicePath,
                          partitionNumber: null,
                          elevate: !isAdmin,
                        })
                      }
                      className="w-full flex items-center justify-between px-3.5 py-2.5 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-white truncate">
                            Disk {disk.number}: {disk.friendlyName}
                          </span>
                          <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                            {disk.health?.mediaType && disk.health.mediaType !== 'Unspecified'
                              ? `${disk.busType} · ${disk.health.mediaType}`
                              : disk.busType}
                          </span>
                          <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-mono text-slate-400">
                            {disk.partitionStyle}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              hasErrors
                                ? 'bg-rose-500/20 text-rose-300'
                                : isHealthy
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-white/8 text-slate-400'
                            }`}
                          >
                            SMART: {disk.health?.healthStatus ?? 'Unknown'}
                            {disk.health?.temperatureC ? ` · ${disk.health.temperatureC}°C` : ''}
                            {disk.health?.wearPercent !== null && disk.health?.wearPercent !== undefined
                              ? ` · Wear ${disk.health.wearPercent}%`
                              : ''}
                          </span>
                          {disk.isSystem && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                              System
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                          {disk.devicePath}
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-3">
                        <div className="font-mono text-xs font-semibold text-cyan-300">
                          {formatBytes(disk.sizeBytes)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {disk.partitions.length} partition{disk.partitions.length === 1 ? '' : 's'}
                        </div>
                      </div>
                    </button>

                    {/* Partitions */}
                    {isDiskSelected && (
                      <div className="border-t border-white/8 px-3.5 py-2.5 space-y-2 bg-black/20 rounded-b-lg">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-400">
                            Target Partition (Whole Disk uses <code className="text-cyan-300">partition_none</code>):
                          </span>
                          <select
                            value={config.partitionTableMode}
                            onChange={(e) =>
                              onChangeConfig({
                                partitionTableMode: e.target
                                  .value as ScanConfig['partitionTableMode'],
                              })
                            }
                            className="rounded border border-white/10 bg-[#090b10] px-2 py-0.5 text-[11px] text-slate-300 focus:outline-none"
                            title="Override PhotoRec partition table parser (useful for RAW/corrupted disks)"
                          >
                            <option value="auto">Table: Auto</option>
                            <option value="partition_none">Table: None (Whole/RAW)</option>
                            <option value="partition_gpt">Table: GPT</option>
                            <option value="partition_i386">Table: MBR (i386)</option>
                          </select>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => onChangeConfig({ partitionNumber: null })}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                              config.partitionNumber === null
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-white/6 text-slate-300 hover:bg-white/12'
                            }`}
                          >
                            Whole Disk (RAW)
                          </button>
                          {disk.partitions.map((p) => {
                            const selected = config.partitionNumber === p.partitionNumber;
                            return (
                              <button
                                key={p.partitionNumber}
                                type="button"
                                onClick={() =>
                                  onChangeConfig({ partitionNumber: p.partitionNumber })
                                }
                                className={`rounded-md px-2.5 py-1 text-xs transition cursor-pointer ${
                                  selected
                                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                                    : 'bg-white/6 text-slate-300 hover:bg-white/12'
                                }`}
                              >
                                #{p.partitionNumber}{' '}
                                {p.driveLetter ? `${p.driveLetter} ` : ''}
                                {p.label ? `(${p.label}) ` : ''}
                                <span className="opacity-75 font-mono">
                                  {p.fileSystem ?? p.type} · {formatBytes(p.sizeBytes)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Destination Card */}
          <section className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white">2. Recovery Destination Folder</h2>
              </div>
              <div className="flex items-center gap-2">
                {destFreeBytes !== null && (
                  <span
                    className={`font-mono text-[11px] ${
                      lowSpaceWarning ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {formatBytes(destFreeBytes)} free
                  </span>
                )}
                <button
                  onClick={handlePickOutput}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
                >
                  Browse Folder...
                </button>
              </div>
            </div>
            <input
              type="text"
              value={config.outputDir}
              onChange={(e) => onChangeConfig({ outputDir: e.target.value })}
              placeholder="Choose a folder on a DIFFERENT drive (e.g. G:\RecoveredPhotos)"
              className="w-full rounded-lg border border-white/10 bg-[#090b10] px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
            />
            {sameDiskWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <span>
                  <strong>Warning:</strong> Your destination folder is on the same physical disk as
                  your source! Writing recovered files to the source drive can overwrite deleted
                  data. Pick a folder on another drive.
                </span>
              </div>
            )}
            {lowSpaceWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <span>
                  Destination drive has less than 10 GB free ({formatBytes(destFreeBytes)}). Large
                  recoveries may stop early with ENOSPC.
                </span>
              </div>
            )}
            {sessionInfo?.exists && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-cyan-200">
                    Saved PhotoRec Checkpoint Found (photorec.ses)
                  </div>
                  <div className="truncate font-mono text-[11px] text-slate-300 mt-0.5">
                    {sessionInfo.modifiedAt
                      ? `Last saved ${new Date(sessionInfo.modifiedAt).toLocaleString()}`
                      : sessionInfo.summary}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={onResumeSession}
                  className="inline-flex items-center gap-1.5 shrink-0 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:brightness-110 transition cursor-pointer disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Resume Session
                </button>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: File Presets, Scan Options, Launch */}
        <div className="lg:col-span-5 space-y-5">
          {/* File-Type Presets */}
          <section className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileImage className="h-4 w-4 text-violet-400" />
                <h2 className="text-sm font-semibold text-white">3. File-Type Family Presets</h2>
              </div>
              <button
                onClick={() => setShowCustomExts((v) => !v)}
                className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                {showCustomExts ? 'Hide tokens' : 'Customize PhotoRec tokens'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {FORMAT_PRESETS.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-lg border p-2.5 text-left transition cursor-pointer ${
                      active
                        ? 'border-cyan-500/70 bg-cyan-500/15'
                        : 'border-white/8 bg-[#0c0f17] hover:border-white/20'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{preset.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {showCustomExts && (
              <div className="rounded-lg border border-white/8 bg-[#090b10] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {config.useAllDefaultFormats
                      ? 'Using all default PhotoRec families'
                      : `${config.enabledExtensions.length} verified PhotoRec token(s)`}
                  </span>
                  {!config.useAllDefaultFormats && (
                    <button
                      onClick={() =>
                        onChangeConfig({ useAllDefaultFormats: true, enabledExtensions: [] })
                      }
                      className="text-cyan-400 hover:underline cursor-pointer"
                    >
                      Reset to all
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                  {PHOTOREC_FAMILY_TOKENS.map(({ token, covers }) => {
                    const checked =
                      !config.useAllDefaultFormats && config.enabledExtensions.includes(token);
                    return (
                      <button
                        key={token}
                        type="button"
                        title={covers}
                        onClick={() => toggleExtension(token)}
                        className={`rounded px-2 py-0.5 font-mono text-[11px] transition cursor-pointer ${
                          checked
                            ? 'bg-cyan-500 text-slate-950 font-semibold'
                            : 'bg-white/6 text-slate-300 hover:bg-white/12'
                        }`}
                      >
                        {token}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Scan Options */}
          <section className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">4. Recovery Options</h2>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeConfig({ scanMode: 'freespace' })}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer ${
                  config.scanMode === 'freespace'
                    ? 'border-cyan-500/70 bg-cyan-500/15 text-white'
                    : 'border-white/8 bg-[#0c0f17] text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="font-semibold">Free Space Only</div>
                <div className="text-[11px] opacity-75">Faster — deleted files only</div>
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ scanMode: 'wholespace' })}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer ${
                  config.scanMode === 'wholespace'
                    ? 'border-cyan-500/70 bg-cyan-500/15 text-white'
                    : 'border-white/8 bg-[#0c0f17] text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="font-semibold">Whole Partition</div>
                <div className="text-[11px] opacity-75">For formatted/corrupted drives</div>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['paranoid', 'Paranoid (Recommended)'],
                  ['paranoid_bf', 'Brute Force'],
                  ['paranoid_no', 'No Check'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeConfig({ paranoidMode: val })}
                  className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                    config.paranoidMode === val
                      ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                      : 'border-white/8 bg-[#0c0f17] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.keepCorrupted}
                  onChange={(e) => onChangeConfig({ keepCorrupted: e.target.checked })}
                  className="accent-cyan-500"
                />
                Keep corrupted/partial files
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.elevate}
                  onChange={(e) => onChangeConfig({ elevate: e.target.checked })}
                  className="accent-cyan-500"
                />
                <Shield className="h-3.5 w-3.5 text-amber-400" />
                Run elevated (UAC)
              </label>
            </div>
          </section>

          {/* CLI Preview & Launch */}
          <section className="rounded-xl border border-white/10 bg-[#11151f] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
              <Terminal className="h-3.5 w-3.5 text-slate-400" />
              Generated PhotoRec Command
            </div>
            <div className="rounded-lg bg-[#090b10] border border-white/8 p-2.5 font-mono text-[11px] text-cyan-200/90 break-all max-h-20 overflow-y-auto">
              {commandPreview || 'Select a source and destination folder to preview command...'}
            </div>

            {startError && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {startError}
              </div>
            )}

            <button
              type="button"
              disabled={!canStart}
              onClick={onStartScan}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/15 hover:brightness-110 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Play className="h-4 w-4 fill-current" />
              {isRunning ? 'Recovery in Progress...' : 'Start PhotoRec Recovery'}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
