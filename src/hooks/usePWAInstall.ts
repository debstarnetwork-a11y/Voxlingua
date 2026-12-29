import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __voxDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __voxAppInstalled?: boolean;
  }
}

interface PWAInstallState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  swRegistered: boolean;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    Boolean(window.__voxAppInstalled) ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

const ua = typeof window !== 'undefined' ? window.navigator.userAgent.toLowerCase() : '';

let globalState: PWAInstallState = {
  deferredPrompt:
    typeof window !== 'undefined' ? window.__voxDeferredInstallPrompt || null : null,
  isInstalled: detectStandalone(),
  isIOS: /iphone|ipad|ipod/.test(ua),
  isAndroid: /android/.test(ua),
  swRegistered: false,
};

const subscribers = new Set<(state: PWAInstallState) => void>();
let initialized = false;

function emit(patch: Partial<PWAInstallState>) {
  globalState = { ...globalState, ...patch };
  for (const cb of subscribers) {
    cb(globalState);
  }
}

export function initPWAInstallListeners(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  emit({
    deferredPrompt: window.__voxDeferredInstallPrompt || globalState.deferredPrompt,
    isInstalled: detectStandalone(),
  });

  const capturePrompt = (ev: BeforeInstallPromptEvent) => {
    window.__voxDeferredInstallPrompt = ev;
    emit({ deferredPrompt: ev });
  };

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturePrompt(e as BeforeInstallPromptEvent);
  });

  // Pick up any prompt captured by the inline <head> listener before JS module loaded
  window.addEventListener('vox:beforeinstallprompt', () => {
    if (window.__voxDeferredInstallPrompt) {
      emit({ deferredPrompt: window.__voxDeferredInstallPrompt });
    }
  });

  const handleInstalled = () => {
    window.__voxAppInstalled = true;
    window.__voxDeferredInstallPrompt = null;
    emit({ isInstalled: true, deferredPrompt: null });
  };

  window.addEventListener('appinstalled', handleInstalled);
  window.addEventListener('vox:appinstalled', handleInstalled);

  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) {
        emit({ isInstalled: true, deferredPrompt: null });
      } else {
        emit({ isInstalled: detectStandalone() });
      }
    };
    mq.addEventListener('change', onDisplayChange);
  } catch {
    // Ignore legacy browser matchMedia listener limitations
  }

  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistration().then((reg) => {
      if (reg) emit({ swRegistered: true });
    });
    void navigator.serviceWorker.ready.then(() => {
      emit({ swRegistered: true });
    });
  }
}

initPWAInstallListeners();

export function usePWAInstall() {
  const [state, setState] = useState<PWAInstallState>(() => {
    initPWAInstallListeners();
    return globalState;
  });

  useEffect(() => {
    initPWAInstallListeners();
    setState(globalState);
    subscribers.add(setState);
    return () => {
      subscribers.delete(setState);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent =
      globalState.deferredPrompt ||
      (typeof window !== 'undefined' ? window.__voxDeferredInstallPrompt : null);
    if (!promptEvent) {
      return 'unavailable';
    }
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (typeof window !== 'undefined') {
        window.__voxDeferredInstallPrompt = null;
      }
      emit({
        deferredPrompt: null,
        isInstalled: outcome === 'accepted' ? true : globalState.isInstalled,
      });
      return outcome;
    } catch {
      if (typeof window !== 'undefined') {
        window.__voxDeferredInstallPrompt = null;
      }
      emit({ deferredPrompt: null });
      return 'unavailable';
    }
  };

  return {
    isInstallable: Boolean(state.deferredPrompt),
    isInstalled: state.isInstalled,
    isIOS: state.isIOS,
    isAndroid: state.isAndroid,
    swRegistered: state.swRegistered,
    install,
  };
}
