import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __voxDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __voxAppInstalled?: boolean;
  }
}

export type InstallAttemptResult = {
  outcome: 'accepted' | 'dismissed' | 'unavailable' | 'error';
  platform?: string;
  errorMessage?: string;
};

interface PWAInstallState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  swRegistered: boolean;
  swControlling: boolean;
  lastOutcome: InstallAttemptResult['outcome'] | null;
  promptError: string | null;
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
  swControlling:
    typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? Boolean(navigator.serviceWorker.controller)
      : false,
  lastOutcome: null,
  promptError: null,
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

  const preCaptured = window.__voxDeferredInstallPrompt || globalState.deferredPrompt;
  if (preCaptured) {
    console.info('[VoxLingua PWA] Picked up early beforeinstallprompt event', {
      platforms: preCaptured.platforms,
    });
  }
  emit({
    deferredPrompt: preCaptured,
    isInstalled: detectStandalone(),
  });

  const capturePrompt = (ev: BeforeInstallPromptEvent) => {
    window.__voxDeferredInstallPrompt = ev;
    if (globalState.deferredPrompt === ev) return;
    console.info('[VoxLingua PWA] beforeinstallprompt captured', {
      platforms: ev.platforms,
    });
    emit({ deferredPrompt: ev, promptError: null });
  };

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturePrompt(e as BeforeInstallPromptEvent);
  });

  window.addEventListener('vox:beforeinstallprompt', () => {
    if (window.__voxDeferredInstallPrompt) {
      capturePrompt(window.__voxDeferredInstallPrompt);
    }
  });

  const handleInstalled = () => {
    console.info('[VoxLingua PWA] appinstalled event fired');
    window.__voxAppInstalled = true;
    window.__voxDeferredInstallPrompt = null;
    emit({
      isInstalled: true,
      deferredPrompt: null,
      lastOutcome: 'accepted',
      promptError: null,
    });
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
      if (reg) {
        emit({
          swRegistered: true,
          swControlling: Boolean(navigator.serviceWorker.controller),
        });
      }
    });
    void navigator.serviceWorker.ready.then(() => {
      emit({
        swRegistered: true,
        swControlling: Boolean(navigator.serviceWorker.controller),
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      emit({
        swRegistered: true,
        swControlling: Boolean(navigator.serviceWorker.controller),
      });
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

  const install = async (): Promise<InstallAttemptResult> => {
    const promptEvent =
      globalState.deferredPrompt ||
      (typeof window !== 'undefined' ? window.__voxDeferredInstallPrompt : null);

    if (!promptEvent) {
      console.info(
        '[VoxLingua PWA] Install clicked with no deferred beforeinstallprompt event',
        {
          swRegistered: globalState.swRegistered,
          swControlling: globalState.swControlling,
          isIOS: globalState.isIOS,
          isAndroid: globalState.isAndroid,
        }
      );
      emit({ lastOutcome: 'unavailable', promptError: null });
      return { outcome: 'unavailable' };
    }

    try {
      console.info('[VoxLingua PWA] Invoking native deferredPrompt.prompt()');
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      console.info('[VoxLingua PWA] prompt userChoice outcome:', choice);
      if (typeof window !== 'undefined') {
        window.__voxDeferredInstallPrompt = null;
      }
      emit({
        deferredPrompt: null,
        isInstalled: choice.outcome === 'accepted' ? true : globalState.isInstalled,
        lastOutcome: choice.outcome,
        promptError: null,
      });
      return { outcome: choice.outcome, platform: choice.platform };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Native install prompt failed unexpectedly.';
      console.error('[VoxLingua PWA] native prompt() error:', err);
      if (typeof window !== 'undefined') {
        window.__voxDeferredInstallPrompt = null;
      }
      emit({
        deferredPrompt: null,
        lastOutcome: 'error',
        promptError: errorMessage,
      });
      return { outcome: 'error', errorMessage };
    }
  };

  return {
    isInstallable: Boolean(state.deferredPrompt),
    isInstalled: state.isInstalled,
    isIOS: state.isIOS,
    isAndroid: state.isAndroid,
    swRegistered: state.swRegistered,
    swControlling: state.swControlling,
    lastOutcome: state.lastOutcome,
    promptError: state.promptError,
    install,
  };
}
