import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { getDriveFreeSpace, isRunningAsAdmin, listWindowsDisks } from './drives';
import { analyzeRecoveryFolder, cancelOrganizerTask, runOrganize } from './organizer';
import {
  buildPhotoRecCommand,
  checkSessionResume,
  inspectPhotoRecBinary,
  PhotoRecManager,
} from './photorecRunner';
import { OrganizeOptions, ScanConfig } from './types';

const DEFAULT_BINARY_PATH =
  'E:\\Downloads\\Software & Installers\\System Utilities & Benchmarks\\testdisk-7.3-WIP.win\\testdisk-7.3-WIP\\photorec_win.exe';

let mainWindow: BrowserWindow | null = null;
let manager: PhotoRecManager | null = null;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'photorec-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#090b10',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0d1017',
      symbolColor: '#94a3b8',
      height: 40,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  manager = new PhotoRecManager({
    onTelemetry: (t) => mainWindow?.webContents.send('photorec:telemetry', t),
    onLog: (entry) => mainWindow?.webContents.send('photorec:log', entry),
    onGallery: (snap) => mainWindow?.webContents.send('photorec:gallery', snap),
  });

  // Safe local media protocol restricted to the currently watched output directory
  protocol.handle('photorec-media', async (request) => {
    try {
      const url = new URL(request.url);
      const filePath = url.searchParams.get('path');
      const watchedDir = manager?.getWatchedOutputDir();
      if (!filePath || !watchedDir) {
        return new Response('Forbidden', { status: 403 });
      }
      const resolvedFile = path.resolve(filePath);
      const resolvedRoot = path.resolve(watchedDir);
      if (!resolvedFile.toLowerCase().startsWith(resolvedRoot.toLowerCase())) {
        return new Response('Forbidden', { status: 403 });
      }
      return net.fetch(pathToFileURL(resolvedFile).toString());
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });

  ipcMain.handle('app:isAdmin', () => isRunningAsAdmin());
  ipcMain.handle('binary:default', () => DEFAULT_BINARY_PATH);
  ipcMain.handle('binary:inspect', (_e, binaryPath: string) =>
    inspectPhotoRecBinary(binaryPath)
  );
  ipcMain.handle('drives:list', () => listWindowsDisks());
  ipcMain.handle('drives:freeSpace', (_e, targetPath: string) =>
    getDriveFreeSpace(targetPath)
  );
  ipcMain.handle('scan:checkSession', (_e, outputDir: string) =>
    checkSessionResume(outputDir)
  );
  ipcMain.handle(
    'scan:resume',
    (_e, binaryPath: string, outputDir: string, elevate: boolean) => {
      if (!manager) return { ok: false, error: 'Manager not initialized' };
      return manager.resumeSession(binaryPath, outputDir, elevate);
    }
  );

  ipcMain.handle('dialog:pickImage', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select Disk Image',
      properties: ['openFile'],
      filters: [
        { name: 'Disk Images', extensions: ['dd', 'raw', 'img', 'e01', 'bin'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('dialog:pickFolder', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select Recovery Destination Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('dialog:pickBinary', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select photorec_win.exe',
      properties: ['openFile'],
      filters: [{ name: 'PhotoRec Executable', extensions: ['exe'] }],
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('scan:previewCommand', (_e, config: ScanConfig) => {
    const binInfo = inspectPhotoRecBinary(config.binaryPath);
    return buildPhotoRecCommand(config, binInfo).preview;
  });

  ipcMain.handle('scan:start', (_e, config: ScanConfig) => {
    if (!manager) return { ok: false, error: 'Manager not initialized' };
    return manager.startScan(config);
  });

  ipcMain.handle('scan:stop', () => {
    if (!manager) return { ok: false, error: 'Manager not initialized' };
    return manager.stopScan();
  });

  ipcMain.handle('scan:telemetry', () => manager?.getTelemetry());

  ipcMain.handle('gallery:watch', (_e, folderPath: string) => {
    if (!manager) return null;
    return manager.watchExistingFolder(folderPath);
  });

  ipcMain.handle('gallery:refresh', () => {
    if (!manager) return null;
    return manager.scanGalleryNow();
  });

  ipcMain.handle('file:previewText', (_e, filePath: string) => {
    try {
      const fd = fs.openSync(filePath, 'r');
      const buf = Buffer.alloc(16384);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      return buf.subarray(0, bytesRead).toString('utf8');
    } catch (err) {
      return `Unable to read file preview: ${String(err)}`;
    }
  });

  ipcMain.handle('file:reveal', (_e, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  ipcMain.handle('file:open', async (_e, filePath: string) => {
    await shell.openPath(filePath);
  });

  ipcMain.handle('organize:analyze', (_e, sourceDir: string) => {
    return analyzeRecoveryFolder(sourceDir, (p) => {
      mainWindow?.webContents.send('photorec:organizeProgress', p);
    });
  });

  ipcMain.handle('organize:run', (_e, options: OrganizeOptions) => {
    return runOrganize(options, (p) => {
      mainWindow?.webContents.send('photorec:organizeProgress', p);
    });
  });

  ipcMain.handle('organize:cancel', () => cancelOrganizerTask());

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  manager?.dispose();
  if (process.platform !== 'darwin') app.quit();
});
