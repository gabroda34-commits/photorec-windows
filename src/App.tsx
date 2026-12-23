import React, { useCallback, useEffect, useState } from 'react';
import { Activity, FolderKanban, HardDrive, Images, ShieldCheck, ShieldAlert } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { GalleryView } from './components/GalleryView';
import { OrganizerView } from './components/OrganizerView';
import { SetupView } from './components/SetupView';
import {
  BinaryInfo,
  DiskInfo,
  GallerySnapshot,
  LogEntry,
  ScanConfig,
  ScanTelemetry,
} from './types';

type Tab = 'setup' | 'dashboard' | 'gallery' | 'organizer';

const EMPTY_GALLERY: GallerySnapshot = {
  outputDir: '',
  totalFiles: 0,
  totalBytes: 0,
  dirCount: 0,
  extensionCounts: {},
  categoryCounts: { image: 0, video: 0, audio: 0, document: 0, archive: 0, other: 0 },
  files: [],
};

const INITIAL_TELEMETRY: ScanTelemetry = {
  state: 'idle',
  mode: 'logfile',
  startedAt: null,
  elapsedSec: 0,
  estimatedSec: null,
  pass: 0,
  currentSector: null,
  totalSectors: null,
  percent: null,
  filesFound: 0,
  totalBytesRecovered: 0,
  fileStats: {},
  statusMessage: 'Ready to scan',
  commandPreview: '',
  outputDir: null,
  logPath: null,
  jsonLogPath: null,
  pid: null,
};

export default function App() {
  const [tab, setTab] = useState<Tab>('setup');
  const [isAdmin, setIsAdmin] = useState(false);
  const [disks, setDisks] = useState<DiskInfo[]>([]);
  const [loadingDisks, setLoadingDisks] = useState(false);
  const [binaryInfo, setBinaryInfo] = useState<BinaryInfo | null>(null);
  const [commandPreview, setCommandPreview] = useState('');
  const [startError, setStartError] = useState<string | null>(null);

  const [config, setConfig] = useState<ScanConfig>({
    binaryPath: '',
    sourceType: 'disk',
    devicePath: '',
    partitionNumber: null,
    partitionTableMode: 'auto',
    outputDir: '',
    scanMode: 'freespace',
    paranoidMode: 'paranoid',
    keepCorrupted: false,
    useAllDefaultFormats: true,
    enabledExtensions: [],
    elevate: true,
  });

  const [telemetry, setTelemetry] = useState<ScanTelemetry>(INITIAL_TELEMETRY);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [gallery, setGallery] = useState<GallerySnapshot>(EMPTY_GALLERY);

  const loadDisks = useCallback(async () => {
    setLoadingDisks(true);
    try {
      const list = await window.photorecAPI.listDisks();
      setDisks(list);
      setConfig((prev) => {
        if (!prev.devicePath && list.length > 0) {
          return { ...prev, devicePath: list[0].devicePath };
        }
        return prev;
      });
    } finally {
      setLoadingDisks(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const [admin, defaultBin, initialTel] = await Promise.all([
        window.photorecAPI.isAdmin(),
        window.photorecAPI.getDefaultBinaryPath(),
        window.photorecAPI.getTelemetry(),
      ]);
      setIsAdmin(admin);
      if (initialTel) setTelemetry(initialTel);
      setConfig((prev) => ({
        ...prev,
        binaryPath: defaultBin,
        elevate: !admin,
      }));
      const info = await window.photorecAPI.inspectBinary(defaultBin);
      setBinaryInfo(info);
    })();
    loadDisks();
  }, [loadDisks]);

  useEffect(() => {
    const offTel = window.photorecAPI.onTelemetry((t) => setTelemetry(t));
    const offLog = window.photorecAPI.onLog((entry) =>
      setLogs((prev) => [...prev.slice(-499), entry])
    );
    const offGal = window.photorecAPI.onGallery((snap) => setGallery(snap));
    return () => {
      offTel();
      offLog();
      offGal();
    };
  }, []);

  useEffect(() => {
    if (!config.binaryPath || !config.devicePath || !config.outputDir) {
      setCommandPreview('');
      return;
    }
    window.photorecAPI.buildCommandPreview(config).then(setCommandPreview);
  }, [config]);

  const handleChangeConfig = (patch: Partial<ScanConfig>) => {
    setStartError(null);
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handlePickBinary = async () => {
    const p = await window.photorecAPI.pickBinaryFile();
    if (p) {
      handleChangeConfig({ binaryPath: p });
      const info = await window.photorecAPI.inspectBinary(p);
      setBinaryInfo(info);
    }
  };

  const handleStartScan = async () => {
    setStartError(null);
    setLogs([]);
    const res = await window.photorecAPI.startScan(config);
    if (!res.ok) {
      setStartError(res.error ?? 'Failed to start PhotoRec.');
      return;
    }
    setTab('dashboard');
  };

  const handleResumeSession = async () => {
    setStartError(null);
    setLogs([]);
    const res = await window.photorecAPI.resumeSession(
      config.binaryPath,
      config.outputDir,
      config.elevate
    );
    if (!res.ok) {
      setStartError(res.error ?? 'Failed to resume PhotoRec session.');
      return;
    }
    setTab('dashboard');
  };

  const handleStopScan = async () => {
    await window.photorecAPI.stopScan();
  };

  const handleInspectFolder = async () => {
    const folder = await window.photorecAPI.pickOutputFolder();
    if (!folder) return;
    const snap = await window.photorecAPI.watchFolder(folder);
    if (snap) setGallery(snap);
    setTab('gallery');
  };

  const handleRefreshGallery = async () => {
    const snap = await window.photorecAPI.refreshGallery();
    if (snap) setGallery(snap);
  };

  const isRunning = telemetry.state === 'running' || telemetry.state === 'starting';

  return (
    <div className="h-screen w-screen flex flex-col bg-[#090b10] text-slate-100 select-none">
      {/* Custom Frameless Titlebar */}
      <header className="titlebar-drag h-10 shrink-0 flex items-center justify-between border-b border-white/10 bg-[#0d1017] pl-4 pr-36">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-5 rounded-md bg-gradient-to-br from-cyan-400 to-emerald-500 flex items-center justify-center text-[11px] font-black text-slate-950">
            PR
          </div>
          <span className="text-xs font-semibold tracking-wide text-white">PhotoRec Studio</span>
          <span className="text-[11px] text-slate-500">Data Recovery Workstation</span>
        </div>

        <div className="titlebar-no-drag flex items-center gap-2">
          {isRunning && (
            <button
              onClick={() => setTab('dashboard')}
              className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300 cursor-pointer"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
              Scanning · {telemetry.filesFound.toLocaleString()} files
            </button>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              isAdmin
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-amber-500/15 text-amber-300'
            }`}
            title={
              isAdmin
                ? 'Running as Administrator (direct raw disk access enabled)'
                : 'Standard user — physical drive scans will prompt for UAC elevation'
            }
          >
            {isAdmin ? (
              <>
                <ShieldCheck className="h-3 w-3" /> Admin
              </>
            ) : (
              <>
                <ShieldAlert className="h-3 w-3" /> Standard (UAC on scan)
              </>
            )}
          </span>
        </div>
      </header>

      {/* Main Layout: Left Rail + Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <nav className="w-52 shrink-0 border-r border-white/10 bg-[#0c0f16] p-3 flex flex-col gap-1">
          <button
            onClick={() => setTab('setup')}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium transition cursor-pointer ${
              tab === 'setup'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
            }`}
          >
            <HardDrive className="h-4 w-4" />
            <span>Setup & Drives</span>
          </button>

          <button
            onClick={() => setTab('dashboard')}
            className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-xs font-medium transition cursor-pointer ${
              tab === 'dashboard'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Activity className="h-4 w-4" />
              <span>Live Dashboard</span>
            </span>
            {isRunning && <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />}
          </button>

          <button
            onClick={() => setTab('gallery')}
            className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-xs font-medium transition cursor-pointer ${
              tab === 'gallery'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Images className="h-4 w-4" />
              <span>Recovered Gallery</span>
            </span>
            {gallery.totalFiles > 0 && (
              <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                {gallery.totalFiles > 999
                  ? `${(gallery.totalFiles / 1000).toFixed(1)}k`
                  : gallery.totalFiles}
              </span>
            )}
          </button>

          <button
            onClick={() => setTab('organizer')}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium transition cursor-pointer ${
              tab === 'organizer'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
            }`}
          >
            <FolderKanban className="h-4 w-4" />
            <span>Organizer</span>
          </button>

          <div className="mt-auto rounded-lg border border-white/8 bg-white/[0.02] p-3 text-[11px] text-slate-500 space-y-1">
            <div className="font-medium text-slate-400">Powered by PhotoRec</div>
            <div>cgsecurity/testdisk C engine</div>
            <div>353 format carvers</div>
          </div>
        </nav>

        <main className="flex-1 min-w-0 overflow-hidden bg-[#090b10]">
          {tab === 'setup' && (
            <SetupView
              disks={disks}
              loadingDisks={loadingDisks}
              onRefreshDisks={loadDisks}
              binaryInfo={binaryInfo}
              onPickBinary={handlePickBinary}
              config={config}
              onChangeConfig={handleChangeConfig}
              commandPreview={commandPreview}
              isAdmin={isAdmin}
              isRunning={isRunning}
              startError={startError}
              onStartScan={handleStartScan}
              onResumeSession={handleResumeSession}
              onInspectFolder={handleInspectFolder}
            />
          )}
          {tab === 'dashboard' && (
            <DashboardView
              telemetry={telemetry}
              logs={logs}
              onStopScan={handleStopScan}
              onOpenGallery={() => setTab('gallery')}
              onRevealOutput={() => {
                if (telemetry.outputDir) window.photorecAPI.openExternalFile(telemetry.outputDir);
              }}
            />
          )}
          {tab === 'gallery' && (
            <GalleryView
              gallery={gallery}
              onInspectFolder={handleInspectFolder}
              onRefresh={handleRefreshGallery}
            />
          )}
          {tab === 'organizer' && (
            <OrganizerView defaultSourceDir={gallery.outputDir || config.outputDir} />
          )}
        </main>
      </div>
    </div>
  );
}
