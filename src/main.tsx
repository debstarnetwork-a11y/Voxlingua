import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './hooks/usePWAInstall';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadedForUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloadedForUpdate) {
      reloadedForUpdate = true;
      window.location.reload();
    }
  });
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        void registration.update();
      }
      // Once SW registers cleanly, gently warm core offline assets in background so install stays fast
      if (typeof window !== 'undefined') {
        void navigator.serviceWorker.ready.then(() => {
          setTimeout(() => {
            for (const asset of ['/bible/kjv.zip', '/bible/web.zip', '/bible/kjv-red-letter.json']) {
              void fetch(asset).catch(() => {});
            }
          }, 1500);
        });
      }
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
