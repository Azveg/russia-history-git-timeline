export interface ServiceWorkerWorkerLike {
  state: ServiceWorkerState;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', listener: () => void): void;
  removeEventListener(type: 'statechange', listener: () => void): void;
}

export interface ServiceWorkerRegistrationLike {
  waiting: ServiceWorkerWorkerLike | null;
  installing: ServiceWorkerWorkerLike | null;
  update(): Promise<unknown>;
  addEventListener(type: 'updatefound', listener: () => void): void;
  removeEventListener(type: 'updatefound', listener: () => void): void;
}

export interface ServiceWorkerContainerLike {
  controller: unknown;
  register(
    scriptURL: string,
    options?: { scope?: string },
  ): Promise<ServiceWorkerRegistrationLike>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
  removeEventListener(type: 'controllerchange', listener: () => void): void;
}

export interface PwaRegistrationCallbacks {
  onUpdateAvailable: () => void;
}

export interface PwaRegistrationDeps {
  swContainer?: ServiceWorkerContainerLike | null;
  reloadPage?: () => void;
  scriptUrl?: string;
  scope?: string;
  forceEnable?: boolean;
}

export interface PwaRegistrationController {
  applyUpdate(): boolean;
  dispose(): void;
}

const UPDATE_CHECK_MIN_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Регистрирует Service Worker с политикой безопасного обновления без принудительной перезагрузки:
 * при появлении новой версии в `waiting` вызывается `onUpdateAvailable`, а `SKIP_WAITING` и `reload`
 * срабатывают только по явному действию пользователя (`applyUpdate()`).
 */
export function registerAtlasServiceWorker(
  callbacks: PwaRegistrationCallbacks,
  deps?: PwaRegistrationDeps,
): PwaRegistrationController {
  const isProd =
    deps?.forceEnable === true ||
    (typeof import.meta !== 'undefined' &&
      Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD) &&
      (import.meta as { env?: { MODE?: string } }).env?.MODE !== 'test');

  const swContainer: ServiceWorkerContainerLike | null =
    deps?.swContainer !== undefined
      ? deps.swContainer
      : typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? (navigator.serviceWorker as unknown as ServiceWorkerContainerLike)
        : null;

  if (!isProd || !swContainer) {
    return {
      applyUpdate: () => false,
      dispose: () => undefined,
    };
  }

  const reloadPage =
    deps?.reloadPage ??
    (() => {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    });
  const scriptUrl = deps?.scriptUrl ?? './sw.js';
  const scope = deps?.scope ?? './';

  let activeRegistration: ServiceWorkerRegistrationLike | null = null;
  let waitingWorker: ServiceWorkerWorkerLike | null = null;
  let userRequestedReload = false;
  let hasReloaded = false;
  let disposed = false;
  let lastUpdateCheckAt = Date.now();
  const trackedInstalling = new Set<{
    worker: ServiceWorkerWorkerLike;
    listener: () => void;
  }>();

  const notifyWaiting = (worker: ServiceWorkerWorkerLike | null) => {
    if (disposed || !worker) return;
    waitingWorker = worker;
    callbacks.onUpdateAvailable();
  };

  const handleControllerChange = () => {
    if (disposed || !userRequestedReload || hasReloaded) return;
    hasReloaded = true;
    reloadPage();
  };

  swContainer.addEventListener('controllerchange', handleControllerChange);

  const trackInstallingWorker = (worker: ServiceWorkerWorkerLike | null) => {
    if (!worker || disposed) return;
    const onStateChange = () => {
      if (disposed) return;
      if (worker.state === 'installed' && Boolean(swContainer.controller)) {
        notifyWaiting(activeRegistration?.waiting ?? worker);
      }
    };
    trackedInstalling.add({ worker, listener: onStateChange });
    worker.addEventListener('statechange', onStateChange);
  };

  const handleUpdateFound = () => {
    if (disposed || !activeRegistration) return;
    trackInstallingWorker(activeRegistration.installing);
  };

  const handleVisibilityChange = () => {
    if (
      disposed ||
      !activeRegistration ||
      typeof document === 'undefined' ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }
    const now = Date.now();
    if (now - lastUpdateCheckAt < UPDATE_CHECK_MIN_INTERVAL_MS) return;
    lastUpdateCheckAt = now;
    void activeRegistration.update().catch(() => undefined);
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  void swContainer
    .register(scriptUrl, { scope })
    .then((registration) => {
      if (disposed) return;
      activeRegistration = registration;

      if (registration.waiting && Boolean(swContainer.controller)) {
        notifyWaiting(registration.waiting);
      }
      if (registration.installing) {
        trackInstallingWorker(registration.installing);
      }
      registration.addEventListener('updatefound', handleUpdateFound);
    })
    .catch(() => {
      // Ошибка регистрации Service Worker не блокирует работу приложения
    });

  return {
    applyUpdate(): boolean {
      const target = activeRegistration?.waiting ?? waitingWorker;
      if (!target) return false;
      userRequestedReload = true;
      try {
        target.postMessage({ type: 'SKIP_WAITING' });
        return true;
      } catch {
        userRequestedReload = false;
        return false;
      }
    },
    dispose() {
      disposed = true;
      swContainer.removeEventListener('controllerchange', handleControllerChange);
      if (activeRegistration) {
        activeRegistration.removeEventListener('updatefound', handleUpdateFound);
      }
      trackedInstalling.forEach(({ worker, listener }) => {
        worker.removeEventListener('statechange', listener);
      });
      trackedInstalling.clear();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    },
  };
}
