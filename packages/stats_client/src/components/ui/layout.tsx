import { A } from '@solidjs/router';
import { Show, type JSX } from 'solid-js';

export interface PageShellProps {
  size?: 'sm' | 'md' | 'lg';
  paddedBottom?: boolean;
  class?: string;
  children?: JSX.Element;
}

export function PageShell(props: PageShellProps) {
  const width = () =>
    props.size === 'sm' ? 'max-w-md' : props.size === 'lg' ? 'max-w-2xl' : 'max-w-lg';
  return (
    <div
      class={`${width()} mx-auto px-4 pt-5 ${
        props.paddedBottom ? 'pb-28' : 'pb-16'
      } space-y-5 ${props.class ?? ''}`}
    >
      {props.children}
    </div>
  );
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  eyebrowTone?: 'gold' | 'turf' | 'coral' | 'azalea' | 'sky';
  backHref?: string;
  onBack?: () => void;
  rightSlot?: JSX.Element;
  centered?: boolean;
}

const EYEBROW_COLOR = {
  gold: 'text-ch-gold',
  turf: 'text-ch-turf',
  coral: 'text-ch-coral',
  azalea: 'text-ch-azalea',
  sky: 'text-ch-sky',
};

export function PageHeader(props: PageHeaderProps) {
  return (
    <header
      class={`flex items-center justify-between gap-3 ${props.centered ? 'flex-col text-center' : ''}`}
    >
      <div class={`flex items-center gap-3 min-w-0 ${props.centered ? 'flex-col' : ''}`}>
        <Show when={props.backHref}>
          <A
            href={props.backHref!}
            class="ch-btn-3d w-10 h-10 rounded-xl bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] flex items-center justify-center text-ch-ink hover:border-ch-border-strong shrink-0 font-bold"
            aria-label="Go back"
          >
            ←
          </A>
        </Show>
        <Show when={!props.backHref && props.onBack}>
          <button
            type="button"
            onClick={props.onBack}
            class="ch-btn-3d w-10 h-10 rounded-xl bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] flex items-center justify-center text-ch-ink hover:border-ch-border-strong shrink-0 font-bold"
            aria-label="Go back"
          >
            ←
          </button>
        </Show>

        <div class="min-w-0">
          <Show when={props.eyebrow}>
            <div
              class={`text-[11px] font-black uppercase tracking-widest ${
                EYEBROW_COLOR[props.eyebrowTone ?? 'gold']
              }`}
            >
              {props.eyebrow}
            </div>
          </Show>
          <h1 class="font-display text-2xl sm:text-3xl font-extrabold text-ch-ink tracking-tight leading-tight truncate">
            {props.title}
          </h1>
          <Show when={props.subtitle}>
            <p class="text-xs text-ch-muted mt-0.5">{props.subtitle}</p>
          </Show>
        </div>
      </div>

      <Show when={props.rightSlot}>
        <div class="shrink-0">{props.rightSlot}</div>
      </Show>
    </header>
  );
}

export interface SectionHeaderProps {
  title: string;
  tone?: 'gold' | 'turf' | 'azalea' | 'muted';
  rightSlot?: JSX.Element;
}

export function SectionHeader(props: SectionHeaderProps) {
  const toneCls = () => {
    switch (props.tone) {
      case 'gold':
        return 'text-ch-gold';
      case 'turf':
        return 'text-ch-turf';
      case 'azalea':
        return 'text-ch-azalea';
      default:
        return 'text-ch-muted';
    }
  };
  return (
    <div class="flex items-center justify-between gap-2 px-0.5">
      <h2 class={`text-xs font-black uppercase tracking-widest ${toneCls()}`}>
        {props.title}
      </h2>
      <Show when={props.rightSlot}>
        <div>{props.rightSlot}</div>
      </Show>
    </div>
  );
}
