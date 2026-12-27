import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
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
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

const ua = typeof window !== 'undefined' ? window.navigator.userAgent.toLowerCase() : '';

let globalState: PWAInstallState = {
  deferredPrompt: null,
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

  emit({ isInstalled: detectStandalone() });

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    emit({ deferredPrompt: e as BeforeInstallPromptEvent });
  });

  window.addEventListener('appinstalled', () => {
    emit({ isInstalled: true, deferredPrompt: null });
  });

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

// Initialize immediately on module load so early beforeinstallprompt events are never missed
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
    const promptEvent = globalState.deferredPrompt;
    if (!promptEvent) {
      return 'unavailable';
    }
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      emit({
        deferredPrompt: null,
        isInstalled: outcome === 'accepted' ? true : globalState.isInstalled,
      });
      return outcome;
    } catch {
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
