export interface RuntimeCapabilities {
  crossOriginIsolated: boolean;
  sharedArrayBuffer: boolean;
  swActive: boolean;
  offlineReady: boolean;
  avifEncodeSupported: boolean;
}

const COI_RELOAD_KEY = 'formatforge-coi-reloaded';

let avifSupportCache: boolean | null = null;
let avifSupportPromise: Promise<boolean> | null = null;
let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

function canUseDom(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function getSessionFlag(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function setSessionFlag(key: string, value: boolean): void {
  try {
    if (value) {
      window.sessionStorage.setItem(key, '1');
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors (private mode / blocked storage)
  }
}

export function checkAvifEncodeSupport(): Promise<boolean> {
  if (avifSupportCache !== null) {
    return Promise.resolve(avifSupportCache);
  }
  if (avifSupportPromise) {
    return avifSupportPromise;
  }
  if (!canUseDom()) {
    return Promise.resolve(false);
  }

  avifSupportPromise = new Promise<boolean>((resolve) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 2;
      canvas.height = 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        avifSupportCache = false;
        resolve(false);
        return;
      }
      ctx.fillStyle = '#6366f1';
      ctx.fillRect(0, 0, 2, 2);

      const dataUrl = canvas.toDataURL('image/avif');
      if (!dataUrl.startsWith('data:image/avif')) {
        avifSupportCache = false;
        resolve(false);
        return;
      }

      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(
          (blob) => {
            const supported = Boolean(blob && blob.size > 0 && blob.type === 'image/avif');
            avifSupportCache = supported;
            resolve(supported);
          },
          'image/avif',
          0.7,
        );
      } else {
        avifSupportCache = true;
        resolve(true);
      }
    } catch {
      avifSupportCache = false;
      resolve(false);
    }
  });

  return avifSupportPromise;
}

function triggerOneTimeCoiReload(): void {
  if (!canUseDom()) return;
  if (window.crossOriginIsolated) {
    setSessionFlag(COI_RELOAD_KEY, false);
    return;
  }
  if (!window.isSecureContext) return;
  if (getSessionFlag(COI_RELOAD_KEY)) return;

  setSessionFlag(COI_RELOAD_KEY, true);
  window.location.reload();
}

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!canUseDom()) return Promise.resolve(null);

  if (window.crossOriginIsolated) {
    setSessionFlag(COI_RELOAD_KEY, false);
  }

  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    return Promise.resolve(null);
  }

  if (swRegistrationPromise) {
    return swRegistrationPromise;
  }

  swRegistrationPromise = (async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {
        scope: './',
      });

      const maybeReloadForCoi = () => {
        if (!window.crossOriginIsolated && navigator.serviceWorker.controller) {
          triggerOneTimeCoiReload();
        }
      };

      if (!window.crossOriginIsolated) {
        if (registration.active && navigator.serviceWorker.controller) {
          // Already controlled but not isolated (e.g. host header override): reload once max
          maybeReloadForCoi();
        } else {
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              maybeReloadForCoi();
            },
            { once: true },
          );

          const installing = registration.installing ?? registration.waiting;
          if (installing) {
            installing.addEventListener('statechange', () => {
              if (installing.state === 'activated' && !window.crossOriginIsolated) {
                triggerOneTimeCoiReload();
              }
            });
          }
        }
      }

      return registration;
    } catch (error) {
      console.warn('[FormatForge] Service Worker registration failed:', error);
      return null;
    }
  })();

  return swRegistrationPromise;
}

export function getSyncRuntimeCapabilities(): RuntimeCapabilities {
  if (!canUseDom()) {
    return {
      crossOriginIsolated: false,
      sharedArrayBuffer: false,
      swActive: false,
      offlineReady: false,
      avifEncodeSupported: false,
    };
  }

  const crossOriginIsolated = Boolean(window.crossOriginIsolated);
  const sharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined' && crossOriginIsolated;
  const swActive = Boolean('serviceWorker' in navigator && navigator.serviceWorker.controller);

  return {
    crossOriginIsolated,
    sharedArrayBuffer,
    swActive,
    offlineReady: swActive,
    avifEncodeSupported: avifSupportCache ?? false,
  };
}

export async function getRuntimeCapabilities(): Promise<RuntimeCapabilities> {
  if (!canUseDom()) {
    return getSyncRuntimeCapabilities();
  }

  const avifEncodeSupported = await checkAvifEncodeSupport();
  const crossOriginIsolated = Boolean(window.crossOriginIsolated);
  const sharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined' && crossOriginIsolated;

  let swActive = false;
  let offlineReady = false;

  if ('serviceWorker' in navigator && window.isSecureContext) {
    try {
      const registration = await navigator.serviceWorker.getRegistration('./');
      swActive = Boolean(registration?.active || navigator.serviceWorker.controller);
      offlineReady = Boolean(navigator.serviceWorker.controller && registration?.active);
    } catch {
      swActive = Boolean(navigator.serviceWorker.controller);
      offlineReady = swActive;
    }
  }

  return {
    crossOriginIsolated,
    sharedArrayBuffer,
    swActive,
    offlineReady,
    avifEncodeSupported,
  };
}
