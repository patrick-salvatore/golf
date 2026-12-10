/**
 * GpsPermissionPrompt — full-screen overlay shown when location permission
 * has been denied or is unavailable.
 *
 * Covers the caddy map entirely so the user can't miss it.
 * Detects iOS / Android / desktop to show the right settings path.
 * "Try Again" re-calls gps.start() — works after the user re-enables in settings
 * and comes back to the app.
 * "Continue Without GPS" dismisses the overlay so the user can still browse
 * the map manually.
 */

import { createMemo, Show } from 'solid-js';
import type { GpsStatus } from '~/hooks/use_gps';

interface GpsPermissionPromptProps {
  status: GpsStatus;
  error: string | null;
  onRetry: () => void;
  onDismiss: () => void;
}

// ── Platform detection ────────────────────────────────────────────────────

type Platform = 'ios' | 'android' | 'desktop';

function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'desktop';
}

// ── Platform-specific instructions ───────────────────────────────────────

const INSTRUCTIONS: Record<Platform, { steps: string[]; settingsHint: string }> = {
  ios: {
    settingsHint: 'Settings → Privacy & Security → Location Services',
    steps: [
      'Open the Settings app on your iPhone or iPad.',
      'Tap Privacy & Security → Location Services.',
      'Make sure Location Services is turned On.',
      'Scroll down, find Safari (or your browser) and tap it.',
      'Select "While Using the App" or "Ask Next Time".',
      'Return here and tap Try Again.',
    ],
  },
  android: {
    settingsHint: 'Settings → Apps → Browser → Permissions → Location',
    steps: [
      'Open the Settings app on your Android device.',
      'Tap Apps (or Application Manager) and find your browser.',
      'Tap Permissions → Location and select "Allow while using app".',
      'Alternatively, tap the lock icon in your browser address bar.',
      'Return here and tap Try Again.',
    ],
  },
  desktop: {
    settingsHint: 'Click the lock icon in your browser address bar',
    steps: [
      'Click the lock or info icon to the left of the address bar.',
      'Find "Location" in the site permissions list.',
      'Change it from "Block" to "Allow".',
      'Reload the page and tap Try Again.',
    ],
  },
};

// ── Component ─────────────────────────────────────────────────────────────

export function GpsPermissionPrompt(props: GpsPermissionPromptProps) {
  const platform = detectPlatform();
  const { steps, settingsHint } = INSTRUCTIONS[platform];

  const isDenied = createMemo(() => props.status === 'denied');

  return (
    <div class="absolute inset-0 z-50 flex flex-col bg-slate-950/97 backdrop-blur-sm">
      <div class="flex-1 flex flex-col items-center justify-center px-6 py-8 text-center overflow-y-auto">

        {/* Icon */}
        <div class={`w-20 h-20 rounded-full flex items-center justify-center mb-6 ${
          isDenied() ? 'bg-red-500/15' : 'bg-amber-500/15'
        }`}>
          <Show
            when={isDenied()}
            fallback={
              /* Unavailable — signal-slash icon */
              <svg xmlns="http://www.w3.org/2000/svg" class="h-10 w-10 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
              </svg>
            }
          >
            {/* Denied — location off icon */}
            <svg xmlns="http://www.w3.org/2000/svg" class="h-10 w-10 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18" />
            </svg>
          </Show>
        </div>

        {/* Heading */}
        <h2 class="text-xl font-black text-white mb-2">
          {isDenied() ? 'Location Access Denied' : 'Location Unavailable'}
        </h2>

        {/* Sub-heading */}
        <p class="text-slate-400 text-sm leading-relaxed mb-1 max-w-xs">
          {isDenied()
            ? 'The GPS caddy needs your location to show distances to the green and hazards.'
            : (props.error ?? 'Unable to get your location. Make sure location services are enabled.')}
        </p>

        <Show when={isDenied()}>
          {/* Settings path hint */}
          <div class="inline-flex items-center gap-2 bg-slate-800 border border-white/10 rounded-xl px-3 py-2 mb-6 mt-3">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 010 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 010-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span class="text-xs text-slate-300 font-medium">{settingsHint}</span>
          </div>

          {/* Step-by-step instructions */}
          <div class="w-full max-w-xs text-left bg-slate-800/60 border border-white/5 rounded-2xl p-4 mb-6">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">
              How to enable location
            </div>
            <ol class="space-y-2.5">
              {steps.map((step, i) => (
                <li class="flex items-start gap-2.5">
                  <span class="flex-shrink-0 w-5 h-5 rounded-full bg-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-400 mt-0.5">
                    {i + 1}
                  </span>
                  <span class="text-xs text-slate-300 leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </Show>

        {/* Actions */}
        <div class="w-full max-w-xs space-y-3">
          <button
            onClick={props.onRetry}
            class="w-full bg-emerald-500 hover:bg-emerald-400 text-white font-bold py-3.5 rounded-xl transition-all active:scale-[0.98] flex items-center justify-center gap-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
            </svg>
            Try Again
          </button>

          <button
            onClick={props.onDismiss}
            class="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-medium py-3 rounded-xl transition-all active:scale-[0.98] text-sm border border-white/5"
          >
            Continue Without GPS
          </button>
        </div>

      </div>
    </div>
  );
}
