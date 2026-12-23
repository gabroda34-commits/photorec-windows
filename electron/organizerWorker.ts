import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { parentPort, workerData } from 'worker_threads';
import {
  CorruptedFileItem,
  DuplicateGroup,
  OrganizeAnalysis,
  OrganizeOptions,
  OrganizeProgress,
  OrganizeResult,
} from './types';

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

function categorizeExtension(ext: string): string {
  const e = ext.toLowerCase();
  if (IMAGE_EXTS.has(e)) return 'image';
  if (VIDEO_EXTS.has(e)) return 'video';
  if (AUDIO_EXTS.has(e)) return 'audio';
  if (DOC_EXTS.has(e)) return 'document';
  if (ARCHIVE_EXTS.has(e)) return 'archive';
  return 'other';
}

function collectRecoveryFiles(baseDir: string): string[] {
  if (!baseDir || !fs.existsSync(baseDir)) return [];
  const dirsToScan: string[] = [];
  try {
    const entries = fs.readdirSync(baseDir, { withFileTypes: true });
    const recupDirs = entries.filter((e) => e.isDirectory() && /^recup_dir\.\d+$/i.test(e.name));
    if (recupDirs.length > 0) {
      for (const d of recupDirs) dirsToScan.push(path.join(baseDir, d.name));
    } else {
      dirsToScan.push(baseDir);
    }
  } catch {
    return [];
  }

  const out: string[] = [];
  for (const dir of dirsToScan) {
    let items: fs.Dirent[];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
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
      out.push(path.join(dir, item.name));
    }
  }
  return out;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(65536);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

/** Extract width/height from JPEG, PNG, GIF, BMP, WebP headers without external deps */
function readImageDimensions(buf: Buffer, ext: string): { width: number; height: number } | null {
  const e = ext.toLowerCase();
  try {
    if (e === 'png' && buf.length >= 24) {
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
      }
    } else if (e === 'gif' && buf.length >= 10) {
      if (buf.toString('latin1', 0, 4) === 'GIF8') {
        return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
      }
    } else if (e === 'bmp' && buf.length >= 26) {
      if (buf[0] === 0x42 && buf[1] === 0x4d) {
        return { width: Math.abs(buf.readInt32LE(18)), height: Math.abs(buf.readInt32LE(22)) };
      }
    } else if (e === 'webp' && buf.length >= 30) {
      if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
        const chunk = buf.toString('latin1', 12, 16);
        if (chunk === 'VP8X' && buf.length >= 30) {
          const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
          const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
          return { width: w, height: h };
        }
        if (chunk === 'VP8 ' && buf.length >= 30) {
          return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
        }
        if (chunk === 'VP8L' && buf.length >= 25) {
          const bits = buf.readUInt32LE(21);
          return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
        }
      }
    } else if ((e === 'jpg' || e === 'jpeg') && buf.length >= 16) {
      if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
      let offset = 2;
      while (offset + 4 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset++;
          continue;
        }
        while (offset < buf.length && buf[offset] === 0xff) offset++;
        if (offset >= buf.length) break;
        const marker = buf[offset++];
        if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
        if (offset + 2 > buf.length) break;
        const segLen = buf.readUInt16BE(offset);
        if (segLen < 2) break;
        // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          if (offset + 7 <= buf.length) {
            const height = buf.readUInt16BE(offset + 3);
            const width = buf.readUInt16BE(offset + 5);
            return { width, height };
          }
        }
        offset += segLen;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Extract EXIF DateTimeOriginal (YYYY:MM:DD HH:MM:SS) from JPEG/TIFF or MP4 mvhd creation date */
function extractCaptureYearMonth(buf: Buffer, ext: string): string | null {
  const e = ext.toLowerCase();
  try {
    if (e === 'jpg' || e === 'jpeg' || e === 'tif' || e === 'tiff' || e === 'cr2' || e === 'nef' || e === 'dng' || e === 'arw') {
      // Fast reliable ASCII EXIF timestamp scan (e.g. "2024:08:15 14:22:09") inside EXIF/APP1 header
      const ascii = buf.toString('latin1');
      const matches = ascii.match(/(?:19[89]\d|20[0-3]\d):(?:0[1-9]|1[0-2]):(?:0[1-9]|[12]\d|3[01])\s[0-2]\d:[0-5]\d:[0-5]\d/g);
      if (matches && matches.length > 0) {
        const parts = matches[0].split(':');
        return `${parts[0]}-${parts[1]}`;
      }
    } else if (e === 'mp4' || e === 'mov' || e === 'm4v' || e === '3gp') {
      const idx = buf.indexOf(Buffer.from('mvhd'));
      if (idx !== -1 && idx + 16 < buf.length) {
        const version = buf[idx + 4];
        let macSeconds = 0;
        if (version === 0 && idx + 12 <= buf.length) {
          macSeconds = buf.readUInt32BE(idx + 8);
        } else if (version === 1 && idx + 16 <= buf.length) {
          macSeconds = Number(buf.readBigUInt64BE(idx + 8));
        }
        // Mac epoch 1904-01-01 -> Unix epoch 1970-01-01 offset is 2082844800 seconds
        const unixSec = macSeconds - 2082844800;
        if (unixSec > 631152000 && unixSec < 2208988800) {
          const d = new Date(unixSec * 1000);
          return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function inspectFileHeader(
  filePath: string,
  sizeBytes: number,
  ext: string
): {
  corruptReason: string | null;
  dimensions: { width: number; height: number } | null;
  captureYm: string | null;
} {
  if (sizeBytes === 0) {
    return { corruptReason: 'Zero-byte file', dimensions: null, captureYm: null };
  }
  const e = ext.toLowerCase();
  let fd: number;
  try {
    fd = fs.openSync(filePath, 'r');
  } catch {
    return { corruptReason: 'Unreadable file', dimensions: null, captureYm: null };
  }

  try {
    const headLen = Math.min(sizeBytes, 65536);
    const head = Buffer.alloc(headLen);
    fs.readSync(fd, head, 0, headLen, 0);

    const tailLen = Math.min(sizeBytes, 64);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, Math.max(0, sizeBytes - tailLen));

    let corruptReason: string | null = null;
    if (e === 'jpg' || e === 'jpeg') {
      if (headLen < 3 || head[0] !== 0xff || head[1] !== 0xd8) {
        corruptReason = 'Invalid JPEG header (missing SOI)';
      } else {
        let hasEoi = false;
        for (let i = 0; i < tailLen - 1; i++) {
          if (tail[i] === 0xff && tail[i + 1] === 0xd9) {
            hasEoi = true;
            break;
          }
        }
        if (!hasEoi) corruptReason = 'Truncated JPEG (missing EOI marker)';
      }
    } else if (e === 'png') {
      const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (headLen < 8 || !head.subarray(0, 8).equals(pngSig)) {
        corruptReason = 'Invalid PNG signature';
      } else if (!tail.includes(Buffer.from('IEND'))) {
        corruptReason = 'Truncated PNG (missing IEND chunk)';
      }
    } else if (e === 'pdf') {
      if (!head.toString('latin1', 0, Math.min(headLen, 16)).startsWith('%PDF')) {
        corruptReason = 'Invalid PDF header';
      } else if (!tail.toString('latin1').includes('%%EOF')) {
        corruptReason = 'Truncated PDF (missing %%EOF)';
      }
    } else if (e === 'zip' || e === 'docx' || e === 'xlsx' || e === 'pptx' || e === 'odt') {
      if (headLen < 2 || head[0] !== 0x50 || head[1] !== 0x4b) {
        corruptReason = 'Invalid ZIP/Office header (missing PK)';
      }
    } else if (e === 'gif') {
      if (head.toString('latin1', 0, 4) !== 'GIF8') corruptReason = 'Invalid GIF header';
    } else if (e === 'webp') {
      if (head.toString('latin1', 0, 4) !== 'RIFF' || head.toString('latin1', 8, 12) !== 'WEBP') {
        corruptReason = 'Invalid WebP header';
      }
    } else if (e === 'mp4' || e === 'mov' || e === 'm4a' || e === '3gp') {
      const headerStr = head.toString('latin1', 0, Math.min(headLen, 64));
      if (
        !headerStr.includes('ftyp') &&
        !headerStr.includes('moov') &&
        !headerStr.includes('mdat') &&
        !headerStr.includes('wide') &&
        !headerStr.includes('free')
      ) {
        corruptReason = 'Invalid MP4/MOV container header';
      }
    }

    const dimensions = IMAGE_EXTS.has(e) ? readImageDimensions(head, e) : null;
    const captureYm = extractCaptureYearMonth(head, e);
    return { corruptReason, dimensions, captureYm };
  } catch {
    return { corruptReason: 'Read error during integrity check', dimensions: null, captureYm: null };
  } finally {
    fs.closeSync(fd);
  }
}

function getUniqueTargetPath(targetDir: string, fileName: string): string {
  let candidate = path.join(targetDir, fileName);
  if (!fs.existsSync(candidate)) return candidate;
  const parsed = path.parse(fileName);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(targetDir, `${parsed.name}_${counter}${parsed.ext}`);
    counter++;
  }
  return candidate;
}

function runAnalyze(sourceDir: string): OrganizeAnalysis {
  const filePaths = collectRecoveryFiles(sourceDir);
  const sizeGroups = new Map<
    number,
    { path: string; name: string; ext: string; sizeBytes: number; mtimeMs: number }[]
  >();
  const corruptedFiles: CorruptedFileItem[] = [];
  let totalBytes = 0;
  let tinyThumbnailCount = 0;
  let exifDatedCount = 0;
  const total = filePaths.length;

  for (let i = 0; i < total; i++) {
    const fp = filePaths[i];
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fp);
    } catch {
      continue;
    }
    const name = path.basename(fp);
    const ext = path.extname(name).replace(/^\./, '').toLowerCase() || 'unknown';
    totalBytes += stat.size;

    const info = inspectFileHeader(fp, stat.size, ext);
    if (info.corruptReason) {
      corruptedFiles.push({
        path: fp,
        name,
        ext,
        sizeBytes: stat.size,
        reason: info.corruptReason,
      });
    }
    if (info.dimensions && Math.max(info.dimensions.width, info.dimensions.height) < 300) {
      tinyThumbnailCount++;
    }
    if (info.captureYm) {
      exifDatedCount++;
    }

    if (stat.size > 0) {
      const arr = sizeGroups.get(stat.size) ?? [];
      arr.push({ path: fp, name, ext, sizeBytes: stat.size, mtimeMs: stat.mtimeMs });
      sizeGroups.set(stat.size, arr);
    }

    if ((i + 1) % 50 === 0 || i + 1 === total) {
      const prog: OrganizeProgress = {
        phase: 'analyzing',
        processed: i + 1,
        total,
        organized: 0,
        skippedDuplicates: 0,
        quarantined: corruptedFiles.length,
        skippedSmall: 0,
        skippedThumbnails: tinyThumbnailCount,
        errors: 0,
      };
      parentPort?.postMessage({ type: 'progress', data: prog });
    }
  }

  const hashGroups = new Map<
    string,
    { path: string; name: string; ext: string; sizeBytes: number; mtimeMs: number }[]
  >();
  for (const [, group] of sizeGroups) {
    if (group.length < 2) continue;
    for (const item of group) {
      try {
        const hash = sha256File(item.path);
        const list = hashGroups.get(hash) ?? [];
        list.push(item);
        hashGroups.set(hash, list);
      } catch {
        // ignore
      }
    }
  }

  const duplicateGroups: DuplicateGroup[] = [];
  let duplicateFileCount = 0;
  let duplicateBytesReclaimable = 0;

  for (const [hash, items] of hashGroups) {
    if (items.length < 2) continue;
    items.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const keep = items[0];
    const dupes = items.slice(1);
    duplicateFileCount += dupes.length;
    duplicateBytesReclaimable += dupes.reduce((sum, d) => sum + d.sizeBytes, 0);
    duplicateGroups.push({
      hash: hash.slice(0, 12),
      sizeBytes: keep.sizeBytes,
      ext: keep.ext,
      keepPath: keep.path,
      duplicatePaths: dupes.map((d) => d.path),
    });
  }

  duplicateGroups.sort(
    (a, b) => b.sizeBytes * b.duplicatePaths.length - a.sizeBytes * a.duplicatePaths.length
  );

  return {
    sourceDir,
    totalFiles: filePaths.length,
    totalBytes,
    duplicateGroupCount: duplicateGroups.length,
    duplicateFileCount,
    duplicateBytesReclaimable,
    corruptedCount: corruptedFiles.length,
    tinyThumbnailCount,
    exifDatedCount,
    duplicateGroups: duplicateGroups.slice(0, 200),
    corruptedFiles: corruptedFiles.slice(0, 500),
  };
}

function runOrganizeTask(options: OrganizeOptions): OrganizeResult {
  const filePaths = collectRecoveryFiles(options.sourceDir);
  const total = filePaths.length;

  // Build full SHA-256 duplicate set if requested
  const duplicateSet = new Set<string>();
  if (options.skipDuplicates) {
    const sizeMap = new Map<number, string[]>();
    for (const fp of filePaths) {
      try {
        const s = fs.statSync(fp).size;
        if (s > 0) {
          const arr = sizeMap.get(s) ?? [];
          arr.push(fp);
          sizeMap.set(s, arr);
        }
      } catch {
        // ignore
      }
    }
    const seenHashes = new Set<string>();
    for (const [, arr] of sizeMap) {
      if (arr.length < 2) continue;
      for (const fp of arr) {
        try {
          const h = sha256File(fp);
          if (seenHashes.has(h)) duplicateSet.add(fp);
          else seenHashes.add(h);
        } catch {
          // ignore
        }
      }
    }
  }

  fs.mkdirSync(options.destDir, { recursive: true });

  const CATEGORY_FOLDER: Record<string, string> = {
    image: 'Images',
    video: 'Videos',
    audio: 'Audio',
    document: 'Documents',
    archive: 'Archives',
    other: 'Other',
  };

  let processed = 0;
  let organized = 0;
  let skippedDuplicates = 0;
  let quarantined = 0;
  let skippedCorrupted = 0;
  let skippedSmall = 0;
  let skippedThumbnails = 0;
  let errors = 0;

  for (const fp of filePaths) {
    processed++;
    try {
      const stat = fs.statSync(fp);
      const name = path.basename(fp);
      const ext = path.extname(name).replace(/^\./, '').toLowerCase() || 'unknown';

      if (options.minSizeBytes > 0 && stat.size < options.minSizeBytes) {
        skippedSmall++;
        continue;
      }

      if (options.skipDuplicates && duplicateSet.has(fp)) {
        skippedDuplicates++;
        continue;
      }

      const info = inspectFileHeader(fp, stat.size, ext);

      if (
        options.minImageDimension > 0 &&
        info.dimensions &&
        Math.max(info.dimensions.width, info.dimensions.height) < options.minImageDimension
      ) {
        skippedThumbnails++;
        continue;
      }

      let subDir: string;
      if (info.corruptReason && options.corruptedAction === 'skip') {
        skippedCorrupted++;
        continue;
      } else if (info.corruptReason && options.corruptedAction === 'quarantine') {
        subDir = path.join('_Corrupted', ext);
        quarantined++;
      } else {
        const cat = CATEGORY_FOLDER[categorizeExtension(ext)] ?? 'Other';
        const d = new Date(stat.mtimeMs);
        const fallbackYm = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const ym = options.useExifDate && info.captureYm ? info.captureYm : fallbackYm;

        if (options.structure === 'category-ext') {
          subDir = path.join(cat, ext);
        } else if (options.structure === 'category-date') {
          subDir = path.join(cat, ym);
        } else if (options.structure === 'ext-only') {
          subDir = ext;
        } else {
          subDir = ym;
        }
      }

      const targetDir = path.join(options.destDir, subDir);
      fs.mkdirSync(targetDir, { recursive: true });
      const targetPath = getUniqueTargetPath(targetDir, name);

      if (options.mode === 'move') {
        try {
          fs.renameSync(fp, targetPath);
        } catch {
          fs.copyFileSync(fp, targetPath);
          fs.unlinkSync(fp);
        }
      } else {
        fs.copyFileSync(fp, targetPath);
      }
      organized++;
    } catch {
      errors++;
    }

    if (processed % 25 === 0 || processed === total) {
      const prog: OrganizeProgress = {
        phase: 'organizing',
        processed,
        total,
        organized,
        skippedDuplicates,
        quarantined,
        skippedSmall,
        skippedThumbnails,
        errors,
      };
      parentPort?.postMessage({ type: 'progress', data: prog });
    }
  }

  return {
    destDir: options.destDir,
    total,
    organized,
    skippedDuplicates,
    quarantined,
    skippedCorrupted,
    skippedSmall,
    skippedThumbnails,
    errors,
  };
}

const task = workerData as
  | { task: 'analyze'; sourceDir: string }
  | { task: 'organize'; options: OrganizeOptions };

try {
  if (task.task === 'analyze') {
    const data = runAnalyze(task.sourceDir);
    parentPort?.postMessage({ type: 'done', data });
  } else {
    const data = runOrganizeTask(task.options);
    parentPort?.postMessage({ type: 'done', data });
  }
} catch (err) {
  parentPort?.postMessage({
    type: 'error',
    error: err instanceof Error ? err.message : String(err),
  });
}
