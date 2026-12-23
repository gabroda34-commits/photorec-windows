export interface FormatPreset {
  id: string;
  label: string;
  description: string;
  useAllDefault?: boolean;
  extensions: string[];
}

export const FORMAT_PRESETS: FormatPreset[] = [
  {
    id: 'all',
    label: 'All Default Formats',
    description: 'PhotoRec default signature set (~350 formats)',
    useAllDefault: true,
    extensions: [],
  },
  {
    id: 'photos',
    label: 'Photos & RAW',
    description: 'JPG, PNG, HEIC, WebP, TIFF, PSD, Camera RAW',
    extensions: ['jpg', 'png', 'gif', 'bmp', 'tif', 'webp', 'heic', 'psd', 'cr2', 'nef', 'arw', 'dng'],
  },
  {
    id: 'videos',
    label: 'Videos',
    description: 'MP4, MOV, AVI, MKV, MPEG, WMV, 3GP',
    extensions: ['mov', 'mp4', 'avi', 'mkv', 'mpg', 'flv', 'wmv', '3gp', 'm2ts'],
  },
  {
    id: 'audio',
    label: 'Audio',
    description: 'MP3, WAV, FLAC, OGG, M4A, AAC',
    extensions: ['mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'wma'],
  },
  {
    id: 'documents',
    label: 'Documents',
    description: 'PDF, Office (DOC/XLS/PPT), TXT, RTF, HTML',
    extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'html', 'xml'],
  },
  {
    id: 'archives',
    label: 'Archives & DBs',
    description: 'ZIP, RAR, 7Z, TAR, GZ, SQLite',
    extensions: ['zip', 'rar', '7z', 'gz', 'tar', 'sqlite', 'mdb'],
  },
];

export const ALL_COMMON_EXTENSIONS: string[] = Array.from(
  new Set(FORMAT_PRESETS.flatMap((p) => p.extensions))
).sort();

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[i]}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds < 0) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
