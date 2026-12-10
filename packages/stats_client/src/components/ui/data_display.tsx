import { Show, type JSX } from 'solid-js';
import { PlayerAvatar } from './golf';

export interface StatTileProps {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'default' | 'gold' | 'turf' | 'coral' | 'sky' | 'azalea';
  icon?: JSX.Element;
  class?: string;
}

const VALUE_TONE = {
  default: 'text-ch-ink',
  gold: 'text-ch-gold',
  turf: 'text-ch-turf',
  coral: 'text-ch-coral',
  sky: 'text-ch-sky',
  azalea: 'text-ch-azalea',
};

export function StatTile(props: StatTileProps) {
  return (
    <div
      class={`rounded-2xl bg-ch-surface border-[1.5px] border-ch-border p-3.5 flex flex-col justify-between gap-1 ${props.class ?? ''}`}
    >
      <div class="flex items-center justify-between gap-1">
        <span class="text-[10px] font-black uppercase tracking-wider text-ch-muted">
          {props.label}
        </span>
        <Show when={props.icon}>
          <span class="text-sm">{props.icon}</span>
        </Show>
      </div>
      <div class={`font-score text-2xl font-extrabold leading-tight ${VALUE_TONE[props.tone ?? 'default']}`}>
        {props.value}
      </div>
      <Show when={props.subtext}>
        <div class="text-[11px] text-ch-subtle">{props.subtext}</div>
      </Show>
    </div>
  );
}

export function ProgressBar(props: {
  pct: number;
  tone?: 'turf' | 'gold' | 'coral' | 'sky' | 'azalea';
  height?: number;
}) {
  const fill = () => {
    switch (props.tone) {
      case 'gold':
        return 'bg-ch-gold';
      case 'coral':
        return 'bg-ch-coral';
      case 'sky':
        return 'bg-ch-sky';
      case 'azalea':
        return 'bg-ch-azalea';
      default:
        return 'bg-ch-turf';
    }
  };
  return (
    <div
      class="w-full bg-ch-inset rounded-full overflow-hidden border border-ch-border/60"
      style={{ height: `${props.height ?? 9}px` }}
    >
      <div
        class={`h-full rounded-full transition-all duration-500 ${fill()}`}
        style={{ width: `${Math.min(100, Math.max(0, props.pct))}%` }}
      />
    </div>
  );
}

export interface LeaderboardRowProps {
  rank: number;
  name: string;
  subtitle?: string;
  valueText: string;
  numericValue?: number;
  badge?: string;
  extraRight?: JSX.Element;
}

export function LeaderboardRow(props: LeaderboardRowProps) {
  const medal = () => {
    if (props.rank === 1 && (props.numericValue ?? 1) > 0) return '🏆';
    if (props.rank === 2 && (props.numericValue ?? 0) > 0) return '🥈';
    if (props.rank === 3 && (props.numericValue ?? 0) > 0) return '🥉';
    return `#${props.rank}`;
  };

  const valColor = () => {
    if (props.numericValue === undefined) return 'text-ch-ink';
    if (props.numericValue > 0.004) return 'text-ch-turf';
    if (props.numericValue < -0.004) return 'text-ch-coral';
    return 'text-ch-muted';
  };

  return (
    <div class="flex items-center justify-between gap-2.5 p-3 rounded-2xl bg-ch-inset border-[1.5px] border-ch-border/80">
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="w-7 text-center font-score font-extrabold text-sm text-ch-muted shrink-0">
          {medal()}
        </span>
        <PlayerAvatar name={props.name} size="sm" badge={props.badge} />
        <div class="min-w-0">
          <div class="font-display font-bold text-sm text-ch-ink truncate">{props.name}</div>
          <Show when={props.subtitle}>
            <div class="text-[11px] text-ch-muted truncate">{props.subtitle}</div>
          </Show>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        {props.extraRight}
        <span class={`font-score font-extrabold text-base sm:text-lg ${valColor()}`}>
          {props.valueText}
        </span>
      </div>
    </div>
  );
}

export function AwardCard(props: {
  emoji: string;
  title: string;
  playerName: string;
  subtitle: string;
}) {
  return (
    <div class="rounded-2xl bg-ch-surface border-[1.5px] border-ch-gold/35 p-3.5 space-y-1 relative overflow-hidden">
      <div class="absolute -right-2 -top-2 text-4xl opacity-10 pointer-events-none select-none">
        {props.emoji}
      </div>
      <div class="text-2xl leading-none">{props.emoji}</div>
      <div class="text-[10px] font-black uppercase tracking-widest text-ch-gold pt-0.5">
        {props.title}
      </div>
      <div class="font-display font-extrabold text-sm text-ch-ink truncate">{props.playerName}</div>
      <div class="text-[11px] text-ch-muted leading-snug">{props.subtitle}</div>
    </div>
  );
}
