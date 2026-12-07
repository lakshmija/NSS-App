import { registerSW } from 'virtual:pwa-register';

export interface PwaCallbacks {
  /** Called when a new service worker is waiting. `reload` activates it. */
  onNeedRefresh?: (reload: () => void) => void;
  /** Called once the full app shell has been precached. */
  onOfflineReady?: () => void;
  /** Called when the service worker registration succeeds. */
  onRegistered?: (registration: ServiceWorkerRegistration) => void;
  /** Called when registration or the initial precache fails. */
  onError?: (error: unknown) => void;
}

/**
 * Register the Workbox-generated service worker. The module is provided by
 * vite-plugin-pwa and only exists in the production build; Vite resolves the
 * virtual module during `vite build`.
 */
export function setupPwa(callbacks: PwaCallbacks = {}): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  if (import.meta.env.DEV) {
    // Keep development fast and free of stale caches. Test the PWA with
    // `npm run build && npm run preview`.
    return;
  }

  try {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        callbacks.onNeedRefresh?.(() => {
          void updateSW(true);
        });
      },
      onOfflineReady() {
        callbacks.onOfflineReady?.();
      },
      onRegisteredSW(_scriptUrl, registration) {
        if (registration) callbacks.onRegistered?.(registration);
      },
      onRegisterError(error) {
        callbacks.onError?.(error);
      },
    });
  } catch (error) {
    callbacks.onError?.(error);
  }
}
