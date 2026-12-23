# PhotoRec Studio

A modern dark-mode desktop workstation for [PhotoRec (`cgsecurity/testdisk`)](https://github.com/cgsecurity/testdisk), built with Electron, React, TypeScript, Vite, and Tailwind CSS.

## Features

- **Guided Drive & Partition Picker:** Auto-discovers Windows physical disks & partitions (`\\.\PhysicalDriveN`) or loads raw disk images (`.dd`, `.raw`, `.img`, `.e01`), with same-disk overwrite protection.
- **File-Type Filter Presets:** One-click presets (All Default Formats, Photos & RAW, Videos, Audio, Documents, Archives & DBs) plus per-extension customization and scan options (`freespace`/`wholespace`, `paranoid`/`paranoid_bf`, UAC elevation).
- **Live Progress Dashboard:** Auto-detects `/logjson` telemetry (on newer PhotoRec 7.3+ builds) and falls back to `/log` + live `recup_dir.*` watching, showing sector progress, ETA, recovered size, per-extension bar chart, and live engine logs.
- **Live Recovered Gallery & Preview:** Watches `recup_dir.*` in real time (or inspects any existing recovery folder) with category/extension filters, Grid/List views, and inline preview for images, video, audio, and text.
- **Post-Recovery Organizer:** Sorts recovered files by type or date, deduplicates exact duplicates via 2-stage SHA-256 hashing, and inspects or quarantines zero-byte and corrupted files (JPEG, PNG, PDF, ZIP/Office, GIF, WebP, MP4/MOV).

## Getting Started

```bash
npm install
npm run dev       # Development mode (Vite + Electron)
npm run start     # Production build + launch
npm run dist:win  # Build Windows NSIS installer & portable .exe in release/
```

## License

MIT
