import 'server-only';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import bcrypt from 'bcryptjs';

type WorkerTaskOp = 'compare' | 'hash';

interface WorkerTask {
    id: number;
    op: WorkerTaskOp;
    password: string;
    hash?: string;
    saltRounds?: number;
    resolve: (value: any) => void;
    reject: (reason?: unknown) => void;
}

interface ManagedWorker {
    worker: Worker;
    busy: boolean;
    currentTask: WorkerTask | null;
}

interface BcryptWorkerPool {
    maxWorkers: number;
    workers: Set<ManagedWorker>;
    idleWorkers: ManagedWorker[];
    queue: WorkerTask[];
    nextTaskId: number;
    workersDisabled: boolean;
    consecutiveFailures: number;
}

declare global {
    // eslint-disable-next-line no-var
    var __etmBcryptWorkerPool: BcryptWorkerPool | undefined;
}

const INLINE_WORKER_SCRIPT = `
'use strict';
const { parentPort } = require('node:worker_threads');
const path = require('node:path');
const { createRequire } = require('node:module');

function loadBcrypt() {
  try {
    return require('bcryptjs');
  } catch (e1) {
    try {
      const cwdRequire = createRequire(path.join(process.cwd(), 'package.json'));
      return cwdRequire('bcryptjs');
    } catch (_e2) {
      throw e1;
    }
  }
}

const bcrypt = loadBcrypt();

if (parentPort) {
  parentPort.on('message', (msg) => {
    const { id, op, password, hash, saltRounds } = msg || {};
    try {
      if (op === 'compare') {
        const matched = bcrypt.compareSync(String(password ?? ''), String(hash ?? ''));
        parentPort.postMessage({ id, ok: true, result: Boolean(matched) });
      } else if (op === 'hash') {
        const rounds = Number.isInteger(saltRounds) && saltRounds >= 4 && saltRounds <= 15 ? saltRounds : 10;
        const hashed = bcrypt.hashSync(String(password ?? ''), rounds);
        parentPort.postMessage({ id, ok: true, result: String(hashed) });
      } else {
        parentPort.postMessage({ id, ok: false, error: 'Unsupported bcrypt worker op: ' + String(op) });
      }
    } catch (err) {
      parentPort.postMessage({
        id,
        ok: false,
        error: err && err.message ? err.message : String(err),
      });
    }
  });
}
`;

function computePoolSize(): number {
    const cpuCount = os.cpus()?.length || 2;
    return Math.min(4, Math.max(2, cpuCount - 1));
}

function getPool(): BcryptWorkerPool {
    if (!globalThis.__etmBcryptWorkerPool) {
        globalThis.__etmBcryptWorkerPool = {
            maxWorkers: computePoolSize(),
            workers: new Set(),
            idleWorkers: [],
            queue: [],
            nextTaskId: 1,
            workersDisabled: false,
            consecutiveFailures: 0,
        };
    }
    return globalThis.__etmBcryptWorkerPool;
}

async function runFallbackOnMainThread(task: WorkerTask): Promise<any> {
    if (task.op === 'compare') {
        return bcrypt.compare(task.password, task.hash || '');
    }
    return bcrypt.hash(task.password, task.saltRounds || 10);
}

function removeWorkerFromPool(pool: BcryptWorkerPool, managed: ManagedWorker): void {
    pool.workers.delete(managed);
    const idleIdx = pool.idleWorkers.indexOf(managed);
    if (idleIdx !== -1) {
        pool.idleWorkers.splice(idleIdx, 1);
    }
}

function spawnWorker(pool: BcryptWorkerPool): ManagedWorker | null {
    if (pool.workersDisabled) return null;
    try {
        const worker = new Worker(INLINE_WORKER_SCRIPT, { eval: true });
        worker.unref();

        const managed: ManagedWorker = {
            worker,
            busy: false,
            currentTask: null,
        };

        worker.on('message', (msg: { id: number; ok: boolean; result?: any; error?: string }) => {
            const task = managed.currentTask;
            managed.currentTask = null;
            managed.busy = false;
            pool.consecutiveFailures = 0;

            if (task) {
                if (msg?.ok) {
                    task.resolve(msg.result);
                } else {
                    task.reject(new Error(msg?.error || 'Bcrypt worker task failed'));
                }
            }

            if (pool.queue.length > 0) {
                const nextTask = pool.queue.shift()!;
                dispatchToWorker(managed, nextTask);
            } else {
                worker.unref();
                if (!pool.idleWorkers.includes(managed)) {
                    pool.idleWorkers.push(managed);
                }
            }
        });

        const handleWorkerCrash = (err?: unknown) => {
            const failedTask = managed.currentTask;
            managed.currentTask = null;
            managed.busy = false;
            removeWorkerFromPool(pool, managed);

            pool.consecutiveFailures += 1;
            if (pool.consecutiveFailures >= 3) {
                pool.workersDisabled = true;
            }

            if (failedTask) {
                // Automatically and safely fall back to main thread bcryptjs
                runFallbackOnMainThread(failedTask)
                    .then(failedTask.resolve)
                    .catch(failedTask.reject);
            }

            if (err) {
                // Drain queued tasks via remaining workers or fallback
                drainQueue(pool);
            }
        };

        worker.on('error', (err) => {
            handleWorkerCrash(err);
        });

        worker.on('exit', (code) => {
            if (code !== 0 || managed.currentTask) {
                handleWorkerCrash(new Error(`Bcrypt worker exited with code ${code}`));
            } else {
                removeWorkerFromPool(pool, managed);
            }
        });

        pool.workers.add(managed);
        return managed;
    } catch {
        pool.workersDisabled = true;
        return null;
    }
}

function dispatchToWorker(managed: ManagedWorker, task: WorkerTask): void {
    managed.busy = true;
    managed.currentTask = task;
    managed.worker.ref();
    managed.worker.postMessage({
        id: task.id,
        op: task.op,
        password: task.password,
        hash: task.hash,
        saltRounds: task.saltRounds,
    });
}

function drainQueue(pool: BcryptWorkerPool): void {
    while (pool.queue.length > 0) {
        if (pool.workersDisabled) {
            const task = pool.queue.shift()!;
            runFallbackOnMainThread(task).then(task.resolve).catch(task.reject);
            continue;
        }

        let worker = pool.idleWorkers.pop() || null;
        if (!worker && pool.workers.size < pool.maxWorkers) {
            worker = spawnWorker(pool);
        }

        if (!worker) {
            if (pool.workersDisabled) {
                continue;
            }
            break;
        }

        const task = pool.queue.shift()!;
        dispatchToWorker(worker, task);
    }
}

function enqueueTask<T>(
    op: WorkerTaskOp,
    payload: { password: string; hash?: string; saltRounds?: number }
): Promise<T> {
    const pool = getPool();
    if (pool.workersDisabled) {
        return op === 'compare'
            ? (bcrypt.compare(payload.password, payload.hash || '') as Promise<T>)
            : (bcrypt.hash(payload.password, payload.saltRounds || 10) as Promise<T>);
    }

    return new Promise<T>((resolve, reject) => {
        const task: WorkerTask = {
            id: pool.nextTaskId++,
            op,
            password: payload.password,
            hash: payload.hash,
            saltRounds: payload.saltRounds,
            resolve,
            reject,
        };
        pool.queue.push(task);
        drainQueue(pool);
    });
}

/**
 * Offload bcryptjs password verification to a dedicated Node worker thread pool
 * so concurrent logins never block the Next.js main event loop.
 */
export async function verifyPasswordAsync(password: string, hash: string): Promise<boolean> {
    if (!password || !hash) return false;
    return enqueueTask<boolean>('compare', { password, hash });
}

/**
 * Offload bcryptjs password hashing to a dedicated Node worker thread pool.
 */
export async function hashPasswordAsync(password: string, saltRounds = 10): Promise<string> {
    return enqueueTask<string>('hash', { password, saltRounds });
}

// Convenience aliases for benchmark and caller compatibility
export const verifyPassword = verifyPasswordAsync;
export const comparePassword = verifyPasswordAsync;
export const hashPassword = hashPasswordAsync;
