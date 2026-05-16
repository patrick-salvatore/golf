/**
 * PWA Update Prompt
 *
 * Listens for a new service worker that has activated and notifies the user
 * with a non-blocking banner. Tapping "Update" reloads the page so the new
 * bundle is used.
 *
 * Also polls for updates whenever the app comes back to the foreground
 * (visibilitychange) — critical for iOS home-screen launches where the SW
 * may not have had a chance to check while the app was backgrounded.
 */

import { type Component, onCleanup, Show } from 'solid-js';
import { useRegisterSW } from 'virtual:pwa-register/solid';

const UpdatePrompt: Component = () => {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl: string, registration: ServiceWorkerRegistration | undefined) {
      if (!registration) return;

      // Check for a new SW every time the app comes to the foreground.
      // This covers the iOS home-screen launch scenario: user backgrounds
      // the app, a new version is deployed, user re-opens — the SW update
      // check fires within seconds of the app becoming visible.
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          registration.update().catch(() => {});
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);

      // Also check once on mount in case there's already a waiting SW.
      registration.update().catch(() => {});

      // Cleanup is handled by onCleanup below — store the handler on the
      // registration object so we can remove it.
      (registration as any)._visibilityHandler = handleVisibilityChange;
    },
  });

  // Remove the visibility listener when the component unmounts.
  onCleanup(() => {
    navigator.serviceWorker?.getRegistration().then((reg) => {
      const handler = (reg as any)?._visibilityHandler;
      if (handler) {
        document.removeEventListener('visibilitychange', handler);
      }
    });
  });

  const handleUpdate = () => {
    updateServiceWorker(true);
  };

  const handleDismiss = () => {
    setNeedRefresh(false);
  };

  return (
    <Show when={needRefresh()}>
      <div class="fixed top-0 inset-x-0 z-[60] flex justify-center px-4 pt-safe animate-in slide-in-from-top duration-300">
        <div class="w-full max-w-lg bg-emerald-600 text-white rounded-b-2xl shadow-2xl px-4 py-3 flex items-center gap-3">
          {/* Icon */}
          <div class="shrink-0 w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </div>

          {/* Message */}
          <p class="flex-1 text-sm font-medium">
            A new version is available.
          </p>

          {/* Actions */}
          <div class="flex items-center gap-2 shrink-0">
            <button
              onClick={handleDismiss}
              class="text-white/70 hover:text-white text-xs px-2 py-1 rounded transition-colors"
            >
              Later
            </button>
            <button
              onClick={handleUpdate}
              class="bg-white text-emerald-700 font-bold text-xs px-3 py-1.5 rounded-lg hover:bg-emerald-50 active:scale-95 transition-all"
            >
              Update
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
};

export default UpdatePrompt;
