import { Show, type JSX } from 'solid-js';

export type BadgeTone =
  | 'gold'
  | 'turf'
  | 'coral'
  | 'azalea'
  | 'sky'
  | 'violet'
  | 'muted'
  | 'surface';

const BADGE_CLASSES: Record<BadgeTone, string> = {
  gold: 'bg-ch-gold/15 text-ch-gold border-ch-gold/30',
  turf: 'bg-ch-turf/15 text-ch-turf border-ch-turf/30',
  coral: 'bg-ch-coral/15 text-ch-coral border-ch-coral/35',
  azalea: 'bg-ch-azalea/15 text-ch-azalea border-ch-azalea/35',
  sky: 'bg-ch-sky/15 text-ch-sky border-ch-sky/30',
  violet: 'bg-ch-violet/15 text-ch-violet border-ch-violet/30',
  muted: 'bg-ch-raised text-ch-muted border-ch-border',
  surface: 'bg-ch-inset text-ch-ink border-ch-border',
};

const SIZE_CLASSES = {
  xs: 'px-2 py-0.5 text-[10px]',
  sm: 'px-2.5 py-0.5 text-[11px]',
  md: 'px-3 py-1 text-xs',
};

export interface BadgeProps {
  tone?: BadgeTone;
  size?: 'xs' | 'sm' | 'md';
  mono?: boolean;
  class?: string;
  children?: JSX.Element;
}

export function Badge(props: BadgeProps) {
  return (
    <span
      class={`inline-flex items-center gap-1 rounded-full border font-bold tracking-wide ${
        BADGE_CLASSES[props.tone ?? 'muted']
      } ${SIZE_CLASSES[props.size ?? 'sm']} ${props.mono ? 'font-score' : ''} ${props.class ?? ''}`}
    >
      {props.children}
    </span>
  );
}

export function LivePill(props: { label?: string; active?: boolean; tone?: 'gold' | 'turf' | 'coral' }) {
  const tone = () => props.tone ?? 'turf';
  const dotClass = () =>
    tone() === 'gold' ? 'bg-ch-gold' : tone() === 'coral' ? 'bg-ch-coral' : 'bg-ch-turf';

  return (
    <Badge tone={props.active === false ? 'muted' : tone()} size="xs">
      <Show when={props.active !== false}>
        <span class={`w-1.5 h-1.5 rounded-full ${dotClass()} animate-ping`} />
      </Show>
      <span class="uppercase tracking-wider">{props.label ?? 'Live'}</span>
    </Badge>
  );
}

const TEAM_BADGE_COLORS: Record<string, string> = {
  A: 'bg-ch-turf/20 text-ch-turf border-ch-turf/40',
  B: 'bg-ch-sky/20 text-ch-sky border-ch-sky/40',
  C: 'bg-ch-gold/20 text-ch-gold border-ch-gold/45',
  D: 'bg-ch-azalea/20 text-ch-azalea border-ch-azalea/40',
};

export function TeamBadge(props: { teamId?: string | null; onClick?: () => void; size?: 'sm' | 'md' }) {
  const label = () => props.teamId || '—';
  const colorCls = () =>
    props.teamId && TEAM_BADGE_COLORS[props.teamId]
      ? TEAM_BADGE_COLORS[props.teamId]
      : 'bg-ch-raised text-ch-muted border-ch-border';
  const sz = () => (props.size === 'md' ? 'w-8 h-8 text-xs rounded-xl' : 'w-5 h-5 text-[10px] rounded-md');
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={!props.onClick}
      class={`${sz()} font-display font-black inline-flex items-center justify-center border shrink-0 transition-transform ${
        props.onClick ? 'cursor-pointer active:scale-90' : 'cursor-default'
      } ${colorCls()}`}
      title={props.onClick ? 'Tap to change team' : props.teamId ? `Team ${props.teamId}` : 'Individual'}
    >
      {label()}
    </button>
  );
}
