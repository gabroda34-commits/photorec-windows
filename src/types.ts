export interface PartitionInfo {
  partitionNumber: number;
  driveLetter: string | null;
  fileSystem: string | null;
  label: string | null;
  sizeBytes: number;
  freeBytes: number | null;
  offsetBytes: number;
  type: string;
}

export interface DiskHealthInfo {
  healthStatus: string;
  mediaType: string;
  temperatureC: number | null;
  wearPercent: number | null;
  readErrorsTotal: number | null;
  readErrorsUncorrected: number | null;
}

export interface DiskInfo {
  number: number;
  devicePath: string;
  friendlyName: string;
  sizeBytes: number;
  busType: string;
  partitionStyle: string;
  operationalStatus: string;
  isSystem: boolean;
  health: DiskHealthInfo;
  partitions: PartitionInfo[];
}

export interface BinaryInfo {
  path: string;
  exists: boolean;
  supportsLogJson: boolean;
  version: string | null;
}

export interface SessionInfo {
  exists: boolean;
  sessionPath: string;
  modifiedAt: number | null;
  sizeBytes: number;
  summary: string | null;
}

export interface ScanConfig {
  binaryPath: string;
  sourceType: 'disk' | 'image';
  devicePath: string;
  partitionNumber: number | null;
  partitionTableMode: 'auto' | 'partition_none' | 'partition_gpt' | 'partition_i386';
  outputDir: string;
  scanMode: 'freespace' | 'wholespace';
  paranoidMode: 'paranoid' | 'paranoid_bf' | 'paranoid_no';
  keepCorrupted: boolean;
  useAllDefaultFormats: boolean;
  enabledExtensions: string[];
  elevate: boolean;
}

export interface RecoveredFileItem {
  id: string;
  name: string;
  path: string;
  dirName: string;
  ext: string;
  category: 'image' | 'video' | 'audio' | 'document' | 'archive' | 'other';
  sizeBytes: number;
  mtimeMs: number;
  mediaUrl: string;
}

export interface ScanTelemetry {
  state: 'idle' | 'starting' | 'running' | 'completed' | 'stopped' | 'error';
  mode: 'logjson' | 'logfile' | 'watch-only';
  startedAt: number | null;
  elapsedSec: number;
  estimatedSec: number | null;
  pass: number;
  currentSector: number | null;
  totalSectors: number | null;
  percent: number | null;
  filesFound: number;
  totalBytesRecovered: number;
  fileStats: Record<string, number>;
  statusMessage: string;
  commandPreview: string;
  outputDir: string | null;
  logPath: string | null;
  jsonLogPath: string | null;
  pid: number | null;
}

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warning' | 'error' | 'progress' | 'debug';
  message: string;
}

export interface GallerySnapshot {
  outputDir: string;
  totalFiles: number;
  totalBytes: number;
  dirCount: number;
  extensionCounts: Record<string, number>;
  categoryCounts: Record<string, number>;
  files: RecoveredFileItem[];
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  ext: string;
  keepPath: string;
  duplicatePaths: string[];
}

export interface CorruptedFileItem {
  path: string;
  name: string;
  ext: string;
  sizeBytes: number;
  reason: string;
}

export interface OrganizeAnalysis {
  sourceDir: string;
  totalFiles: number;
  totalBytes: number;
  duplicateGroupCount: number;
  duplicateFileCount: number;
  duplicateBytesReclaimable: number;
  corruptedCount: number;
  tinyThumbnailCount: number;
  exifDatedCount: number;
  duplicateGroups: DuplicateGroup[];
  corruptedFiles: CorruptedFileItem[];
}

export interface OrganizeOptions {
  sourceDir: string;
  destDir: string;
  mode: 'copy' | 'move';
  structure: 'category-ext' | 'category-date' | 'ext-only' | 'date-only';
  skipDuplicates: boolean;
  corruptedAction: 'include' | 'quarantine' | 'skip';
  minSizeBytes: number;
  minImageDimension: number;
  useExifDate: boolean;
}

export interface OrganizeProgress {
  phase: 'analyzing' | 'organizing';
  processed: number;
  total: number;
  organized: number;
  skippedDuplicates: number;
  quarantined: number;
  skippedSmall: number;
  skippedThumbnails: number;
  errors: number;
}

export interface OrganizeResult {
  destDir: string;
  total: number;
  organized: number;
  skippedDuplicates: number;
  quarantined: number;
  skippedCorrupted: number;
  skippedSmall: number;
  skippedThumbnails: number;
  errors: number;
  cancelled?: boolean;
}

export interface PhotoRecAPI {
  isAdmin: () => Promise<boolean>;
  getDefaultBinaryPath: () => Promise<string>;
  inspectBinary: (binaryPath: string) => Promise<BinaryInfo>;
  listDisks: () => Promise<DiskInfo[]>;
  getDriveFreeSpace: (targetPath: string) => Promise<number | null>;
  checkSession: (outputDir: string) => Promise<SessionInfo>;
  resumeSession: (
    binaryPath: string,
    outputDir: string,
    elevate: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  pickImageFile: () => Promise<string | null>;
  pickOutputFolder: () => Promise<string | null>;
  pickBinaryFile: () => Promise<string | null>;
  buildCommandPreview: (config: ScanConfig) => Promise<string>;
  startScan: (config: ScanConfig) => Promise<{ ok: boolean; error?: string }>;
  stopScan: () => Promise<{ ok: boolean; error?: string }>;
  getTelemetry: () => Promise<ScanTelemetry>;
  watchFolder: (folderPath: string) => Promise<GallerySnapshot>;
  refreshGallery: () => Promise<GallerySnapshot>;
  readTextPreview: (filePath: string) => Promise<string>;
  revealInExplorer: (filePath: string) => Promise<void>;
  openExternalFile: (filePath: string) => Promise<void>;
  analyzeFolder: (sourceDir: string) => Promise<OrganizeAnalysis>;
  runOrganize: (options: OrganizeOptions) => Promise<OrganizeResult>;
  cancelOrganize: () => Promise<boolean>;
  onTelemetry: (cb: (t: ScanTelemetry) => void) => () => void;
  onLog: (cb: (entry: LogEntry) => void) => () => void;
  onGallery: (cb: (snapshot: GallerySnapshot) => void) => () => void;
  onOrganizeProgress: (cb: (p: OrganizeProgress) => void) => () => void;
}

declare global {
  interface Window {
    photorecAPI: PhotoRecAPI;
  }
}
