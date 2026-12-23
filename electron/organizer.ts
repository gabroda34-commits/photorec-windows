import path from 'path';
import { Worker } from 'worker_threads';
import {
  OrganizeAnalysis,
  OrganizeOptions,
  OrganizeProgress,
  OrganizeResult,
} from './types';

let activeWorker: Worker | null = null;

export function cancelOrganizerTask(): boolean {
  if (!activeWorker) return false;
  try {
    activeWorker.terminate();
  } catch {
    // ignore
  }
  activeWorker = null;
  return true;
}

function runInWorker<T>(
  workerData: Record<string, unknown>,
  onProgress?: (p: OrganizeProgress) => void
): Promise<T> {
  cancelOrganizerTask();
  return new Promise((resolve, reject) => {
    const workerPath = path.join(__dirname, 'organizerWorker.js');
    const worker = new Worker(workerPath, { workerData });
    activeWorker = worker;

    let settled = false;
    worker.on('message', (msg: { type: string; data?: unknown; error?: string }) => {
      if (msg.type === 'progress' && onProgress && msg.data) {
        onProgress(msg.data as OrganizeProgress);
      } else if (msg.type === 'done') {
        settled = true;
        activeWorker = null;
        resolve(msg.data as T);
      } else if (msg.type === 'error') {
        settled = true;
        activeWorker = null;
        reject(new Error(msg.error ?? 'Worker error'));
      }
    });

    worker.on('error', (err) => {
      if (!settled) {
        settled = true;
        activeWorker = null;
        reject(err);
      }
    });

    worker.on('exit', (code) => {
      if (!settled) {
        settled = true;
        activeWorker = null;
        reject(new Error(code === 0 ? 'Task cancelled' : `Worker exited with code ${code}`));
      }
    });
  });
}

export function analyzeRecoveryFolder(
  sourceDir: string,
  onProgress?: (p: OrganizeProgress) => void
): Promise<OrganizeAnalysis> {
  return runInWorker<OrganizeAnalysis>({ task: 'analyze', sourceDir }, onProgress);
}

export function runOrganize(
  options: OrganizeOptions,
  onProgress?: (p: OrganizeProgress) => void
): Promise<OrganizeResult> {
  return runInWorker<OrganizeResult>({ task: 'organize', options }, onProgress);
}
