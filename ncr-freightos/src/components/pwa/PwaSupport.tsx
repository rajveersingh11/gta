'use client';

import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'ncr-freightos-pwa-dismissed';

export function PwaSupport() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    null
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      const isSecure =
        window.isSecureContext ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      if (isSecure) {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/', updateViaCache: 'none' })
          .catch(() => {
            // Silently ignore registration errors on unsupported environments.
          });
      }
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      try {
        if (window.sessionStorage.getItem(DISMISS_KEY) === '1') {
          return;
        }
      } catch {
        // ignore storage restrictions
      }
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!deferredPrompt || dismissed) return null;

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-50 flex items-center gap-2 rounded-xl border border-stone-700 bg-[#24211f] px-3 py-2 text-xs text-white shadow-md sm:bottom-4 print:hidden">
      <button
        type="button"
        onClick={async () => {
          try {
            await deferredPrompt.prompt();
            await deferredPrompt.userChoice;
          } finally {
            setDeferredPrompt(null);
          }
        }}
        className="inline-flex items-center gap-1.5 font-bold text-[#f4d06f] hover:underline"
      >
        <Download className="h-3.5 w-3.5" />
        Install FreightOS App
      </button>
      <button
        type="button"
        aria-label="Dismiss install prompt"
        onClick={() => {
          setDismissed(true);
          try {
            window.sessionStorage.setItem(DISMISS_KEY, '1');
          } catch {
            // ignore
          }
        }}
        className="rounded p-0.5 text-stone-400 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
