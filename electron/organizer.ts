import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { categorizeExtension } from './photorecRunner';
import {
  CorruptedFileItem,
  DuplicateGroup,
  OrganizeAnalysis,
  OrganizeOptions,
  OrganizeProgress,
  OrganizeResult,
} from './types';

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

export function checkFileIntegrity(filePath: string, sizeBytes: number, ext: string): string | null {
  if (sizeBytes === 0) return 'Zero-byte file';
  const e = ext.toLowerCase();

  let fd: number;
  try {
    fd = fs.openSync(filePath, 'r');
  } catch {
    return 'Unreadable file';
  }

  try {
    const headLen = Math.min(sizeBytes, 64);
    const head = Buffer.alloc(headLen);
    fs.readSync(fd, head, 0, headLen, 0);

    const tailLen = Math.min(sizeBytes, 64);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, Math.max(0, sizeBytes - tailLen));

    if (e === 'jpg' || e === 'jpeg') {
      if (headLen < 3 || head[0] !== 0xff || head[1] !== 0xd8) {
        return 'Invalid JPEG header (missing SOI)';
      }
      // Check for FFD9 EOI in last 64 bytes
      let hasEoi = false;
      for (let i = 0; i < tailLen - 1; i++) {
        if (tail[i] === 0xff && tail[i + 1] === 0xd9) {
          hasEoi = true;
          break;
        }
      }
      if (!hasEoi) return 'Truncated JPEG (missing EOI marker)';
    } else if (e === 'png') {
      const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (headLen < 8 || !head.subarray(0, 8).equals(pngSig)) {
        return 'Invalid PNG signature';
      }
      if (!tail.includes(Buffer.from('IEND'))) {
        return 'Truncated PNG (missing IEND chunk)';
      }
    } else if (e === 'pdf') {
      if (!head.toString('latin1').startsWith('%PDF')) {
        return 'Invalid PDF header';
      }
      if (!tail.toString('latin1').includes('%%EOF')) {
        return 'Truncated PDF (missing %%EOF)';
      }
    } else if (e === 'zip' || e === 'docx' || e === 'xlsx' || e === 'pptx' || e === 'odt') {
      if (headLen < 2 || head[0] !== 0x50 || head[1] !== 0x4b) {
        return 'Invalid ZIP/Office header (missing PK)';
      }
    } else if (e === 'gif') {
      const s = head.toString('latin1', 0, 4);
      if (s !== 'GIF8') return 'Invalid GIF header';
    } else if (e === 'webp') {
      if (head.toString('latin1', 0, 4) !== 'RIFF' || head.toString('latin1', 8, 12) !== 'WEBP') {
        return 'Invalid WebP header';
      }
    } else if (e === 'mp4' || e === 'mov' || e === 'm4a' || e === '3gp') {
      const headerStr = head.toString('latin1');
      if (
        !headerStr.includes('ftyp') &&
        !headerStr.includes('moov') &&
        !headerStr.includes('mdat') &&
        !headerStr.includes('wide') &&
        !headerStr.includes('free')
      ) {
        return 'Invalid MP4/MOV container header';
      }
    }
    return null;
  } catch {
    return 'Read error during integrity check';
  } finally {
    fs.closeSync(fd);
  }
}

export function analyzeRecoveryFolder(sourceDir: string): OrganizeAnalysis {
  const filePaths = collectRecoveryFiles(sourceDir);
  const sizeGroups = new Map<number, { path: string; name: string; ext: string; sizeBytes: number; mtimeMs: number }[]>();
  const corruptedFiles: CorruptedFileItem[] = [];
  let totalBytes = 0;

  for (const fp of filePaths) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fp);
    } catch {
      continue;
    }
    const name = path.basename(fp);
    const ext = path.extname(name).replace(/^\./, '').toLowerCase() || 'unknown';
    totalBytes += stat.size;

    const reason = checkFileIntegrity(fp, stat.size, ext);
    if (reason) {
      corruptedFiles.push({
        path: fp,
        name,
        ext,
        sizeBytes: stat.size,
        reason,
      });
    }

    if (stat.size > 0) {
      const arr = sizeGroups.get(stat.size) ?? [];
      arr.push({ path: fp, name, ext, sizeBytes: stat.size, mtimeMs: stat.mtimeMs });
      sizeGroups.set(stat.size, arr);
    }
  }

  // Stage 2: SHA-256 only for exact size collisions
  const hashGroups = new Map<string, { path: string; name: string; ext: string; sizeBytes: number; mtimeMs: number }[]>();
  for (const [, group] of sizeGroups) {
    if (group.length < 2) continue;
    for (const item of group) {
      try {
        const hash = sha256File(item.path);
        const list = hashGroups.get(hash) ?? [];
        list.push(item);
        hashGroups.set(hash, list);
      } catch {
        // skip unreadable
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

  duplicateGroups.sort((a, b) => b.sizeBytes * b.duplicatePaths.length - a.sizeBytes * a.duplicatePaths.length);

  return {
    sourceDir,
    totalFiles: filePaths.length,
    totalBytes,
    duplicateGroupCount: duplicateGroups.length,
    duplicateFileCount,
    duplicateBytesReclaimable,
    corruptedCount: corruptedFiles.length,
    duplicateGroups: duplicateGroups.slice(0, 200),
    corruptedFiles: corruptedFiles.slice(0, 500),
  };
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

export function runOrganize(
  options: OrganizeOptions,
  onProgress?: (p: OrganizeProgress) => void
): OrganizeResult {
  const analysis = analyzeRecoveryFolder(options.sourceDir);
  const duplicateSet = new Set<string>();
  for (const g of analysis.duplicateGroups) {
    for (const dp of g.duplicatePaths) duplicateSet.add(dp);
  }
  // If there are more than 200 duplicate groups, re-collect full duplicate set when skipDuplicates is enabled
  const filePaths = collectRecoveryFiles(options.sourceDir);
  if (options.skipDuplicates && analysis.duplicateGroupCount > analysis.duplicateGroups.length) {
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
  let errors = 0;
  const total = filePaths.length;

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

      const corruptReason = checkFileIntegrity(fp, stat.size, ext);
      let subDir: string;

      if (corruptReason && options.corruptedAction === 'skip') {
        skippedCorrupted++;
        continue;
      } else if (corruptReason && options.corruptedAction === 'quarantine') {
        subDir = path.join('_Corrupted', ext);
        quarantined++;
      } else {
        const cat = CATEGORY_FOLDER[categorizeExtension(ext)] ?? 'Other';
        const d = new Date(stat.mtimeMs);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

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

    if (onProgress && (processed % 25 === 0 || processed === total)) {
      onProgress({
        processed,
        total,
        organized,
        skippedDuplicates,
        quarantined,
        skippedSmall,
        errors,
      });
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
    errors,
  };
}
