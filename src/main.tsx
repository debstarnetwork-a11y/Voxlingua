import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './hooks/usePWAInstall';
import App from './App.tsx';
import './index.css';

const SW_VERSION_KEY = 'voxlingua_sw_version';
const SW_VERSION = 'voxlingua-v3';

async function clearLegacyPwaCachesOnVersionBump(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const prev = localStorage.getItem(SW_VERSION_KEY);
    if (prev === SW_VERSION) return;

    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => !name.startsWith(SW_VERSION))
        .map((name) => caches.delete(name))
    );
    localStorage.setItem(SW_VERSION_KEY, SW_VERSION);
    console.info('[VoxLingua PWA] Cleared legacy caches for SW version:', SW_VERSION, names);
  } catch (err) {
    console.warn('[VoxLingua PWA] Cache cleanup skipped:', err);
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadedForUpdate = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    console.info('[VoxLingua PWA] Service Worker controller changed');
    if (hadController && !reloadedForUpdate) {
      reloadedForUpdate = true;
      window.location.reload();
    }
  });

  void clearLegacyPwaCachesOnVersionBump().finally(() => {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        console.info('[VoxLingua PWA] New SW waiting; activating update');
        void updateSW(true);
      },
      onOfflineReady() {
        console.info('[VoxLingua PWA] App shell cached for offline use');
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          console.info('[VoxLingua PWA] SW registered with scope:', registration.scope);
          void registration.update();
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              void registration.update();
            }
          });
        }
        // Gently warm core Bible ZIPs only AFTER SW activates cleanly so installability is never starved
        void navigator.serviceWorker.ready.then(() => {
          setTimeout(() => {
            for (const asset of ['/bible/kjv.zip', '/bible/web.zip', '/bible/kjv-red-letter.json']) {
              void fetch(asset).catch(() => {});
            }
          }, 3000);
        });
      },
      onRegisterError(error) {
        console.error('[VoxLingua PWA] SW registration error:', error);
      },
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
