import { type Component, onCleanup, onMount, Show } from 'solid-js';
import { useRegisterSW } from 'virtual:pwa-register/solid';
import { Button } from '~/components/ui';

declare const __APP_BUILD_ID__: string;

const RELOAD_GUARD_KEY = 'clubhouse_reloaded_build';

async function forceRefreshToBuild(serverBuildId: string) {
  try {
    if (sessionStorage.getItem(RELOAD_GUARD_KEY) === serverBuildId) return;
    sessionStorage.setItem(RELOAD_GUARD_KEY, serverBuildId);
  } catch {
    // ignore storage restrictions
  }

  // Trigger SW update + purge old HTML/navigation caches before reloading
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.includes('navigation') || k.includes('precache'))
          .map((k) => caches.delete(k).catch(() => {})),
      );
    }
  } catch {
    // non-fatal
  }

  window.location.reload();
}

const UpdatePrompt: Component = () => {
  let reloading = false;
  let swReg: ServiceWorkerRegistration | undefined;

  const triggerSafeReload = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };

  const checkServerVersion = async () => {
    if (!import.meta.env.PROD || !navigator.onLine) return;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { buildId?: string };
      if (data.buildId && typeof __APP_BUILD_ID__ !== 'undefined' && data.buildId !== __APP_BUILD_ID__) {
        await forceRefreshToBuild(data.buildId);
      }
    } catch {
      // offline or transient error
    }
  };

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl: string, registration: ServiceWorkerRegistration | undefined) {
      swReg = registration;
      registration?.update().catch(() => {});
    },
  });

  onMount(() => {
    const onControllerChange = () => {
      // New SW took control (autoUpdate + skipWaiting) -> immediately swap to new bundle
      triggerSafeReload();
    };

    const onResume = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        swReg?.update().catch(() => {});
        checkServerVersion();
      }
    };

    const onPageShow = () => {
      if (navigator.onLine) {
        swReg?.update().catch(() => {});
        checkServerVersion();
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    }
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('pageshow', onPageShow);

    // Check immediately on mount & every 60s while active
    checkServerVersion();
    const intervalId = window.setInterval(checkServerVersion, 60_000);

    onCleanup(() => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('pageshow', onPageShow);
      window.clearInterval(intervalId);
    });
  });

  return (
    <Show when={needRefresh()}>
      <div class="fixed top-0 inset-x-0 z-[60] flex justify-center px-4 pt-safe animate-ch-pop">
        <div class="w-full max-w-lg bg-ch-surface border-[1.5px] border-t-0 border-ch-gold rounded-b-2xl shadow-2xl px-4 py-3 flex items-center gap-3">
          <div class="shrink-0 w-9 h-9 rounded-xl bg-ch-gold/20 text-ch-gold flex items-center justify-center text-base">
            ✨
          </div>
          <p class="flex-1 text-xs font-bold text-ch-ink">
            A fresh Clubhouse update is ready!
          </p>
          <div class="flex items-center gap-2 shrink-0">
            <Button variant="ghost" size="xs" onClick={() => setNeedRefresh(false)}>
              Later
            </Button>
            <Button variant="gold" size="xs" onClick={() => updateServiceWorker(true)}>
              Update
            </Button>
          </div>
        </div>
      </div>
    </Show>
  );
};

export default UpdatePrompt;
