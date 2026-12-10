import { A } from '@solidjs/router';
import { Show, splitProps, type JSX } from 'solid-js';

export type CardTone =
  | 'default'
  | 'raised'
  | 'inset'
  | 'gold'
  | 'turf'
  | 'coral'
  | 'azalea'
  | 'sky'
  | 'violet'
  | 'dashed';

const TONE_CLASSES: Record<CardTone, string> = {
  default: 'bg-ch-surface border-ch-border',
  raised: 'bg-ch-raised border-ch-border',
  inset: 'bg-ch-inset border-ch-border/80',
  gold: 'bg-ch-surface border-ch-gold/45 shadow-[0_0_24px_-10px_rgb(var(--ch-gold)/0.35)]',
  turf: 'bg-ch-surface border-ch-turf/45 shadow-[0_0_24px_-10px_rgb(var(--ch-turf)/0.35)]',
  coral: 'bg-ch-surface border-ch-coral/50 shadow-[0_0_24px_-10px_rgb(var(--ch-coral)/0.35)]',
  azalea: 'bg-ch-surface border-ch-azalea/45 shadow-[0_0_24px_-10px_rgb(var(--ch-azalea)/0.3)]',
  sky: 'bg-ch-surface border-ch-sky/45',
  violet: 'bg-ch-surface border-ch-violet/45',
  dashed: 'bg-ch-inset/70 border-dashed border-ch-border',
};

const PAD_CLASSES = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5',
};

export interface CardProps extends JSX.HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

export function Card(props: CardProps) {
  const [local, rest] = splitProps(props, ['tone', 'padding', 'interactive', 'class', 'children']);
  const cls = () =>
    [
      'rounded-2xl border-[1.5px] text-ch-ink transition-all',
      TONE_CLASSES[local.tone ?? 'default'],
      PAD_CLASSES[local.padding ?? 'md'],
      local.interactive
        ? 'cursor-pointer hover:border-ch-border-strong hover:-translate-y-[1px] active:translate-y-0'
        : '',
      local.class ?? '',
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <div class={cls()} {...rest}>
      {local.children}
    </div>
  );
}

export interface HeroTileProps {
  href?: string;
  onClick?: () => void;
  tone?: 'gold' | 'turf' | 'coral' | 'azalea' | 'sky' | 'violet';
  eyebrow?: string;
  title: string;
  subtitle?: string;
  icon?: JSX.Element;
  rightSlot?: JSX.Element;
  footer?: JSX.Element;
  pulse?: boolean;
  class?: string;
}

const HERO_ACCENT: Record<
  NonNullable<HeroTileProps['tone']>,
  { border: string; bar: string; iconBg: string; eyebrow: string }
> = {
  gold: {
    border: 'border-ch-gold/50 hover:border-ch-gold',
    bar: 'from-ch-gold via-amber-400 to-ch-gold-deep',
    iconBg: 'bg-ch-gold/20 text-ch-gold border-ch-gold/30',
    eyebrow: 'text-ch-gold',
  },
  turf: {
    border: 'border-ch-turf/50 hover:border-ch-turf',
    bar: 'from-ch-turf via-emerald-400 to-ch-turf-deep',
    iconBg: 'bg-ch-turf/20 text-ch-turf border-ch-turf/30',
    eyebrow: 'text-ch-turf',
  },
  coral: {
    border: 'border-ch-coral/55 hover:border-ch-coral',
    bar: 'from-ch-coral via-orange-400 to-ch-coral-deep',
    iconBg: 'bg-ch-coral/20 text-ch-coral border-ch-coral/30',
    eyebrow: 'text-ch-coral',
  },
  azalea: {
    border: 'border-ch-azalea/50 hover:border-ch-azalea',
    bar: 'from-ch-azalea via-pink-400 to-ch-azalea-deep',
    iconBg: 'bg-ch-azalea/20 text-ch-azalea border-ch-azalea/30',
    eyebrow: 'text-ch-azalea',
  },
  sky: {
    border: 'border-ch-sky/50 hover:border-ch-sky',
    bar: 'from-ch-sky via-cyan-400 to-ch-sky-deep',
    iconBg: 'bg-ch-sky/20 text-ch-sky border-ch-sky/30',
    eyebrow: 'text-ch-sky',
  },
  violet: {
    border: 'border-ch-violet/50 hover:border-ch-violet',
    bar: 'from-ch-violet via-purple-400 to-ch-violet-deep',
    iconBg: 'bg-ch-violet/20 text-ch-violet border-ch-violet/30',
    eyebrow: 'text-ch-violet',
  },
};

export function HeroTile(props: HeroTileProps) {
  const accent = () => HERO_ACCENT[props.tone ?? 'gold'];

  const content = () => (
    <div
      class={`group relative overflow-hidden rounded-3xl bg-ch-surface border-[1.5px] border-b-[4px] active:translate-y-[2px] active:border-b-[2px] transition-all p-5 ${accent().border} ${props.class ?? ''}`}
    >
      {/* Top Clubhouse Ribbon Accent */}
      <div class={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${accent().bar}`} />

      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0 flex-1">
          <Show when={props.eyebrow}>
            <div class={`flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider mb-1 ${accent().eyebrow}`}>
              <Show when={props.pulse}>
                <span class="w-2 h-2 rounded-full bg-current animate-ping" />
              </Show>
              <span>{props.eyebrow}</span>
            </div>
          </Show>
          <h3 class="font-display text-xl sm:text-2xl font-extrabold text-ch-ink tracking-tight leading-tight">
            {props.title}
          </h3>
          <Show when={props.subtitle}>
            <p class="text-xs sm:text-sm text-ch-muted mt-1 leading-snug">{props.subtitle}</p>
          </Show>
        </div>

        <Show when={props.rightSlot}>
          <div class="shrink-0">{props.rightSlot}</div>
        </Show>

        <Show when={!props.rightSlot && props.icon}>
          <div
            class={`w-12 h-12 rounded-2xl border flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform ${accent().iconBg}`}
          >
            {props.icon}
          </div>
        </Show>
      </div>

      <Show when={props.footer}>
        <div class="mt-3.5 pt-3 border-t border-ch-border/70">{props.footer}</div>
      </Show>
    </div>
  );

  return (
    <Show
      when={props.href}
      fallback={
        <div onClick={props.onClick} class={props.onClick ? 'cursor-pointer' : ''}>
          {content()}
        </div>
      }
    >
      <A href={props.href!} class="block">
        {content()}
      </A>
    </Show>
  );
}

export interface ActionRowProps {
  title: string;
  subtitle?: string;
  icon: JSX.Element;
  tone?: 'gold' | 'turf' | 'coral' | 'azalea' | 'sky' | 'surface';
  badge?: string;
  disabled?: boolean;
  onClick?: () => void;
}

const ACTION_ROW_STYLES: Record<
  NonNullable<ActionRowProps['tone']>,
  { btn: string; iconBox: string; title: string; subtitle: string; arrow: string }
> = {
  gold: {
    btn: 'bg-ch-gold/15 border-ch-gold/55 border-b-ch-gold-deep hover:bg-ch-gold/20',
    iconBox: 'bg-ch-gold text-ch-gold-ink',
    title: 'text-ch-ink',
    subtitle: 'text-ch-muted',
    arrow: 'text-ch-gold',
  },
  turf: {
    btn: 'bg-ch-turf/15 border-ch-turf/55 border-b-ch-turf-deep hover:bg-ch-turf/20',
    iconBox: 'bg-ch-turf text-ch-turf-ink',
    title: 'text-ch-ink',
    subtitle: 'text-ch-muted',
    arrow: 'text-ch-turf',
  },
  coral: {
    btn: 'bg-ch-coral/15 border-ch-coral/55 border-b-ch-coral-deep hover:bg-ch-coral/20',
    iconBox: 'bg-ch-coral text-ch-coral-ink',
    title: 'text-ch-ink',
    subtitle: 'text-ch-muted',
    arrow: 'text-ch-coral',
  },
  azalea: {
    btn: 'bg-ch-azalea/15 border-ch-azalea/55 border-b-ch-azalea-deep hover:bg-ch-azalea/20',
    iconBox: 'bg-ch-azalea text-ch-azalea-ink',
    title: 'text-ch-ink',
    subtitle: 'text-ch-muted',
    arrow: 'text-ch-azalea',
  },
  sky: {
    btn: 'bg-ch-sky/15 border-ch-sky/55 border-b-ch-sky-deep hover:bg-ch-sky/20',
    iconBox: 'bg-ch-sky text-ch-sky-ink',
    title: 'text-ch-ink',
    subtitle: 'text-ch-muted',
    arrow: 'text-ch-sky',
  },
  surface: {
    btn: 'bg-ch-inset border-ch-border border-b-ch-border-strong hover:bg-ch-raised/70',
    iconBox: 'bg-ch-raised text-ch-ink border border-ch-border',
    title: 'text-ch-ink',
    subtitle: 'text-ch-muted',
    arrow: 'text-ch-muted',
  },
};

export function ActionRow(props: ActionRowProps) {
  const s = () => ACTION_ROW_STYLES[props.tone ?? 'surface'];
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      class={`ch-btn-3d w-full flex items-center gap-3 p-3 rounded-2xl border-[1.5px] border-b-[3px] active:border-b-[2px] text-left transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${s().btn}`}
    >
      <div
        class={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 font-bold ${s().iconBox}`}
      >
        {props.icon}
      </div>
      <div class="flex-1 min-w-0">
        <div class={`font-display font-extrabold text-sm leading-tight ${s().title}`}>
          {props.title}
        </div>
        <Show when={props.subtitle}>
          <div class={`text-xs mt-0.5 leading-snug ${s().subtitle}`}>{props.subtitle}</div>
        </Show>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <Show when={props.badge}>
          <span class={`font-score text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-ch-surface/80 border border-ch-border ${s().arrow}`}>
            {props.badge}
          </span>
        </Show>
        <span class={`font-extrabold text-base ${s().arrow}`}>→</span>
      </div>
    </button>
  );
}
