import fs from 'fs';
import path from 'path';
import { spawn, ChildProcess, execFile } from 'child_process';
import { promisify } from 'util';
import {
  BinaryInfo,
  GallerySnapshot,
  LogEntry,
  RecoveredFileItem,
  ScanConfig,
  ScanTelemetry,
  SessionInfo,
} from './types';

const execFileAsync = promisify(execFile);

const IMAGE_EXTS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'svg', 'ico',
  'heic', 'heif', 'avif', 'cr2', 'nef', 'arw', 'dng', 'orf', 'rw2', 'psd',
]);
const VIDEO_EXTS = new Set([
  'mp4', 'mov', 'avi', 'mkv', 'webm', 'mpg', 'mpeg', 'flv', 'wmv', '3gp', 'm4v', 'm2ts', 'ts',
]);
const AUDIO_EXTS = new Set([
  'mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'wma', 'opus', 'aiff', 'mid',
]);
const DOC_EXTS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt',
  'ods', 'odp', 'csv', 'md', 'html', 'htm', 'xml', 'json', 'log', 'ini', 'sql',
]);
const ARCHIVE_EXTS = new Set([
  'zip', 'rar', '7z', 'gz', 'tar', 'bz2', 'xz', 'iso', 'cab', 'sqlite', 'db', 'mdb',
]);

export function categorizeExtension(ext: string): RecoveredFileItem['category'] {
  const e = ext.toLowerCase();
  if (IMAGE_EXTS.has(e)) return 'image';
  if (VIDEO_EXTS.has(e)) return 'video';
  if (AUDIO_EXTS.has(e)) return 'audio';
  if (DOC_EXTS.has(e)) return 'document';
  if (ARCHIVE_EXTS.has(e)) return 'archive';
  return 'other';
}

export function inspectPhotoRecBinary(binaryPath: string): BinaryInfo {
  if (!binaryPath || !fs.existsSync(binaryPath)) {
    return { path: binaryPath, exists: false, supportsLogJson: false, version: null };
  }
  try {
    const buf = fs.readFileSync(binaryPath);
    const ascii = buf.toString('latin1');
    const supportsLogJson = ascii.includes('/logjson');
    let version: string | null = null;
    const verFile = path.join(path.dirname(binaryPath), 'VERSION.txt');
    if (fs.existsSync(verFile)) {
      version = fs.readFileSync(verFile, 'utf8').trim();
    } else {
      const m = ascii.match(/PhotoRec\s+([0-9]+\.[0-9]+[^\s\0]*)/);
      if (m) version = m[1];
    }
    return { path: binaryPath, exists: true, supportsLogJson, version };
  } catch {
    return { path: binaryPath, exists: true, supportsLogJson: false, version: null };
  }
}

export function checkSessionResume(outputDir: string): SessionInfo {
  if (!outputDir) {
    return { exists: false, sessionPath: '', modifiedAt: null, sizeBytes: 0, summary: null };
  }
  const sesPath = path.join(outputDir, 'photorec.ses');
  if (!fs.existsSync(sesPath)) {
    return { exists: false, sessionPath: sesPath, modifiedAt: null, sizeBytes: 0, summary: null };
  }
  try {
    const stat = fs.statSync(sesPath);
    const content = fs.readFileSync(sesPath, 'utf8');
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    return {
      exists: stat.size > 0,
      sessionPath: sesPath,
      modifiedAt: stat.mtimeMs,
      sizeBytes: stat.size,
      summary: lines[0] ? lines[0].slice(0, 120) : 'Saved PhotoRec checkpoint',
    };
  } catch {
    return { exists: false, sessionPath: sesPath, modifiedAt: null, sizeBytes: 0, summary: null };
  }
}

export function buildPhotoRecCommand(config: ScanConfig, binaryInfo: BinaryInfo): {
  args: string[];
  cmdString: string;
  preview: string;
  logPath: string;
  jsonLogPath: string | null;
} {
  const cmdParts: string[] = [];

  // Partition table / target selection (verified against cgsecurity/testdisk src/chgarch.c & src/phcli.c)
  if (config.partitionNumber === null) {
    // Whole disk requires partition_none; otherwise phcli.c defaults to the 1st partition!
    cmdParts.push(
      config.partitionTableMode !== 'auto' ? config.partitionTableMode : 'partition_none'
    );
  } else {
    if (config.partitionTableMode !== 'auto') {
      cmdParts.push(config.partitionTableMode);
    }
    if (config.partitionNumber > 0) {
      cmdParts.push(String(config.partitionNumber));
    }
  }

  // Options block
  cmdParts.push('options');
  cmdParts.push(config.paranoidMode);
  cmdParts.push(config.keepCorrupted ? 'keep_corrupted_file' : 'keep_corrupted_file_no');

  // File format selection block using exact PhotoRec file_list.c family tokens
  if (!config.useAllDefaultFormats && config.enabledExtensions.length > 0) {
    cmdParts.push('fileopt', 'everything', 'disable');
    const seen = new Set<string>();
    for (const token of config.enabledExtensions) {
      const clean = token.trim().toLowerCase();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      cmdParts.push(clean, 'enable');
    }
  }

  cmdParts.push(config.scanMode);
  cmdParts.push('search');

  const cmdString = cmdParts.join(',');
  const outPrefix = path.join(config.outputDir, 'recup_dir');
  const logPath = path.join(config.outputDir, 'photorec.log');
  const jsonLogPath = binaryInfo.supportsLogJson
    ? path.join(config.outputDir, 'photorec_progress.jsonl')
    : null;

  const args: string[] = ['/log', '/logname', logPath];
  if (jsonLogPath) {
    args.push('/logjson', jsonLogPath);
  }
  args.push('/d', outPrefix, '/cmd', config.devicePath, cmdString);

  const quote = (s: string) => (s.includes(' ') ? `"${s}"` : s);
  const preview = `${quote(config.binaryPath)} ${args.map(quote).join(' ')}`;

  return { args, cmdString, preview, logPath, jsonLogPath };
}

function parseHmsToSeconds(hms: string): number | null {
  const m = hms.match(/(\d+)h(\d+)m(\d+)s/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

export class PhotoRecManager {
  private child: ChildProcess | null = null;
  private elevatedPid: number | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private galleryTimer: NodeJS.Timeout | null = null;
  private jsonOffset = 0;
  private logOffset = 0;
  private watchedOutputDir: string | null = null;
  private telemetry: ScanTelemetry;

  private onTelemetry: (t: ScanTelemetry) => void;
  private onLog: (entry: LogEntry) => void;
  private onGallery: (snapshot: GallerySnapshot) => void;

  constructor(callbacks: {
    onTelemetry: (t: ScanTelemetry) => void;
    onLog: (entry: LogEntry) => void;
    onGallery: (snapshot: GallerySnapshot) => void;
  }) {
    this.onTelemetry = callbacks.onTelemetry;
    this.onLog = callbacks.onLog;
    this.onGallery = callbacks.onGallery;
    this.telemetry = this.createIdleTelemetry();
  }

  private createIdleTelemetry(): ScanTelemetry {
    return {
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
  }

  public getTelemetry(): ScanTelemetry {
    return { ...this.telemetry };
  }

  public getWatchedOutputDir(): string | null {
    return this.watchedOutputDir;
  }

  private emitTelemetry() {
    if (this.telemetry.startedAt && this.telemetry.state === 'running') {
      this.telemetry.elapsedSec = Math.max(
        0,
        Math.floor((Date.now() - this.telemetry.startedAt) / 1000)
      );
    }
    this.onTelemetry({ ...this.telemetry, fileStats: { ...this.telemetry.fileStats } });
  }

  private emitLog(level: LogEntry['level'], message: string) {
    const trimmed = message.trim();
    if (!trimmed) return;
    this.onLog({
      timestamp: new Date().toLocaleTimeString(),
      level,
      message: trimmed,
    });
  }

  public async startScan(config: ScanConfig): Promise<{ ok: boolean; error?: string }> {
    if (this.telemetry.state === 'running' || this.telemetry.state === 'starting') {
      return { ok: false, error: 'A recovery scan is already running.' };
    }

    const binInfo = inspectPhotoRecBinary(config.binaryPath);
    if (!binInfo.exists) {
      return { ok: false, error: `PhotoRec binary not found at: ${config.binaryPath}` };
    }

    try {
      fs.mkdirSync(config.outputDir, { recursive: true });
    } catch (err) {
      return { ok: false, error: `Cannot create output folder: ${String(err)}` };
    }

    const built = buildPhotoRecCommand(config, binInfo);

    // Clear old log files if present so offsets start cleanly
    try {
      if (fs.existsSync(built.logPath)) fs.unlinkSync(built.logPath);
      if (built.jsonLogPath && fs.existsSync(built.jsonLogPath)) fs.unlinkSync(built.jsonLogPath);
    } catch {
      // ignore
    }

    this.jsonOffset = 0;
    this.logOffset = 0;
    this.watchedOutputDir = config.outputDir;

    this.telemetry = {
      state: 'starting',
      mode: built.jsonLogPath ? 'logjson' : 'logfile',
      startedAt: Date.now(),
      elapsedSec: 0,
      estimatedSec: null,
      pass: 1,
      currentSector: null,
      totalSectors: null,
      percent: null,
      filesFound: 0,
      totalBytesRecovered: 0,
      fileStats: {},
      statusMessage: config.elevate
        ? 'Requesting Administrator elevation via UAC...'
        : 'Launching PhotoRec...',
      commandPreview: built.preview,
      outputDir: config.outputDir,
      logPath: built.logPath,
      jsonLogPath: built.jsonLogPath,
      pid: null,
    };
    this.emitTelemetry();
    this.emitLog('info', `Command: ${built.preview}`);

    try {
      if (config.elevate && process.platform === 'win32') {
        const psArgs = built.args.map((a) => `'${a.replace(/'/g, "''")}'`).join(', ');
        const psCwd = config.outputDir.replace(/'/g, "''");
        const psCmd = `$p = Start-Process -FilePath '${config.binaryPath.replace(/'/g, "''")}' -WorkingDirectory '${psCwd}' -ArgumentList @(${psArgs}) -Verb RunAs -PassThru; $p.Id`;
        const { stdout } = await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', psCmd],
          { timeout: 30000 }
        );
        const pid = Number(stdout.trim());
        if (!pid || Number.isNaN(pid)) {
          throw new Error('Elevation was cancelled or failed to return a process ID.');
        }
        this.elevatedPid = pid;
        this.telemetry.pid = pid;
        this.telemetry.state = 'running';
        this.telemetry.statusMessage = `Scanning (elevated PID ${pid})...`;
        this.emitTelemetry();
        this.emitLog('info', `PhotoRec started elevated with PID ${pid}`);
      } else {
        const child = spawn(config.binaryPath, built.args, {
          cwd: config.outputDir,
          windowsHide: true,
        });
        this.child = child;
        this.telemetry.pid = child.pid ?? null;
        this.telemetry.state = 'running';
        this.telemetry.statusMessage = 'Scanning...';
        this.emitTelemetry();

        child.stdout?.on('data', (chunk: Buffer) => {
          this.parseLogText(chunk.toString('utf8'));
        });
        child.stderr?.on('data', (chunk: Buffer) => {
          this.emitLog('warning', chunk.toString('utf8'));
        });
        child.on('error', (err) => {
          this.telemetry.state = 'error';
          this.telemetry.statusMessage = `Process error: ${err.message}`;
          this.emitLog('error', err.message);
          this.emitTelemetry();
          this.stopPolling();
        });
        child.on('exit', (code) => {
          this.child = null;
          this.tailFiles();
          this.scanGalleryNow();
          if (this.telemetry.state === 'running' || this.telemetry.state === 'starting') {
            this.telemetry.state = code === 0 ? 'completed' : 'stopped';
            this.telemetry.statusMessage =
              code === 0 ? 'Recovery completed' : `PhotoRec exited (code ${code ?? 'unknown'})`;
            if (code === 0 && this.telemetry.percent !== null) {
              this.telemetry.percent = 100;
            }
            this.emitTelemetry();
          }
          this.stopPolling();
        });
      }

      this.startPolling();
      this.startGalleryWatch(config.outputDir);
      return { ok: true };
    } catch (err) {
      this.telemetry.state = 'error';
      this.telemetry.statusMessage = err instanceof Error ? err.message : String(err);
      this.emitLog('error', this.telemetry.statusMessage);
      this.emitTelemetry();
      return { ok: false, error: this.telemetry.statusMessage };
    }
  }

  public async stopScan(): Promise<{ ok: boolean; error?: string }> {
    if (this.child) {
      this.telemetry.state = 'stopped';
      this.telemetry.statusMessage = 'Stopping scan...';
      this.emitTelemetry();
      try {
        this.child.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.child = null;
      this.stopPolling();
      this.telemetry.statusMessage = 'Recovery stopped by user';
      this.emitTelemetry();
      return { ok: true };
    }

    if (this.elevatedPid) {
      try {
        // Attempt graceful close first so PhotoRec can flush photorec.ses, then force if still alive
        await execFileAsync(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-Command',"Stop-Process -Id ${this.elevatedPid} -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2; if (Get-Process -Id ${this.elevatedPid} -ErrorAction SilentlyContinue) { taskkill /PID ${this.elevatedPid} /F }" -Verb RunAs -WindowStyle Hidden -Wait`,
          ],
          { timeout: 20000 }
        );
        this.elevatedPid = null;
        this.telemetry.state = 'stopped';
        this.telemetry.statusMessage = 'Recovery stopped (checkpoint saved if supported)';
        this.emitTelemetry();
        this.stopPolling();
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: `Could not stop elevated process (you can press Q or Ctrl+C in the PhotoRec console window to save photorec.ses cleanly): ${String(err)}`,
        };
      }
    }

    return { ok: true };
  }

  public async resumeSession(
    binaryPath: string,
    outputDir: string,
    elevate: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    const ses = checkSessionResume(outputDir);
    if (!ses.exists) {
      return { ok: false, error: 'No photorec.ses checkpoint found in this folder.' };
    }
    const binInfo = inspectPhotoRecBinary(binaryPath);
    if (!binInfo.exists) {
      return { ok: false, error: `PhotoRec binary not found at: ${binaryPath}` };
    }

    const logPath = path.join(outputDir, 'photorec.log');
    const jsonLogPath = binInfo.supportsLogJson
      ? path.join(outputDir, 'photorec_progress.jsonl')
      : null;
    const args: string[] = ['/log', '/logname', logPath];
    if (jsonLogPath) args.push('/logjson', jsonLogPath);

    this.jsonOffset = 0;
    this.logOffset = fs.existsSync(logPath) ? fs.statSync(logPath).size : 0;
    this.watchedOutputDir = outputDir;

    this.telemetry = {
      ...this.createIdleTelemetry(),
      state: 'running',
      mode: jsonLogPath ? 'logjson' : 'logfile',
      startedAt: Date.now(),
      pass: 1,
      statusMessage: 'Resuming previous PhotoRec session (photorec.ses)...',
      outputDir,
      logPath,
      jsonLogPath,
    };
    this.emitTelemetry();
    this.emitLog('info', `Resuming session from ${ses.sessionPath}`);

    try {
      if (elevate && process.platform === 'win32') {
        const psArgs = args.map((a) => `'${a.replace(/'/g, "''")}'`).join(', ');
        const psCwd = outputDir.replace(/'/g, "''");
        const psCmd = `$p = Start-Process -FilePath '${binaryPath.replace(/'/g, "''")}' -WorkingDirectory '${psCwd}' -ArgumentList @(${psArgs}) -Verb RunAs -PassThru; $p.Id`;
        const { stdout } = await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', psCmd],
          { timeout: 30000 }
        );
        const pid = Number(stdout.trim());
        if (!pid || Number.isNaN(pid)) {
          throw new Error('Elevation was cancelled.');
        }
        this.elevatedPid = pid;
        this.telemetry.pid = pid;
        this.emitTelemetry();
      } else {
        const child = spawn(binaryPath, args, { cwd: outputDir });
        this.child = child;
        this.telemetry.pid = child.pid ?? null;
        this.emitTelemetry();
        child.on('exit', () => {
          this.child = null;
          this.tailFiles();
          this.scanGalleryNow();
          this.telemetry.state = 'completed';
          this.telemetry.statusMessage = 'Resumed session finished';
          this.emitTelemetry();
          this.stopPolling();
        });
      }

      this.startPolling();
      this.startGalleryWatch(outputDir);
      return { ok: true };
    } catch (err) {
      this.telemetry.state = 'error';
      this.telemetry.statusMessage = err instanceof Error ? err.message : String(err);
      this.emitTelemetry();
      return { ok: false, error: this.telemetry.statusMessage };
    }
  }

  public watchExistingFolder(folderPath: string): GallerySnapshot {
    this.watchedOutputDir = folderPath;
    if (this.telemetry.state === 'idle') {
      this.telemetry.mode = 'watch-only';
      this.telemetry.outputDir = folderPath;
      this.telemetry.statusMessage = `Inspecting ${path.basename(folderPath)}`;
      this.emitTelemetry();
    }
    this.startGalleryWatch(folderPath);
    return this.scanGalleryNow();
  }

  public stopGalleryWatch() {
    if (this.galleryTimer) {
      clearInterval(this.galleryTimer);
      this.galleryTimer = null;
    }
  }

  private startGalleryWatch(folderPath: string) {
    this.watchedOutputDir = folderPath;
    this.stopGalleryWatch();
    this.scanGalleryNow();
    this.galleryTimer = setInterval(() => {
      this.scanGalleryNow();
    }, 2000);
  }

  private startPolling() {
    this.stopPolling();
    this.pollTimer = setInterval(async () => {
      this.tailFiles();
      if (this.elevatedPid) {
        const alive = await this.isPidAlive(this.elevatedPid);
        if (!alive) {
          this.elevatedPid = null;
          this.tailFiles();
          this.scanGalleryNow();
          if (this.telemetry.state === 'running') {
            this.telemetry.state = 'completed';
            this.telemetry.statusMessage = 'Recovery process finished';
            this.emitTelemetry();
          }
          this.stopPolling();
        }
      } else {
        this.emitTelemetry();
      }
    }, 1000);
  }

  private stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async isPidAlive(pid: number): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { '1' } else { '0' }`,
        ],
        { timeout: 4000 }
      );
      return stdout.trim() === '1';
    } catch {
      return false;
    }
  }

  private tailFiles() {
    if (this.telemetry.jsonLogPath && fs.existsSync(this.telemetry.jsonLogPath)) {
      try {
        const stat = fs.statSync(this.telemetry.jsonLogPath);
        if (stat.size > this.jsonOffset) {
          const fd = fs.openSync(this.telemetry.jsonLogPath, 'r');
          const len = stat.size - this.jsonOffset;
          const buf = Buffer.alloc(len);
          fs.readSync(fd, buf, 0, len, this.jsonOffset);
          fs.closeSync(fd);
          this.jsonOffset = stat.size;
          const lines = buf.toString('utf8').split(/\r?\n/);
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const ev = JSON.parse(line);
              this.handleJsonEvent(ev);
            } catch {
              // partial line, ignore
            }
          }
        }
      } catch {
        // file locked momentarily
      }
    }

    if (this.telemetry.logPath && fs.existsSync(this.telemetry.logPath)) {
      try {
        const stat = fs.statSync(this.telemetry.logPath);
        if (stat.size > this.logOffset) {
          const fd = fs.openSync(this.telemetry.logPath, 'r');
          const len = stat.size - this.logOffset;
          const buf = Buffer.alloc(len);
          fs.readSync(fd, buf, 0, len, this.logOffset);
          fs.closeSync(fd);
          this.logOffset = stat.size;
          this.parseLogText(buf.toString('utf8'));
        }
      } catch {
        // file locked momentarily
      }
    }
  }

  private handleJsonEvent(ev: Record<string, unknown>) {
    const type = String(ev.type ?? '');
    if (type === 'progress') {
      if (typeof ev.pass === 'number') this.telemetry.pass = ev.pass;
      if (typeof ev.current_sector === 'number') this.telemetry.currentSector = ev.current_sector;
      if (typeof ev.total_sectors === 'number') this.telemetry.totalSectors = ev.total_sectors;
      if (
        this.telemetry.currentSector !== null &&
        this.telemetry.totalSectors &&
        this.telemetry.totalSectors > 0
      ) {
        this.telemetry.percent = Math.min(
          100,
          Number(((this.telemetry.currentSector / this.telemetry.totalSectors) * 100).toFixed(2))
        );
      }
      if (typeof ev.files_found === 'number') this.telemetry.filesFound = ev.files_found;
      if (typeof ev.estimated_time === 'string') {
        this.telemetry.estimatedSec = parseHmsToSeconds(ev.estimated_time);
      }
      if (ev.file_stats && typeof ev.file_stats === 'object') {
        this.telemetry.fileStats = ev.file_stats as Record<string, number>;
      }
      this.emitTelemetry();
    } else if (type === 'completion') {
      this.telemetry.state = 'completed';
      this.telemetry.percent = 100;
      if (typeof ev.total_files === 'number') this.telemetry.filesFound = ev.total_files;
      if (ev.final_stats && typeof ev.final_stats === 'object') {
        this.telemetry.fileStats = ev.final_stats as Record<string, number>;
      }
      this.telemetry.statusMessage = String(ev.status ?? 'Recovery completed');
      this.emitTelemetry();
      this.emitLog('info', this.telemetry.statusMessage);
    } else if (type === 'log') {
      const lvl = String(ev.level ?? 'info');
      const mapped: LogEntry['level'] =
        lvl === 'error' || lvl === 'critical'
          ? 'error'
          : lvl === 'warning'
          ? 'warning'
          : lvl === 'progress'
          ? 'progress'
          : 'info';
      this.emitLog(mapped, String(ev.message ?? ''));
    }
  }

  private parseLogText(text: string) {
    const lines = text.split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;

      // Parse sector progress lines like "Reading sector 123456/9876543" or "Pass 1 - Reading sector ..."
      const sectorMatch = line.match(/Reading sector\s+(\d+)\s*\/\s*(\d+)/i);
      if (sectorMatch) {
        const cur = Number(sectorMatch[1]);
        const tot = Number(sectorMatch[2]);
        this.telemetry.currentSector = cur;
        this.telemetry.totalSectors = tot;
        if (tot > 0) {
          this.telemetry.percent = Math.min(100, Number(((cur / tot) * 100).toFixed(2)));
        }
      }
      const passMatch = line.match(/Pass\s+(\d+)/i);
      if (passMatch) {
        this.telemetry.pass = Number(passMatch[1]);
      }

      if (
        line.includes('recup_dir') ||
        line.includes('Pass ') ||
        line.includes('Disk ') ||
        line.includes('Error') ||
        line.includes('error') ||
        line.includes('recovered') ||
        line.includes('files saved') ||
        line.includes('New options')
      ) {
        const level: LogEntry['level'] = /error|failed|cannot/i.test(line)
          ? 'error'
          : /warn/i.test(line)
          ? 'warning'
          : 'info';
        this.emitLog(level, line);
      }
    }
    this.emitTelemetry();
  }

  public scanGalleryNow(): GallerySnapshot {
    const baseDir = this.watchedOutputDir;
    const empty: GallerySnapshot = {
      outputDir: baseDir ?? '',
      totalFiles: 0,
      totalBytes: 0,
      dirCount: 0,
      extensionCounts: {},
      categoryCounts: { image: 0, video: 0, audio: 0, document: 0, archive: 0, other: 0 },
      files: [],
    };
    if (!baseDir || !fs.existsSync(baseDir)) {
      this.onGallery(empty);
      return empty;
    }

    const dirsToScan: { dirPath: string; dirName: string }[] = [];
    try {
      const entries = fs.readdirSync(baseDir, { withFileTypes: true });
      const recupDirs = entries.filter((e) => e.isDirectory() && /^recup_dir\.\d+$/i.test(e.name));
      if (recupDirs.length > 0) {
        for (const d of recupDirs) {
          dirsToScan.push({ dirPath: path.join(baseDir, d.name), dirName: d.name });
        }
      } else {
        // Allow inspecting a single recup_dir.1 directly too
        dirsToScan.push({ dirPath: baseDir, dirName: path.basename(baseDir) });
      }
    } catch {
      this.onGallery(empty);
      return empty;
    }

    const files: RecoveredFileItem[] = [];
    const extCounts: Record<string, number> = {};
    const catCounts: Record<string, number> = {
      image: 0,
      video: 0,
      audio: 0,
      document: 0,
      archive: 0,
      other: 0,
    };
    let totalBytes = 0;

    for (const dir of dirsToScan) {
      let items: fs.Dirent[];
      try {
        items = fs.readdirSync(dir.dirPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const item of items) {
        if (!item.isFile()) continue;
        if (
          item.name === 'report.xml' ||
          item.name === 'photorec.log' ||
          item.name === 'photorec.ses' ||
          item.name === 'photorec_progress.jsonl'
        ) {
          continue;
        }
        const fullPath = path.join(dir.dirPath, item.name);
        let stat: fs.Stats;
        try {
          stat = fs.statSync(fullPath);
        } catch {
          continue;
        }
        const ext = path.extname(item.name).replace(/^\./, '').toLowerCase() || 'unknown';
        const category = categorizeExtension(ext);
        totalBytes += stat.size;
        extCounts[ext] = (extCounts[ext] ?? 0) + 1;
        catCounts[category] = (catCounts[category] ?? 0) + 1;

        files.push({
          id: `${dir.dirName}/${item.name}`,
          name: item.name,
          path: fullPath,
          dirName: dir.dirName,
          ext,
          category,
          sizeBytes: stat.size,
          mtimeMs: stat.mtimeMs,
          mediaUrl: `photorec-media://file?path=${encodeURIComponent(fullPath)}`,
        });
      }
    }

    // Sort newest first by default
    files.sort((a, b) => b.mtimeMs - a.mtimeMs);

    // Sync disk-observed counts into telemetry (especially helpful when /logjson isn't present)
    this.telemetry.totalBytesRecovered = totalBytes;
    if (files.length >= this.telemetry.filesFound || this.telemetry.mode !== 'logjson') {
      this.telemetry.filesFound = files.length;
      if (Object.keys(extCounts).length > 0 && this.telemetry.mode !== 'logjson') {
        this.telemetry.fileStats = { ...extCounts };
      }
    }
    this.emitTelemetry();

    const snapshot: GallerySnapshot = {
      outputDir: baseDir,
      totalFiles: files.length,
      totalBytes,
      dirCount: dirsToScan.length,
      extensionCounts: extCounts,
      categoryCounts: catCounts,
      files: files.slice(0, 2000), // cap IPC payload for silky UI even with 50k files
    };
    this.onGallery(snapshot);
    return snapshot;
  }

  public dispose() {
    this.stopPolling();
    this.stopGalleryWatch();
    if (this.child) {
      try {
        this.child.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.child = null;
    }
  }
}
