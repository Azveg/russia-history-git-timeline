import { createEngineWorkerExecutor } from './engineWorkerExecutor.ts';
import type {
  ComputeRepositoryArtifactsPayload,
  ComputeRepositoryArtifactsResult,
  ComputeSecondaryIndexesPayload,
  ComputeSecondaryIndexesResult,
  EngineWorkerRequest,
  EngineWorkerResponse,
} from './engineWorkerProtocol.ts';

export interface WorkerLike {
  postMessage(message: unknown): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  terminate?(): void;
}

export interface EngineWorkerClientOptions {
  /** Позволяет подменить фабрику Worker в тестах или отключить воркер */
  createWorker?: () => WorkerLike | null;
  forceFallback?: boolean;
}

export interface EngineWorkerClient {
  readonly mode: 'worker' | 'fallback';
  computeRepositoryArtifacts(
    payload: ComputeRepositoryArtifactsPayload,
  ): Promise<ComputeRepositoryArtifactsResult>;
  computeSecondaryIndexes(
    payload: ComputeSecondaryIndexesPayload,
  ): Promise<ComputeSecondaryIndexesResult>;
  terminate(): void;
}

function defaultCreateBrowserWorker(): WorkerLike | null {
  try {
    const isTestEnv =
      typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { MODE?: string } }).env?.MODE === 'test';
    if (isTestEnv || typeof window === 'undefined' || typeof Worker === 'undefined') {
      return null;
    }
    return new Worker(new URL('./timelineEngine.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    return null;
  }
}

/**
 * Создаёт RPC-клиент для движка таймлайна с автоматическим безопасным фолбэком
 * в основной поток в dev/test или при недоступности Web Workers.
 */
export function createEngineWorkerClient(
  options?: EngineWorkerClientOptions,
): EngineWorkerClient {
  const worker: WorkerLike | null = options?.forceFallback
    ? null
    : (options?.createWorker ? options.createWorker() : defaultCreateBrowserWorker());

  const fallbackExecutor = createEngineWorkerExecutor();
  let nextRequestId = 1;
  let currentWorker: WorkerLike | null = worker;
  let isTerminated = false;

  const pending = new Map<
    number,
    {
      request: EngineWorkerRequest;
      resolve: (value: never) => void;
      reject: (reason?: unknown) => void;
    }
  >();

  const runViaFallback = <TResponse extends EngineWorkerResponse>(
    request: EngineWorkerRequest,
  ): Promise<TResponse> => {
    return Promise.resolve().then(() => {
      const response = fallbackExecutor.handleRequest(request);
      if (!response.ok) {
        throw new Error(response.error);
      }
      return response as TResponse;
    });
  };

  const handleWorkerMessage = (rawEvent: Event) => {
    const msg = (rawEvent as MessageEvent<EngineWorkerResponse>).data;
    if (!msg || typeof msg.id !== 'number') return;
    const entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    if (msg.ok) {
      entry.resolve(msg as never);
    } else {
      entry.reject(new Error(msg.error));
    }
  };

  const handleWorkerError = () => {
    // При аварийном сбое воркера переводим незавершённые запросы на локальный fallback
    if (currentWorker) {
      currentWorker.removeEventListener('message', handleWorkerMessage);
      currentWorker.removeEventListener('error', handleWorkerError);
      try {
        currentWorker.terminate?.();
      } catch {
        // Игнорируем ошибку закрытия сломанного воркера
      }
      currentWorker = null;
    }
    const entries = Array.from(pending.values());
    pending.clear();
    entries.forEach((entry) => {
      void runViaFallback(entry.request)
        .then((res) => entry.resolve(res as never))
        .catch((err) => entry.reject(err));
    });
  };

  if (currentWorker) {
    currentWorker.addEventListener('message', handleWorkerMessage);
    currentWorker.addEventListener('error', handleWorkerError);
  }

  const sendRpc = <TResponse extends EngineWorkerResponse>(
    request: EngineWorkerRequest,
  ): Promise<TResponse> => {
    if (isTerminated || !currentWorker) {
      return runViaFallback<TResponse>(request);
    }

    return new Promise<TResponse>((resolve, reject) => {
      pending.set(request.id, {
        request,
        resolve: resolve as (value: never) => void,
        reject,
      });
      try {
        currentWorker!.postMessage(request);
      } catch {
        pending.delete(request.id);
        void runViaFallback<TResponse>(request).then(resolve, reject);
      }
    });
  };

  return {
    get mode() {
      return currentWorker && !isTerminated ? 'worker' : 'fallback';
    },
    async computeRepositoryArtifacts(
      payload: ComputeRepositoryArtifactsPayload,
    ): Promise<ComputeRepositoryArtifactsResult> {
      const id = nextRequestId++;
      const res = await sendRpc<
        Extract<EngineWorkerResponse, { type: 'computeRepositoryArtifacts'; ok: true }>
      >({
        id,
        type: 'computeRepositoryArtifacts',
        payload,
      });
      return res.result;
    },
    async computeSecondaryIndexes(
      payload: ComputeSecondaryIndexesPayload,
    ): Promise<ComputeSecondaryIndexesResult> {
      const id = nextRequestId++;
      const res = await sendRpc<
        Extract<EngineWorkerResponse, { type: 'computeSecondaryIndexes'; ok: true }>
      >({
        id,
        type: 'computeSecondaryIndexes',
        payload,
      });
      return res.result;
    },
    terminate() {
      isTerminated = true;
      if (currentWorker) {
        currentWorker.removeEventListener('message', handleWorkerMessage);
        currentWorker.removeEventListener('error', handleWorkerError);
        try {
          currentWorker.terminate?.();
        } catch {
          // Игнорируем ошибки остановки
        }
        currentWorker = null;
      }
      pending.clear();
    },
  };
}

let sharedWorkerClient: EngineWorkerClient | null = null;

export function getSharedEngineWorkerClient(): EngineWorkerClient {
  if (!sharedWorkerClient) {
    sharedWorkerClient = createEngineWorkerClient();
  }
  return sharedWorkerClient;
}
