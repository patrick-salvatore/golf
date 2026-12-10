import {
  type Component,
  createEffect,
  createSignal,
  Show,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import { dialogSignal, closeDialog, type AlertVariant } from '~/lib/dialog';
import { Button, type ButtonVariant } from '~/components/ui';

const VARIANT: Record<
  AlertVariant,
  { emoji: string; badgeBg: string; titleColor: string; btnVariant: ButtonVariant }
> = {
  info: {
    emoji: 'ℹ️',
    badgeBg: 'bg-ch-sky/20 border-ch-sky/40',
    titleColor: 'text-ch-sky',
    btnVariant: 'sky',
  },
  success: {
    emoji: '🏆',
    badgeBg: 'bg-ch-turf/20 border-ch-turf/40',
    titleColor: 'text-ch-turf',
    btnVariant: 'turf',
  },
  warning: {
    emoji: '⚡',
    badgeBg: 'bg-ch-gold/20 border-ch-gold/40',
    titleColor: 'text-ch-gold',
    btnVariant: 'gold',
  },
  error: {
    emoji: '🚨',
    badgeBg: 'bg-ch-coral/20 border-ch-coral/40',
    titleColor: 'text-ch-coral',
    btnVariant: 'coral',
  },
};

const DISMISS_THRESHOLD = 80;

export const Dialog: Component = () => {
  const config = dialogSignal;

  const [visible, setVisible] = createSignal(false);
  const [closing, setClosing] = createSignal(false);
  const [translateY, setTranslateY] = createSignal(0);

  let touchStartY = 0;

  createEffect(() => {
    if (config()) {
      setClosing(false);
      setTranslateY(0);
      requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
      setClosing(false);
    }
  });

  const dismiss = (confirmed = false) => {
    setClosing(true);
    setTimeout(() => {
      const cfg = config();
      if (!cfg) return;

      if (cfg.type === 'alert') {
        cfg.onClose?.();
      } else if (cfg.type === 'confirm') {
        if (confirmed) cfg.onConfirm();
        else cfg.onCancel?.();
      }
      closeDialog();
    }, 260);
  };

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
    if (translateY() > DISMISS_THRESHOLD) dismiss(false);
    else setTranslateY(0);
  };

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
            class="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4"
            data-backdrop="true"
            onClick={onBackdropClick}
            style={{
              'background-color': closing()
                ? 'rgba(0,0,0,0)'
                : visible()
                  ? 'rgba(0,0,0,0.68)'
                  : 'rgba(0,0,0,0)',
              transition: 'background-color 260ms ease',
            }}
          >
            <div
              class="w-full max-w-md bg-ch-surface rounded-t-3xl sm:rounded-3xl border-t-[1.5px] sm:border-[1.5px] border-ch-border shadow-2xl"
              style={{
                transform: closing()
                  ? 'translateY(100%)'
                  : visible()
                    ? `translateY(${translateY()}px)`
                    : 'translateY(100%)',
                transition:
                  closing() || translateY() === 0
                    ? 'transform 260ms cubic-bezier(0.32,0.72,0,1)'
                    : 'none',
              }}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
            >
              <div class="flex justify-center pt-3 pb-1">
                <div class="w-10 h-1.5 rounded-full bg-ch-border-strong" />
              </div>

              <div class="px-6 pb-7 pt-2">
                <div class="flex flex-col items-center text-center mb-5">
                  <Show
                    when={cfg().type === 'alert'}
                    fallback={
                      <div
                        class={`w-14 h-14 rounded-2xl border-[1.5px] flex items-center justify-center text-2xl mb-3 ${
                          cfg().type === 'confirm' && (cfg() as any).destructive
                            ? 'bg-ch-coral/20 border-ch-coral/40'
                            : 'bg-ch-gold/20 border-ch-gold/40'
                        }`}
                      >
                        {cfg().type === 'confirm' && (cfg() as any).destructive ? '⚠️' : '⛳'}
                      </div>
                    }
                  >
                    {(() => {
                      const v = VARIANT[(cfg() as any).variant as AlertVariant];
                      return (
                        <div
                          class={`w-14 h-14 rounded-2xl border-[1.5px] flex items-center justify-center text-2xl mb-3 ${v.badgeBg}`}
                        >
                          {v.emoji}
                        </div>
                      );
                    })()}
                  </Show>

                  <Show when={cfg().title}>
                    {(title) => {
                      const titleColor =
                        cfg().type === 'alert'
                          ? VARIANT[(cfg() as any).variant as AlertVariant].titleColor
                          : cfg().type === 'confirm' && (cfg() as any).destructive
                            ? 'text-ch-coral'
                            : 'text-ch-ink';
                      return (
                        <h2 class={`font-display text-xl font-extrabold mb-1 ${titleColor}`}>
                          {title()}
                        </h2>
                      );
                    }}
                  </Show>

                  <p class="text-ch-muted text-sm leading-relaxed">{cfg().message}</p>
                </div>

                <Show
                  when={cfg().type === 'alert'}
                  fallback={
                    <div class="grid grid-cols-2 gap-3">
                      <Button variant="surface" size="md" onClick={() => dismiss(false)}>
                        {(cfg() as any).cancelLabel ?? 'Cancel'}
                      </Button>
                      <Button
                        variant={(cfg() as any).destructive ? 'coral' : 'gold'}
                        size="md"
                        onClick={() => dismiss(true)}
                      >
                        {(cfg() as any).confirmLabel ?? 'Confirm'}
                      </Button>
                    </div>
                  }
                >
                  <Button
                    variant={VARIANT[(cfg() as any).variant as AlertVariant]?.btnVariant ?? 'gold'}
                    size="md"
                    fullWidth
                    onClick={() => dismiss(false)}
                  >
                    {(cfg() as any).confirmLabel ?? 'Got it'}
                  </Button>
                </Show>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </Show>
  );
};
