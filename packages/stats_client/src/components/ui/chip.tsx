import { Show, type JSX } from 'solid-js';

export type ChipTone = 'gold' | 'turf' | 'coral' | 'azalea' | 'sky' | 'violet';

const ACTIVE_CHIP: Record<ChipTone, string> = {
  gold: 'bg-ch-gold text-ch-gold-ink border-ch-gold-deep border-b-[3px]',
  turf: 'bg-ch-turf text-ch-turf-ink border-ch-turf-deep border-b-[3px]',
  coral: 'bg-ch-coral text-ch-coral-ink border-ch-coral-deep border-b-[3px]',
  azalea: 'bg-ch-azalea text-ch-azalea-ink border-ch-azalea-deep border-b-[3px]',
  sky: 'bg-ch-sky text-ch-sky-ink border-ch-sky-deep border-b-[3px]',
  violet: 'bg-ch-violet text-ch-violet-ink border-ch-violet-deep border-b-[3px]',
};

export interface ChipProps {
  active?: boolean;
  tone?: ChipTone;
  size?: 'xs' | 'sm' | 'md';
  onClick?: () => void;
  disabled?: boolean;
  class?: string;
  children?: JSX.Element;
}

export function Chip(props: ChipProps) {
  const sz = () =>
    props.size === 'xs'
      ? 'px-2.5 py-1 text-[11px] rounded-xl'
      : props.size === 'md'
        ? 'px-3.5 py-2 text-xs rounded-2xl'
        : 'px-3 py-1.5 text-xs rounded-xl';

  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      class={`ch-btn-3d inline-flex items-center gap-1.5 font-bold border-[1.5px] shrink-0 select-none cursor-pointer disabled:opacity-40 ${sz()} ${
        props.active
          ? ACTIVE_CHIP[props.tone ?? 'gold']
          : 'bg-ch-raised/80 text-ch-muted border-ch-border hover:text-ch-ink hover:border-ch-border-strong'
      } ${props.class ?? ''}`}
    >
      {props.children}
    </button>
  );
}

export interface StepperProps {
  value: number | undefined;
  displayValue?: string | number;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  onChange: (next: number) => void;
  valueClass?: string;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

export function Stepper(props: StepperProps) {
  const step = () => props.step ?? 1;
  const min = () => props.min ?? 0;
  const max = () => props.max ?? 99;
  const fallback = () => props.defaultValue ?? min();

  const btnSize = () =>
    props.size === 'lg'
      ? 'w-12 h-12 text-2xl rounded-2xl'
      : props.size === 'sm'
        ? 'w-8 h-8 text-base rounded-lg'
        : 'w-9 h-9 text-lg rounded-xl';

  const valSize = () =>
    props.size === 'lg'
      ? 'w-14 text-3xl'
      : props.size === 'sm'
        ? 'w-8 text-base'
        : 'w-10 text-xl';

  const dec = () => {
    const base = props.value !== undefined ? props.value : fallback() + step();
    props.onChange(Math.max(min(), base - step()));
  };

  const inc = () => {
    const base = props.value !== undefined ? props.value : fallback() - step();
    props.onChange(Math.min(max(), base + step()));
  };

  return (
    <div class="inline-flex flex-col items-center gap-1">
      <Show when={props.label}>
        <span class="text-[10px] font-bold uppercase tracking-wider text-ch-muted">
          {props.label}
        </span>
      </Show>
      <div class="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={dec}
          disabled={props.value !== undefined && props.value <= min()}
          class={`ch-btn-3d ${btnSize()} bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] text-ch-ink font-black flex items-center justify-center hover:border-ch-border-strong disabled:opacity-35`}
          aria-label="Decrease"
        >
          −
        </button>

        <button
          type="button"
          onClick={() => props.value === undefined && props.onChange(fallback())}
          class={`${valSize()} font-score font-extrabold text-center leading-none ${
            props.valueClass ?? 'text-ch-ink'
          }`}
        >
          {props.displayValue !== undefined
            ? props.displayValue
            : props.value !== undefined
              ? props.value
              : '·'}
        </button>

        <button
          type="button"
          onClick={inc}
          disabled={props.value !== undefined && props.value >= max()}
          class={`ch-btn-3d ${btnSize()} bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] text-ch-ink font-black flex items-center justify-center hover:border-ch-border-strong disabled:opacity-35`}
          aria-label="Increase"
        >
          +
        </button>
      </div>
    </div>
  );
}
