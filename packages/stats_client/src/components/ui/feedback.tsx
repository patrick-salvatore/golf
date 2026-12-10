import { Show, type JSX } from 'solid-js';

export type AlertTone = 'gold' | 'turf' | 'coral' | 'azalea' | 'sky' | 'muted';

const ALERT_STYLES: Record<AlertTone, string> = {
  gold: 'bg-ch-gold/15 border-ch-gold/50 text-ch-ink',
  turf: 'bg-ch-turf/15 border-ch-turf/45 text-ch-ink',
  coral: 'bg-ch-coral/20 border-ch-coral text-ch-ink',
  azalea: 'bg-ch-azalea/15 border-ch-azalea/50 text-ch-ink',
  sky: 'bg-ch-sky/15 border-ch-sky/45 text-ch-ink',
  muted: 'bg-ch-inset border-ch-border text-ch-muted',
};

const ALERT_TITLE: Record<AlertTone, string> = {
  gold: 'text-ch-gold',
  turf: 'text-ch-turf',
  coral: 'text-ch-coral',
  azalea: 'text-ch-azalea',
  sky: 'text-ch-sky',
  muted: 'text-ch-ink',
};

export interface AlertBannerProps {
  tone?: AlertTone;
  icon?: JSX.Element;
  title?: string;
  description?: string;
  action?: JSX.Element;
  pulse?: boolean;
  class?: string;
  children?: JSX.Element;
}

export function AlertBanner(props: AlertBannerProps) {
  const tone = () => props.tone ?? 'gold';
  return (
    <div
      class={`rounded-2xl border-[1.5px] p-3.5 flex flex-col gap-2.5 ${ALERT_STYLES[tone()]} ${
        props.pulse ? 'animate-pulse' : ''
      } ${props.class ?? ''}`}
    >
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-start gap-2.5 min-w-0">
          <Show when={props.icon}>
            <span class="text-lg leading-none mt-0.5 shrink-0">{props.icon}</span>
          </Show>
          <div class="min-w-0">
            <Show when={props.title}>
              <div class={`font-display font-extrabold text-xs uppercase tracking-wider ${ALERT_TITLE[tone()]}`}>
                {props.title}
              </div>
            </Show>
            <Show when={props.description}>
              <p class="text-xs text-ch-ink/90 mt-0.5 leading-snug">{props.description}</p>
            </Show>
          </div>
        </div>
        <Show when={props.action}>
          <div class="shrink-0">{props.action}</div>
        </Show>
      </div>
      <Show when={props.children}>{props.children}</Show>
    </div>
  );
}

export interface EmptyStateProps {
  emoji?: string;
  title: string;
  subtitle?: string;
  action?: JSX.Element;
}

export function EmptyState(props: EmptyStateProps) {
  return (
    <div class="text-center py-10 px-5 rounded-3xl bg-ch-inset/70 border-[1.5px] border-dashed border-ch-border space-y-2.5">
      <Show when={props.emoji}>
        <div class="text-4xl">{props.emoji}</div>
      </Show>
      <h3 class="font-display font-extrabold text-base text-ch-ink">{props.title}</h3>
      <Show when={props.subtitle}>
        <p class="text-xs text-ch-muted max-w-xs mx-auto">{props.subtitle}</p>
      </Show>
      <Show when={props.action}>
        <div class="pt-2">{props.action}</div>
      </Show>
    </div>
  );
}

export function Toast(props: { message: string }) {
  return (
    <Show when={props.message}>
      <div class="fixed top-16 left-1/2 -translate-x-1/2 z-[60] animate-ch-pop px-4 py-2 rounded-full bg-ch-surface border-[1.5px] border-ch-gold text-ch-gold text-xs font-display font-extrabold shadow-xl shadow-black/40 whitespace-nowrap max-w-[92vw] truncate">
        {props.message}
      </div>
    </Show>
  );
}

export interface ModalProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  eyebrow?: string;
  tone?: 'default' | 'gold' | 'coral' | 'azalea';
  children?: JSX.Element;
}

export function Modal(props: ModalProps) {
  const borderCls = () => {
    if (props.tone === 'gold') return 'border-ch-gold/50';
    if (props.tone === 'coral') return 'border-ch-coral/60';
    if (props.tone === 'azalea') return 'border-ch-azalea/50';
    return 'border-ch-border';
  };

  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
        onClick={(e) => e.target === e.currentTarget && props.onClose?.()}
      >
        <div
          class={`w-full max-w-sm rounded-3xl bg-ch-surface border-[1.5px] ${borderCls()} p-5 space-y-4 shadow-2xl animate-ch-pop`}
        >
          <Show when={props.title || props.eyebrow}>
            <div class="flex items-start justify-between gap-2">
              <div>
                <Show when={props.eyebrow}>
                  <div class="text-[10px] font-black uppercase tracking-widest text-ch-gold">
                    {props.eyebrow}
                  </div>
                </Show>
                <Show when={props.title}>
                  <h3 class="font-display text-lg font-extrabold text-ch-ink">{props.title}</h3>
                </Show>
              </div>
              <Show when={props.onClose}>
                <button
                  type="button"
                  onClick={props.onClose}
                  class="w-8 h-8 rounded-xl bg-ch-raised text-ch-muted hover:text-ch-ink flex items-center justify-center font-bold"
                >
                  ✕
                </button>
              </Show>
            </div>
          </Show>
          {props.children}
        </div>
      </div>
    </Show>
  );
}

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  eyebrowTone?: 'gold' | 'azalea' | 'turf';
  headerExtra?: JSX.Element;
  children?: JSX.Element;
}

export function BottomSheet(props: BottomSheetProps) {
  const eyebrowCls = () =>
    props.eyebrowTone === 'azalea'
      ? 'text-ch-azalea'
      : props.eyebrowTone === 'turf'
        ? 'text-ch-turf'
        : 'text-ch-gold';

  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={(e) => e.target === e.currentTarget && props.onClose()}
      >
        <div class="w-full max-w-lg bg-ch-surface border-t-[1.5px] sm:border-[1.5px] border-ch-border rounded-t-3xl sm:rounded-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl animate-ch-pop">
          <div class="p-4 border-b border-ch-border flex items-center justify-between gap-2">
            <div>
              <Show when={props.eyebrow}>
                <div class={`text-[10px] font-black uppercase tracking-widest ${eyebrowCls()}`}>
                  {props.eyebrow}
                </div>
              </Show>
              <h2 class="font-display text-lg font-extrabold text-ch-ink">{props.title}</h2>
            </div>
            <button
              type="button"
              onClick={props.onClose}
              class="w-9 h-9 rounded-xl bg-ch-raised border border-ch-border text-ch-muted hover:text-ch-ink flex items-center justify-center font-bold"
            >
              ✕
            </button>
          </div>
          <Show when={props.headerExtra}>{props.headerExtra}</Show>
          <div class="overflow-y-auto p-4 space-y-4">{props.children}</div>
        </div>
      </div>
    </Show>
  );
}
