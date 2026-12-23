# PhotoRec Studio

A modern dark-mode Windows desktop workstation for **[PhotoRec (`cgsecurity/testdisk`)](https://github.com/cgsecurity/testdisk)**, built with Electron, React, TypeScript, Vite, and Tailwind CSS.

PhotoRec Studio wraps PhotoRec's battle-tested C file-carving engine (350+ format carvers) in a clean graphical workflow with SMART drive health checks, exact PhotoRec family presets, live recovery telemetry, real-time gallery previews, and a multi-threaded post-recovery organizer.

---

## Screenshots

### 1. Setup & Drives
Auto-discovers physical Windows drives and partitions with SMART health badges, destination free-space checks, `photorec.ses` checkpoint resume, verified PhotoRec family presets, and a live CLI preview.

![Setup & Drives](docs/screenshots/01-setup-drives.png)

### 2. Live Progress Dashboard
Streams real-time recovery telemetry from `/logjson` (on newer PhotoRec 7.3+ builds) or `/log` + live `recup_dir.*` watching, displaying sector progress, ETA, throughput, per-extension breakdown bars, and a live engine log.

![Live Progress Dashboard](docs/screenshots/02-live-dashboard.png)

### 3. Live Recovered Gallery & Inspector
Watches `recup_dir.*` folders as files are carved—or inspects any existing PhotoRec output folder—with category/extension filters, Grid/List views, and inline previews for images, video, audio, and text files.

![Live Recovered Gallery](docs/screenshots/03-recovered-gallery.png)

### 4. Post-Recovery Organizer
Runs off the main UI thread in a Node Worker to deduplicate exact files via SHA-256, filter out tiny embedded EXIF thumbnails, sort by actual EXIF/MP4 capture dates, and inspect or quarantine corrupted files.

![Post-Recovery Organizer](docs/screenshots/04-post-recovery-organizer.png)

---

## Key Features

### Guided Drive, Partition & Image Setup
- **Windows Disk & Partition Discovery:** Enumerates physical drives (`\\.\PhysicalDriveN`), partitions, drive letters, filesystems, and sizes—plus supports raw disk images (`.dd`, `.raw`, `.img`, `.e01`).
- **SMART Drive Health & Safety Guards:** Queries Windows `Get-StorageReliabilityCounter` to display health status, media type (`SSD`/`HDD`), temperature, wear %, and uncorrected read-error warnings. Blocks accidental overwrites with a **same-disk destination warning** and flags low destination free space (< 10 GB).
- **Exact Partition & Whole-Disk Targeting:** Explicitly passes `partition_none` for Whole Disk / RAW scans (preventing `phcli.c` from silently defaulting to partition 1) and includes a partition-table override (`Auto`, `partition_none`, `partition_gpt`, `partition_i386`).
- **Session Resume (`photorec.ses`) & Graceful Stop:** Automatically detects saved `photorec.ses` checkpoints in the output folder with a one-click **Resume Session** flow, and attempts graceful shutdown before force-stopping so checkpoints can flush.
- **Verified PhotoRec Family Presets:** Uses 39 exact `file_list.c` family tokens (e.g. `mov` for MP4/MOV/HEIC/3GP, `zip` for ZIP/DOCX/XLSX/PPTX/ODT, `riff` for WAV/AVI/WebP, `tif` for TIFF/CR2/NEF/DNG) with preset cards and per-token tooltips.
- **UAC Elevation Handling:** Automatically detects Administrator status and supports spawning `photorec_win.exe` elevated via UAC when scanning physical disks.

### Live Progress Dashboard
- **Dual-Mode Telemetry:** Auto-detects whether your `photorec_win.exe` binary supports `/logjson` (JSON Lines streaming) and seamlessly falls back to `/log` parsing + live `recup_dir.*` folder watching on older PhotoRec 7.x builds.
- **Real-Time Metrics:** Tracks sector progress %, elapsed time, ETA, recovered file count, total bytes recovered, average speed, a live per-extension bar chart, and a streaming engine log console.

### Live Recovered Gallery & Preview
- **Real-Time Folder Watching:** Displays recovered files as they land in `recup_dir.1`, `recup_dir.2`, … or lets you click **Inspect Existing `recup_dir`** to browse any previous recovery folder immediately.
- **Filtering & Sorting:** Filter by category (Images, Videos, Audio, Documents, Archives, Other), extension, filename search, and sort by newest, largest, or name in Grid or List mode.
- **Scoped Inline Inspector:** Previews images, HTML5 `<video>` / `<audio>`, and text/code snippets safely via a directory-scoped `photorec-media://` protocol, with one-click **Explorer** and **Open File** actions.

### Post-Recovery Organizer (Background Worker)
- **Non-Blocking Worker Thread:** Runs hashing, metadata extraction, and file copying/moving in a dedicated Node `worker_threads` Worker with live progress and a **Cancel Worker** button so large recoveries never freeze the UI.
- **2-Stage SHA-256 Deduplication:** Groups files by exact byte size first and hashes only size collisions to identify exact duplicates and calculate reclaimable disk space.
- **EXIF & MP4 Capture-Date Sorting:** Extracts embedded `DateTimeOriginal` (JPEG/TIFF/RAW) and MP4/MOV `mvhd` creation timestamps so date-based folder layouts (`Category/YYYY-MM` or `YYYY-MM`) reflect when photos and videos were actually taken.
- **Tiny Thumbnail Filtering:** Parses JPEG, PNG, GIF, BMP, and WebP headers to filter out tiny embedded EXIF thumbnails (e.g. `160×120`, configurable minimum pixel dimension).
- **Corruption & Integrity Checks:** Flags zero-byte files and truncated/invalid headers & trailers (JPEG `SOI`/`EOI`, PNG `IEND`, PDF `%PDF`/`%%EOF`, ZIP/Office `PK`, GIF, WebP, MP4/MOV) with options to **Quarantine** into `_Corrupted/`, skip, or include.

---

## Requirements

- **Windows 10 / 11 (x64)**
- **Node.js 20+** (for building from source)
- **PhotoRec (`photorec_win.exe`)** from [TestDisk & PhotoRec](https://www.cgsecurity.org/wiki/TestDisk_Download) — configure its path directly in the app's **Setup & Drives** header.

## Getting Started

```bash
git clone https://github.com/gabroda34-commits/photorec-windows.git
cd photorec-windows
npm install
```

### Run in Development Mode
```bash
npm run dev
```

### Build & Launch Production App
```bash
npm start
```

### Package Windows Installer & Portable `.exe`
```bash
npm run dist:win
```
Outputs to `release/`:
- `PhotoRec Studio Setup 1.0.0.exe` — NSIS Windows Installer (Start Menu & Desktop shortcuts)
- `PhotoRec Studio 1.0.0.exe` — Standalone Portable executable

---

## Tech Stack

- **Desktop Shell:** Electron 35 + Node `worker_threads` + scoped custom media protocol
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Lucide Icons
- **Recovery Engine:** [CGSecurity PhotoRec (`cgsecurity/testdisk`)](https://github.com/cgsecurity/testdisk)

## License

MIT
