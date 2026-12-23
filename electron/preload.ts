import { contextBridge, ipcRenderer } from 'electron';
import {
  BinaryInfo,
  DiskInfo,
  GallerySnapshot,
  LogEntry,
  OrganizeAnalysis,
  OrganizeOptions,
  OrganizeProgress,
  OrganizeResult,
  ScanConfig,
  ScanTelemetry,
  SessionInfo,
} from './types';

const api = {
  isAdmin: (): Promise<boolean> => ipcRenderer.invoke('app:isAdmin'),
  getDefaultBinaryPath: (): Promise<string> => ipcRenderer.invoke('binary:default'),
  inspectBinary: (binaryPath: string): Promise<BinaryInfo> =>
    ipcRenderer.invoke('binary:inspect', binaryPath),
  listDisks: (): Promise<DiskInfo[]> => ipcRenderer.invoke('drives:list'),
  getDriveFreeSpace: (targetPath: string): Promise<number | null> =>
    ipcRenderer.invoke('drives:freeSpace', targetPath),
  checkSession: (outputDir: string): Promise<SessionInfo> =>
    ipcRenderer.invoke('scan:checkSession', outputDir),
  resumeSession: (
    binaryPath: string,
    outputDir: string,
    elevate: boolean
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('scan:resume', binaryPath, outputDir, elevate),
  pickImageFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickImage'),
  pickOutputFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFolder'),
  pickBinaryFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickBinary'),
  buildCommandPreview: (config: ScanConfig): Promise<string> =>
    ipcRenderer.invoke('scan:previewCommand', config),
  startScan: (config: ScanConfig): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('scan:start', config),
  stopScan: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('scan:stop'),
  getTelemetry: (): Promise<ScanTelemetry> => ipcRenderer.invoke('scan:telemetry'),
  watchFolder: (folderPath: string): Promise<GallerySnapshot> =>
    ipcRenderer.invoke('gallery:watch', folderPath),
  refreshGallery: (): Promise<GallerySnapshot> => ipcRenderer.invoke('gallery:refresh'),
  readTextPreview: (filePath: string): Promise<string> =>
    ipcRenderer.invoke('file:previewText', filePath),
  revealInExplorer: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('file:reveal', filePath),
  openExternalFile: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('file:open', filePath),
  analyzeFolder: (sourceDir: string): Promise<OrganizeAnalysis> =>
    ipcRenderer.invoke('organize:analyze', sourceDir),
  runOrganize: (options: OrganizeOptions): Promise<OrganizeResult> =>
    ipcRenderer.invoke('organize:run', options),
  cancelOrganize: (): Promise<boolean> => ipcRenderer.invoke('organize:cancel'),

  onTelemetry: (cb: (t: ScanTelemetry) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: ScanTelemetry) => cb(data);
    ipcRenderer.on('photorec:telemetry', handler);
    return () => ipcRenderer.removeListener('photorec:telemetry', handler);
  },
  onLog: (cb: (entry: LogEntry) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: LogEntry) => cb(data);
    ipcRenderer.on('photorec:log', handler);
    return () => ipcRenderer.removeListener('photorec:log', handler);
  },
  onGallery: (cb: (snapshot: GallerySnapshot) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: GallerySnapshot) => cb(data);
    ipcRenderer.on('photorec:gallery', handler);
    return () => ipcRenderer.removeListener('photorec:gallery', handler);
  },
  onOrganizeProgress: (cb: (p: OrganizeProgress) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: OrganizeProgress) => cb(data);
    ipcRenderer.on('photorec:organizeProgress', handler);
    return () => ipcRenderer.removeListener('photorec:organizeProgress', handler);
  },
};

contextBridge.exposeInMainWorld('photorecAPI', api);

export type PhotoRecAPI = typeof api;
