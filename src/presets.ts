export interface FormatPreset {
  id: string;
  label: string;
  description: string;
  useAllDefault?: boolean;
  /** Exact PhotoRec file_hint_t.extension family tokens verified from cgsecurity/testdisk src/file_*.c */
  extensions: string[];
}

export interface PhotoRecTokenInfo {
  token: string;
  covers: string;
}

export const PHOTOREC_FAMILY_TOKENS: PhotoRecTokenInfo[] = [
  { token: 'jpg', covers: 'JPEG photos' },
  { token: 'png', covers: 'PNG / MNG / JNG images' },
  { token: 'gif', covers: 'GIF images' },
  { token: 'bmp', covers: 'BMP bitmaps' },
  { token: 'tif', covers: 'TIFF + RAW (CR2, NEF, DNG, SR2, PEF, DCR)' },
  { token: 'psd', covers: 'Adobe Photoshop PSD' },
  { token: 'psb', covers: 'Adobe Photoshop Large PSB' },
  { token: 'crw', covers: 'Canon RAW (CRW)' },
  { token: 'orf', covers: 'Olympus RAW (ORF)' },
  { token: 'raf', covers: 'Fujifilm RAW (RAF)' },
  { token: 'rw2', covers: 'Panasonic / Leica RAW' },
  { token: 'mrw', covers: 'Minolta RAW' },
  { token: 'x3f', covers: 'Sigma Foveon RAW' },
  { token: 'mov', covers: 'MOV / MP4 / M4A / 3GP / 3G2 / HEIC / JP2' },
  { token: 'riff', covers: 'RIFF containers (WAV, AVI, WebP, CDR)' },
  { token: 'mkv', covers: 'Matroska (MKV / WebM)' },
  { token: 'mpg', covers: 'MPEG video' },
  { token: 'flv', covers: 'Flash video (FLV)' },
  { token: 'asf', covers: 'ASF / WMV / WMA media' },
  { token: 'm2ts', covers: 'Blu-ray MPEG-2 TS' },
  { token: 'ts', covers: 'MPEG Transport Stream' },
  { token: 'mp3', covers: 'MP3 audio' },
  { token: 'flac', covers: 'FLAC lossless audio' },
  { token: 'ogg', covers: 'OGG Vorbis / Opus audio' },
  { token: 'wv', covers: 'WavPack lossless audio' },
  { token: 'pdf', covers: 'PDF & Adobe Illustrator' },
  { token: 'doc', covers: 'Legacy MS Office (DOC, XLS, PPT, VSD)' },
  { token: 'zip', covers: 'ZIP + Modern Office (DOCX, XLSX, PPTX, ODT)' },
  { token: 'tx?', covers: 'Rich/Structured text (RTF, XML, XHTML, REG)' },
  { token: 'txt', covers: 'Plain text, HTML, scripts & code' },
  { token: 'ps', covers: 'PostScript / EPS' },
  { token: 'rar', covers: 'RAR archives' },
  { token: '7z', covers: '7-Zip archives' },
  { token: 'gz', covers: 'GZip archives' },
  { token: 'bz2', covers: 'BZip2 archives' },
  { token: 'tar', covers: 'TAR archives' },
  { token: 'sqlite', covers: 'SQLite databases' },
  { token: 'mdb', covers: 'MS Access MDB databases' },
  { token: 'accdb', covers: 'MS Access ACCDB databases' },
];

export const FORMAT_PRESETS: FormatPreset[] = [
  {
    id: 'all',
    label: 'All Default Formats',
    description: 'PhotoRec default signature set (~351 carvers)',
    useAllDefault: true,
    extensions: [],
  },
  {
    id: 'photos',
    label: 'Photos & RAW',
    description: 'JPG, PNG, HEIC (mov), WebP (riff), TIFF/CR2/NEF/DNG (tif), PSD, RAW',
    extensions: ['jpg', 'png', 'gif', 'bmp', 'tif', 'psd', 'psb', 'mov', 'riff', 'crw', 'orf', 'raf', 'rw2', 'mrw', 'x3f'],
  },
  {
    id: 'videos',
    label: 'Videos',
    description: 'MP4/MOV/3GP (mov), AVI (riff), MKV, MPEG, WMV (asf), FLV, M2TS',
    extensions: ['mov', 'riff', 'mkv', 'mpg', 'flv', 'asf', 'm2ts', 'ts'],
  },
  {
    id: 'audio',
    label: 'Audio',
    description: 'MP3, WAV (riff), FLAC, OGG, M4A (mov), WMA (asf), WavPack',
    extensions: ['mp3', 'riff', 'flac', 'ogg', 'mov', 'asf', 'wv'],
  },
  {
    id: 'documents',
    label: 'Documents',
    description: 'PDF, DOCX/XLSX/PPTX (zip), DOC/XLS/PPT (doc), RTF/XML (tx?), TXT/HTML',
    extensions: ['pdf', 'zip', 'doc', 'tx?', 'txt', 'ps'],
  },
  {
    id: 'archives',
    label: 'Archives & DBs',
    description: 'ZIP, RAR, 7Z, TAR, GZ, BZ2, SQLite, Access (MDB/ACCDB)',
    extensions: ['zip', 'rar', '7z', 'gz', 'bz2', 'tar', 'sqlite', 'mdb', 'accdb'],
  },
];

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
