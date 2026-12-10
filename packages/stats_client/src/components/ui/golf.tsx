import { For, Show } from 'solid-js';

/**
 * Tactile 1-tap Par Selector (Par 3 | Par 4 | Par 5) shared across
 * Money Games and Golf Stats hole screens.
 */
export function ParSelector(props: {
  value: number;
  onChange: (par: number) => void;
  size?: 'sm' | 'md';
  showLabel?: boolean;
}) {
  const pad = () =>
    props.size === 'md' ? 'px-3.5 py-2 text-sm' : 'px-2.5 py-1 text-xs';

  return (
    <div class="inline-flex items-center gap-1 p-0.5 rounded-xl bg-ch-inset border-[1.5px] border-ch-border">
      <Show when={props.showLabel !== false}>
        <span class="text-[10px] font-black uppercase tracking-wider text-ch-muted pl-2 pr-1">
          Par
        </span>
      </Show>
      <For each={[3, 4, 5]}>
        {(p) => {
          const active = () => props.value === p;
          return (
            <button
              type="button"
              onClick={() => props.onChange(p)}
              class={`ch-btn-3d ${pad()} rounded-lg font-score font-extrabold transition-all cursor-pointer ${
                active()
                  ? 'bg-ch-turf text-ch-turf-ink border border-ch-turf-deep shadow-sm'
                  : 'text-ch-muted hover:text-ch-ink'
              }`}
              aria-pressed={active()}
              aria-label={`Par ${p}`}
            >
              {p}
            </button>
          );
        }}
      </For>
    </div>
  );
}

/**
 * Authentic Golf Scorecard Notation Badge:
 * - Eagle or better (<= -2): Double circle in Trophy Gold
 * - Birdie (-1): Single circle in Fairway Mint
 * - Par (0): Clean crisp numeral
 * - Bogey (+1): Single square in Gold/Orange
 * - Double+ (>= +2): Double square in Flagstick Coral
 */
export function ScoreGlyph(props: {
  score: number | undefined | null;
  par: number;
  size?: 'sm' | 'md' | 'lg';
}) {
  const diff = () =>
    props.score !== undefined && props.score !== null ? props.score - props.par : null;

  const boxSize = () =>
    props.size === 'lg'
      ? 'w-11 h-11 text-xl'
      : props.size === 'sm'
        ? 'w-7 h-7 text-xs'
        : 'w-9 h-9 text-base';

  const glyphData = () => {
    const d = diff();
    return d !== null ? { score: props.score!, d } : undefined;
  };

  return (
    <Show
      when={glyphData()}
      fallback={
        <span class={`${boxSize()} inline-flex items-center justify-center font-score font-bold text-ch-subtle`}>
          —
        </span>
      }
    >
      {(data) => {
        const d = data().d;
        const score = data().score;
        if (d <= -2) {
          // Eagle or better: double circle gold
          return (
            <span
              class={`${boxSize()} relative inline-flex items-center justify-center rounded-full border-2 border-ch-gold bg-ch-gold/20 text-ch-gold font-score font-extrabold`}
              title="Eagle or better"
            >
              <span class="absolute inset-[2px] rounded-full border border-ch-gold/80 pointer-events-none" />
              {score}
            </span>
          );
        }
        if (d === -1) {
          // Birdie: circle mint
          return (
            <span
              class={`${boxSize()} inline-flex items-center justify-center rounded-full border-2 border-ch-turf bg-ch-turf/15 text-ch-turf font-score font-extrabold`}
              title="Birdie"
            >
              {score}
            </span>
          );
        }
        if (d === 0) {
          // Par: clean numeral
          return (
            <span
              class={`${boxSize()} inline-flex items-center justify-center text-ch-ink font-score font-extrabold`}
              title="Par"
            >
              {score}
            </span>
          );
        }
        if (d === 1) {
          // Bogey: single square
          return (
            <span
              class={`${boxSize()} inline-flex items-center justify-center rounded-md border-2 border-ch-gold/75 bg-ch-gold/10 text-ch-gold font-score font-extrabold`}
              title="Bogey"
            >
              {score}
            </span>
          );
        }
        // Double bogey or worse: double square coral
        return (
          <span
            class={`${boxSize()} relative inline-flex items-center justify-center rounded-md border-2 border-ch-coral bg-ch-coral/15 text-ch-coral font-score font-extrabold`}
            title="Double Bogey+"
          >
            <span class="absolute inset-[2px] rounded-[3px] border border-ch-coral/75 pointer-events-none" />
            {score}
          </span>
        );
      }}
    </Show>
  );
}

/**
 * Deterministic Golfer Medallion Avatar using golf-inspired palette.
 */
const AVATAR_PALETTES = [
  'bg-ch-turf/20 text-ch-turf border-ch-turf/45',
  'bg-ch-gold/20 text-ch-gold border-ch-gold/45',
  'bg-ch-sky/20 text-ch-sky border-ch-sky/45',
  'bg-ch-azalea/20 text-ch-azalea border-ch-azalea/45',
  'bg-ch-coral/20 text-ch-coral border-ch-coral/45',
  'bg-ch-violet/20 text-ch-violet border-ch-violet/45',
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function PlayerAvatar(props: {
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  badge?: string; // e.g. '👑' or '🐍'
  class?: string;
}) {
  const sz = () =>
    props.size === 'lg'
      ? 'w-12 h-12 text-base'
      : props.size === 'md'
        ? 'w-10 h-10 text-sm'
        : props.size === 'xs'
          ? 'w-6 h-6 text-[10px]'
          : 'w-8 h-8 text-xs';

  const palette = () => AVATAR_PALETTES[hashName(props.name) % AVATAR_PALETTES.length];

  return (
    <div class={`relative inline-flex shrink-0 ${props.class ?? ''}`}>
      <div
        class={`${sz()} rounded-full border-[1.5px] font-display font-extrabold flex items-center justify-center select-none ${palette()}`}
      >
        {getInitials(props.name)}
      </div>
      <Show when={props.badge}>
        <span class="absolute -top-1 -right-1 text-xs leading-none drop-shadow">
          {props.badge}
        </span>
      </Show>
    </div>
  );
}

export interface HolePillStripProps {
  totalHoles: number;
  currentHole: number;
  scoredHoles: Set<number> | number[];
  onSelect: (holeNumber: number) => void;
}

export function HolePillStrip(props: HolePillStripProps) {
  const isScored = (h: number) =>
    Array.isArray(props.scoredHoles)
      ? props.scoredHoles.includes(h)
      : props.scoredHoles.has(h);

  return (
    <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
      <For each={Array.from({ length: props.totalHoles }, (_, i) => i + 1)}>
        {(h) => {
          const active = () => props.currentHole === h;
          const scored = () => isScored(h);
          return (
            <button
              type="button"
              onClick={() => props.onSelect(h)}
              class={`ch-btn-3d w-9 h-9 rounded-xl font-score font-extrabold text-xs shrink-0 border-[1.5px] transition-all cursor-pointer ${
                active()
                  ? 'bg-ch-gold text-ch-gold-ink border-ch-gold-deep border-b-[3px] scale-105 shadow-md shadow-black/20'
                  : scored()
                    ? 'bg-ch-turf/20 text-ch-turf border-ch-turf/45'
                    : 'bg-ch-surface text-ch-muted border-ch-border hover:border-ch-border-strong'
              }`}
            >
              {h}
            </button>
          );
        }}
      </For>
    </div>
  );
}
