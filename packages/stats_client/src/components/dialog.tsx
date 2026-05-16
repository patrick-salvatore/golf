import {
  type Component,
  createEffect,
  createSignal,
  Show,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import { dialogSignal, closeDialog, type AlertVariant } from '~/lib/dialog';

// ── Icons ─────────────────────────────────────────────────────

const IconInfo = () => (
  <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const IconSuccess = () => (
  <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const IconWarning = () => (
  <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
  </svg>
);

const IconError = () => (
  <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
      d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const IconConfirm = () => (
  <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
      d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

// ── Variant config ────────────────────────────────────────────

type VariantConfig = {
  icon: Component;
  iconBg: string;
  iconColor: string;
  titleColor: string;
};

const VARIANT: Record<AlertVariant, VariantConfig> = {
  info: {
    icon: IconInfo,
    iconBg: 'bg-blue-500/15',
    iconColor: 'text-blue-400',
    titleColor: 'text-white',
  },
  success: {
    icon: IconSuccess,
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-400',
    titleColor: 'text-emerald-400',
  },
  warning: {
    icon: IconWarning,
    iconBg: 'bg-amber-500/15',
    iconColor: 'text-amber-400',
    titleColor: 'text-amber-400',
  },
  error: {
    icon: IconError,
    iconBg: 'bg-red-500/15',
    iconColor: 'text-red-400',
    titleColor: 'text-red-400',
  },
};

// ── Bottom sheet ──────────────────────────────────────────────

const DISMISS_THRESHOLD = 80; // px dragged down to auto-dismiss

export const Dialog: Component = () => {
  const config = dialogSignal;

  const [visible, setVisible] = createSignal(false);
  const [closing, setClosing] = createSignal(false);
  const [translateY, setTranslateY] = createSignal(0);

  let touchStartY = 0;
  let sheetEl: HTMLDivElement | undefined;

  // Open animation when a dialog is set
  createEffect(() => {
    if (config()) {
      setClosing(false);
      setTranslateY(0);
      // Tiny delay so the initial translate-y-full is painted first
      requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
      setClosing(false);
    }
  });

  const dismiss = (confirmed = false) => {
    setClosing(true);
    // Wait for the slide-out CSS transition to finish (~300ms) then clear
    setTimeout(() => {
      const cfg = config();
      if (!cfg) return;

      if (cfg.type === 'alert') {
        cfg.onClose?.();
      } else if (cfg.type === 'confirm') {
        if (confirmed) {
          cfg.onConfirm();
        } else {
          cfg.onCancel?.();
        }
      }
      closeDialog();
    }, 280);
  };

  // Swipe-to-dismiss — alerts only
  const onTouchStart = (e: TouchEvent) => {
    const cfg = config();
    if (!cfg || cfg.type === 'confirm') return;
    touchStartY = e.touches[0].clientY;
  };

  const onTouchMove = (e: TouchEvent) => {
    const cfg = config();
    if (!cfg || cfg.type === 'confirm') return;
    const dy = e.touches[0].clientY - touchStartY;
    if (dy > 0) setTranslateY(dy);
  };

  const onTouchEnd = () => {
    const cfg = config();
    if (!cfg || cfg.type === 'confirm') return;
    if (translateY() > DISMISS_THRESHOLD) {
      dismiss(false);
    } else {
      setTranslateY(0);
    }
  };

  // Backdrop click — alerts only
  const onBackdropClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).dataset.backdrop !== 'true') return;
    const cfg = config();
    if (!cfg || cfg.type === 'confirm') return;
    dismiss(false);
  };

  return (
    <Show when={config()}>
      {(cfg) => (
        <Portal>
          <div
            class="fixed inset-0 z-50 flex items-end justify-center"
            data-backdrop="true"
            onClick={onBackdropClick}
            style={{
              'background-color': closing()
                ? 'rgba(0,0,0,0)'
                : visible()
                  ? 'rgba(0,0,0,0.6)'
                  : 'rgba(0,0,0,0)',
              transition: 'background-color 280ms ease',
            }}
          >
            <div
              ref={sheetEl}
              class="w-full max-w-lg bg-slate-900 rounded-t-2xl border-t border-white/10 shadow-2xl"
              style={{
                transform: closing()
                  ? 'translateY(100%)'
                  : visible()
                    ? `translateY(${translateY()}px)`
                    : 'translateY(100%)',
                transition: closing() || translateY() === 0
                  ? 'transform 280ms cubic-bezier(0.32,0.72,0,1)'
                  : 'none',
              }}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
            >
              {/* Drag handle — visual only on confirm, functional on alert */}
              <div class="flex justify-center pt-3 pb-1">
                <div class={`w-10 h-1 rounded-full ${
                  cfg().type === 'confirm' ? 'bg-slate-700' : 'bg-slate-600'
                }`} />
              </div>

              <div class="px-6 pb-8 pt-2">
                {/* Icon + title */}
                <div class="flex flex-col items-center text-center mb-5">
                  <Show
                    when={cfg().type === 'alert'}
                    fallback={
                      <div class={`w-14 h-14 rounded-full flex items-center justify-center mb-3 ${
                        cfg().type === 'confirm' && (cfg() as any).destructive
                          ? 'bg-red-500/15'
                          : 'bg-slate-700'
                      }`}>
                        <div class={
                          cfg().type === 'confirm' && (cfg() as any).destructive
                            ? 'text-red-400'
                            : 'text-slate-300'
                        }>
                          <IconConfirm />
                        </div>
                      </div>
                    }
                  >
                    {(() => {
                      const v = VARIANT[(cfg() as any).variant as AlertVariant];
                      const Icon = v.icon;
                      return (
                        <div class={`w-14 h-14 rounded-full flex items-center justify-center mb-3 ${v.iconBg}`}>
                          <div class={v.iconColor}><Icon /></div>
                        </div>
                      );
                    })()}
                  </Show>

                  <Show when={cfg().title}>
                    {(title) => {
                      const titleColor = cfg().type === 'alert'
                        ? VARIANT[(cfg() as any).variant as AlertVariant].titleColor
                        : cfg().type === 'confirm' && (cfg() as any).destructive
                          ? 'text-red-400'
                          : 'text-white';
                      return (
                        <h2 class={`text-lg font-bold mb-1 ${titleColor}`}>
                          {title()}
                        </h2>
                      );
                    }}
                  </Show>

                  <p class="text-slate-300 text-sm leading-relaxed">
                    {cfg().message}
                  </p>
                </div>

                {/* Actions */}
                <Show
                  when={cfg().type === 'alert'}
                  fallback={
                    // Confirm buttons
                    <div class="flex gap-3">
                      <button
                        onClick={() => dismiss(false)}
                        class="flex-1 py-3.5 rounded-xl font-bold text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/10 transition-colors"
                      >
                        {(cfg() as any).cancelLabel ?? 'Cancel'}
                      </button>
                      <button
                        onClick={() => dismiss(true)}
                        class={`flex-1 py-3.5 rounded-xl font-bold text-sm text-white transition-colors ${
                          (cfg() as any).destructive
                            ? 'bg-red-500 hover:bg-red-400'
                            : 'bg-emerald-500 hover:bg-emerald-400'
                        }`}
                      >
                        {(cfg() as any).confirmLabel ?? 'Confirm'}
                      </button>
                    </div>
                  }
                >
                  {/* Alert button */}
                  <button
                    onClick={() => dismiss(false)}
                    class={`w-full py-3.5 rounded-xl font-bold text-sm text-white transition-colors ${
                      VARIANT[(cfg() as any).variant as AlertVariant]?.iconColor
                        .replace('text-', 'bg-')
                        .replace('-400', '-500')
                    } hover:opacity-90`}
                  >
                    {(cfg() as any).confirmLabel ?? 'Got it'}
                  </button>
                </Show>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </Show>
  );
};
