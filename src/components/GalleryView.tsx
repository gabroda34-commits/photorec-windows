import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ExternalLink,
  File,
  FileText,
  Film,
  FolderOpen,
  Grid,
  Image as ImageIcon,
  List,
  Music,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { formatBytes } from '../presets';
import { GallerySnapshot, RecoveredFileItem } from '../types';

interface GalleryViewProps {
  gallery: GallerySnapshot;
  onInspectFolder: () => void;
  onRefresh: () => void;
}

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'document', label: 'Documents' },
  { id: 'archive', label: 'Archives' },
  { id: 'other', label: 'Other' },
];

const TEXT_PREVIEW_EXTS = new Set([
  'txt', 'md', 'json', 'xml', 'html', 'htm', 'csv', 'log', 'ini', 'sql', 'js', 'ts', 'py', 'c', 'h', 'css',
]);

function CategoryIcon({ category, className }: { category: RecoveredFileItem['category']; className?: string }) {
  switch (category) {
    case 'image':
      return <ImageIcon className={className} />;
    case 'video':
      return <Film className={className} />;
    case 'audio':
      return <Music className={className} />;
    case 'document':
      return <FileText className={className} />;
    case 'archive':
      return <Archive className={className} />;
    default:
      return <File className={className} />;
  }
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  gallery,
  onInspectFolder,
  onRefresh,
}) => {
  const [category, setCategory] = useState<string>('all');
  const [extFilter, setExtFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'largest' | 'name'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selected, setSelected] = useState<RecoveredFileItem | null>(null);
  const [textSnippet, setTextSnippet] = useState<string | null>(null);

  useEffect(() => {
    if (!selected) {
      setTextSnippet(null);
      return;
    }
    if (TEXT_PREVIEW_EXTS.has(selected.ext)) {
      window.photorecAPI.readTextPreview(selected.path).then(setTextSnippet);
    } else {
      setTextSnippet(null);
    }
  }, [selected]);

  const extensions = useMemo(
    () =>
      Object.entries(gallery.extensionCounts).sort((a, b) => b[1] - a[1]),
    [gallery.extensionCounts]
  );

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = gallery.files.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (extFilter !== 'all' && f.ext !== extFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.ext.includes(q)) return false;
      return true;
    });
    if (sortBy === 'largest') list.sort((a, b) => b.sizeBytes - a.sizeBytes);
    else if (sortBy === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return list;
  }, [gallery.files, category, extFilter, query, sortBy]);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div className="shrink-0 border-b border-white/10 bg-[#0d1017] px-5 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-white">Live Recovered Gallery</h2>
              <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] text-cyan-300">
                {gallery.totalFiles.toLocaleString()} files · {formatBytes(gallery.totalBytes)}
              </span>
              {gallery.dirCount > 0 && (
                <span className="text-[11px] text-slate-400">
                  across {gallery.dirCount} folder{gallery.dirCount === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <div className="truncate font-mono text-[11px] text-slate-500 mt-0.5">
              {gallery.outputDir || 'No output folder watched yet'}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onInspectFolder}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5 text-cyan-400" />
              Inspect Folder...
            </button>
            <button
              onClick={onRefresh}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10 transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORIES.map((c) => {
              const count =
                c.id === 'all' ? gallery.totalFiles : gallery.categoryCounts[c.id] ?? 0;
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {c.label}{' '}
                  <span className={active ? 'opacity-80' : 'text-slate-500'}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search filename..."
                className="w-40 rounded-lg border border-white/10 bg-[#090b10] pl-8 pr-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
              />
            </div>

            <select
              value={extFilter}
              onChange={(e) => setExtFilter(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#090b10] px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
            >
              <option value="all">All Extensions</option>
              {extensions.map(([ext, count]) => (
                <option key={ext} value={ext}>
                  .{ext} ({count})
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'largest' | 'name')}
              className="rounded-lg border border-white/10 bg-[#090b10] px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
            >
              <option value="newest">Newest</option>
              <option value="largest">Largest</option>
              <option value="name">Name</option>
            </select>

            <div className="flex rounded-lg border border-white/10 bg-[#090b10] p-0.5">
              <button
                onClick={() => setViewMode('grid')}
                className={`rounded p-1 cursor-pointer ${
                  viewMode === 'grid' ? 'bg-white/12 text-white' : 'text-slate-400'
                }`}
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`rounded p-1 cursor-pointer ${
                  viewMode === 'list' ? 'bg-white/12 text-white' : 'text-slate-400'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Body: Grid/List + Optional Inspector Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5">
          {filteredFiles.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3 text-slate-400">
              <FolderOpen className="h-10 w-10 text-slate-600" />
              <div className="text-sm font-medium text-slate-300">
                {gallery.outputDir
                  ? 'No recovered files match the current filter'
                  : 'No recovery folder selected'}
              </div>
              <p className="max-w-sm text-xs text-slate-500">
                Start a PhotoRec scan from Setup, or click &ldquo;Inspect Folder...&rdquo; to browse
                any existing <code className="text-cyan-400">recup_dir.*</code> recovery output in
                real time.
              </p>
              {!gallery.outputDir && (
                <button
                  onClick={onInspectFolder}
                  className="rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:brightness-110 transition cursor-pointer"
                >
                  Open Existing Recovery Folder
                </button>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
              {filteredFiles.map((file) => {
                const isSelected = selected?.id === file.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelected(file)}
                    className={`group rounded-xl border overflow-hidden text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/50'
                        : 'border-white/8 bg-[#11151f] hover:border-white/25'
                    }`}
                  >
                    <div className="relative aspect-square w-full bg-[#090b10] flex items-center justify-center overflow-hidden">
                      {file.category === 'image' ? (
                        <img
                          src={file.mediaUrl}
                          alt={file.name}
                          loading="lazy"
                          className="h-full w-full object-cover group-hover:scale-105 transition duration-200"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-slate-500">
                          <CategoryIcon category={file.category} className="h-8 w-8" />
                          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                            .{file.ext}
                          </span>
                        </div>
                      )}
                      <span className="absolute top-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-200 backdrop-blur-sm">
                        .{file.ext}
                      </span>
                    </div>
                    <div className="p-2">
                      <div className="truncate font-mono text-[11px] text-slate-200">
                        {file.name}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 mt-0.5">
                        <span>{formatBytes(file.sizeBytes)}</span>
                        <span className="truncate ml-1">{file.dirName}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#11151f] overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-white/[0.03] text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5 font-medium">File</th>
                    <th className="px-3.5 py-2.5 font-medium">Type</th>
                    <th className="px-3.5 py-2.5 font-medium">Folder</th>
                    <th className="px-3.5 py-2.5 font-medium text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredFiles.map((file) => (
                    <tr
                      key={file.id}
                      onClick={() => setSelected(file)}
                      className={`cursor-pointer transition ${
                        selected?.id === file.id
                          ? 'bg-cyan-500/15'
                          : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <td className="px-3.5 py-2 font-mono text-slate-200 flex items-center gap-2">
                        <CategoryIcon category={file.category} className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{file.name}</span>
                      </td>
                      <td className="px-3.5 py-2 font-mono uppercase text-cyan-300">.{file.ext}</td>
                      <td className="px-3.5 py-2 font-mono text-slate-400">{file.dirName}</td>
                      <td className="px-3.5 py-2 font-mono text-slate-300 text-right">
                        {formatBytes(file.sizeBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Inspector Drawer */}
        {selected && (
          <aside className="w-88 shrink-0 border-l border-white/10 bg-[#0d1017] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <span className="text-xs font-semibold text-white truncate">{selected.name}</span>
              <button
                onClick={() => setSelected(null)}
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Preview */}
              <div className="rounded-xl border border-white/10 bg-[#090b10] overflow-hidden flex items-center justify-center min-h-[200px]">
                {selected.category === 'image' ? (
                  <img
                    src={selected.mediaUrl}
                    alt={selected.name}
                    className="max-h-72 w-full object-contain"
                  />
                ) : selected.category === 'video' ? (
                  <video
                    src={selected.mediaUrl}
                    controls
                    className="max-h-72 w-full"
                  />
                ) : selected.category === 'audio' ? (
                  <div className="p-4 w-full">
                    <audio src={selected.mediaUrl} controls className="w-full" />
                  </div>
                ) : textSnippet !== null ? (
                  <pre className="p-3 text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all max-h-72 overflow-y-auto w-full">
                    {textSnippet}
                  </pre>
                ) : (
                  <div className="p-6 text-center text-slate-500 space-y-2">
                    <CategoryIcon category={selected.category} className="h-10 w-10 mx-auto" />
                    <div className="text-xs">No inline preview for .{selected.ext}</div>
                  </div>
                )}
              </div>

              {/* Metadata */}
              <div className="rounded-xl border border-white/8 bg-[#11151f] p-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Size</span>
                  <span className="font-mono text-slate-200">{formatBytes(selected.sizeBytes)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Extension</span>
                  <span className="font-mono uppercase text-cyan-300">.{selected.ext}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Folder</span>
                  <span className="font-mono text-slate-200">{selected.dirName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Recovered</span>
                  <span className="font-mono text-slate-300">
                    {new Date(selected.mtimeMs).toLocaleTimeString()}
                  </span>
                </div>
                <div className="pt-1 border-t border-white/8">
                  <div className="text-slate-400 mb-0.5">Full Path</div>
                  <div className="font-mono text-[11px] text-slate-300 break-all">
                    {selected.path}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => window.photorecAPI.revealInExplorer(selected.path)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Explorer
                </button>
                <button
                  onClick={() => window.photorecAPI.openExternalFile(selected.path)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/30 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/30 transition cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open File
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
