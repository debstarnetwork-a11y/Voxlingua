import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

type InstallButtonVariant = 'compact' | 'full' | 'banner' | 'settings';

interface PWAInstallButtonProps {
  variant?: InstallButtonVariant;
  onDismissBanner?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  onDismissBanner,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    swRegistered,
    swControlling,
    lastOutcome,
    promptError,
    install,
  } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    if (!showInstructions) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowInstructions(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showInstructions]);

  // Hide install UI only once installed in standalone mode / appinstalled
  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800">
          <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
          <span>VoxLingua App Installed (Standalone Mode)</span>
        </div>
      );
    }
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const result = await install();
      // Never mask a native prompt error or explicit user dismissal with the generic fallback modal
      if (result.outcome === 'unavailable') {
        setShowInstructions(true);
      }
      return;
    }
    console.info('[VoxLingua PWA] Showing browser manual install instructions (prompt unavailable)');
    setShowInstructions(true);
  };

  const instructionsModal =
    showInstructions && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setShowInstructions(false);
              }
            }}
          >
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl my-auto">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-orange-500 shrink-0" aria-hidden="true" />
            <h3 id="pwa-install-guide-title" className="text-base font-bold text-slate-900">
              Install VoxLingua on Your Device
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowInstructions(false)}
            aria-label="Close install instructions"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs text-slate-600 mb-4">
          {isInstallable
            ? 'Your browser just made the native install prompt available! Tap below to install VoxLingua directly.'
            : 'Your browser has not supplied a native install prompt yet (this happens on iOS Safari, in-app browsers, or while Chrome finishes verifying readiness). Follow the steps below:'}
        </p>

        {isInstallable && (
          <button
            type="button"
            onClick={() => {
              setShowInstructions(false);
              void install();
            }}
            className="mb-4 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 transition-colors"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Native Install Ready — Install Now
          </button>
        )}

        <div className="space-y-3">
          <div
            className={`rounded-lg border p-3.5 ${
              !isIOS ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200 bg-slate-50/60'
            }`}
          >
            <p className="text-xs font-bold text-blue-900 mb-1.5">
              Chrome / Edge on Android &amp; Desktop
            </p>
            <ol className="space-y-1 text-xs text-slate-700 list-decimal pl-4">
              <li>
                Open the browser menu (<strong>⋮</strong> in top-right or install icon in the address bar).
              </li>
              <li>
                Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </li>
              <li>
                If opened inside another app (WhatsApp/Telegram/Facebook), choose <strong>Open in Chrome</strong> first.
              </li>
            </ol>
          </div>

          <div
            className={`rounded-lg border p-3.5 ${
              isIOS ? 'border-orange-300 bg-orange-50/60' : 'border-slate-200 bg-slate-50/60'
            }`}
          >
            <p className="text-xs font-bold text-slate-900 mb-1.5 inline-flex items-center gap-1.5">
              <Share className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
              Safari on iPhone &amp; iPad (iOS)
            </p>
            <ol className="space-y-1 text-xs text-slate-700 list-decimal pl-4">
              <li>
                Tap the <strong>Share</strong> button in your Safari toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> in the top-right corner.
              </li>
            </ol>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowInstructions(false)}
          className="mt-5 w-full rounded-lg bg-gradient-to-r from-blue-700 to-purple-700 py-2.5 text-sm font-semibold text-white hover:from-blue-800 hover:to-purple-800 transition-all"
        >
          Got it
        </button>
      </div>
    </div>,
          document.body
        )
      : null;

  const errorBanner = promptError ? (
    <div
      role="alert"
      className="mt-2 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs text-slate-900"
    >
      <AlertCircle className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" aria-hidden="true" />
      <span>
        Native install prompt error: <strong>{promptError}</strong>
      </span>
    </div>
  ) : null;

  if (variant === 'banner') {
    return (
      <>
        <div
          role="region"
          aria-label="Install VoxLingua app"
          className="md:hidden border-b border-blue-200 bg-gradient-to-r from-blue-50 via-white to-orange-50 px-3 py-2"
        >
          <div className="mx-auto max-w-7xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="h-4 w-4 text-orange-500 shrink-0" aria-hidden="true" />
              <p className="text-xs font-semibold text-slate-900 truncate">
                {isInstallable
                  ? 'Install VoxLingua for offline listening'
                  : 'Add VoxLingua to Home Screen'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Install App
              </button>
              {onDismissBanner && (
                <button
                  type="button"
                  onClick={onDismissBanner}
                  aria-label="Dismiss install banner"
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {errorBanner}
        </div>
        {instructionsModal}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <>
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-orange-600 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {isInstallable ? 'Install App Now' : 'Install App'}
            </button>
            {!isInstallable && (
              <span className="text-xs text-slate-600">
                {isIOS
                  ? 'Safari: tap Share -> Add to Home Screen'
                  : isAndroid
                  ? 'Chrome: tap ⋮ menu -> Install app (or tap button for steps)'
                  : 'Prompt not yet fired — click Install App for browser steps'}
              </span>
            )}
          </div>
          <p className="text-[11px] font-mono text-slate-500">
            SW: {swControlling ? 'controlling' : swRegistered ? 'registered' : 'pending'} · Prompt:{' '}
            {isInstallable ? 'ready' : lastOutcome || 'waiting'}
          </p>
          {errorBanner}
        </div>
        {instructionsModal}
      </>
    );
  }

  return (
    <>
      <div className="inline-flex flex-col items-start">
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 ${
            isInstallable
              ? 'bg-orange-500 text-white hover:bg-orange-600 shadow-sm'
              : 'border border-orange-500 bg-orange-50 text-orange-700 hover:bg-orange-500 hover:text-white'
          } ${variant === 'full' ? 'px-5 py-3 text-sm' : 'px-3 py-1.5 text-xs'}`}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Install App
        </button>
        {errorBanner}
      </div>
      {instructionsModal}
    </>
  );
};
