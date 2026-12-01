import { useCallback, useEffect, useRef, useState } from 'react';
import {
  registerAtlasServiceWorker,
  type PwaRegistrationController,
} from '../utils/pwaRegistration';

export interface UsePwaStatusResult {
  isOnline: boolean;
  isOfflineBannerDismissed: boolean;
  isUpdateAvailable: boolean;
  isApplyingUpdate: boolean;
  applyUpdate: () => void;
  dismissUpdate: () => void;
  dismissOfflineBanner: () => void;
}

export function usePwaStatus(): UsePwaStatusResult {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true,
  );
  const [isOfflineBannerDismissed, setIsOfflineBannerDismissed] = useState(false);
  const [isUpdateAvailable, setIsUpdateAvailable] = useState(false);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);
  const controllerRef = useRef<PwaRegistrationController | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsOnline(true);
      setIsOfflineBannerDismissed(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setIsOfflineBannerDismissed(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const controller = registerAtlasServiceWorker({
      onUpdateAvailable: () => {
        setIsUpdateAvailable(true);
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  const applyUpdate = useCallback(() => {
    const started = controllerRef.current?.applyUpdate() ?? false;
    if (started) {
      setIsApplyingUpdate(true);
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    setIsUpdateAvailable(false);
  }, []);

  const dismissOfflineBanner = useCallback(() => {
    setIsOfflineBannerDismissed(true);
  }, []);

  return {
    isOnline,
    isOfflineBannerDismissed,
    isUpdateAvailable,
    isApplyingUpdate,
    applyUpdate,
    dismissUpdate,
    dismissOfflineBanner,
  };
}
