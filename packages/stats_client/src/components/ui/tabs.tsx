import { For, type JSX } from 'solid-js';

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
  icon?: JSX.Element;
  badge?: string | number;
}

export interface SegmentedTabsProps<T extends string> {
  options: SegmentedTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  tone?: 'gold' | 'turf' | 'azalea' | 'surface';
  size?: 'sm' | 'md';
  class?: string;
}

const ACTIVE_TAB: Record<NonNullable<SegmentedTabsProps<string>['tone']>, string> = {
  gold: 'bg-ch-gold text-ch-gold-ink shadow-sm',
  turf: 'bg-ch-turf text-ch-turf-ink shadow-sm',
  azalea: 'bg-ch-azalea text-ch-azalea-ink shadow-sm',
  surface: 'bg-ch-raised text-ch-ink border border-ch-border-strong shadow-sm',
};

export function SegmentedTabs<T extends string>(props: SegmentedTabsProps<T>) {
  const pad = () => (props.size === 'sm' ? 'py-1.5 px-2 text-[11px]' : 'py-2 px-3 text-xs');
  return (
    <div
      class={`grid gap-1 p-1 rounded-2xl bg-ch-inset border-[1.5px] border-ch-border ${props.class ?? ''}`}
      style={{ 'grid-template-columns': `repeat(${props.options.length}, minmax(0, 1fr))` }}
    >
      <For each={props.options}>
        {(opt) => {
          const active = () => props.value === opt.value;
          return (
            <button
              type="button"
              onClick={() => props.onChange(opt.value)}
              class={`${pad()} rounded-xl font-display font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                active()
                  ? ACTIVE_TAB[props.tone ?? 'gold']
                  : 'text-ch-muted hover:text-ch-ink'
              }`}
            >
              {opt.icon}
              <span class="truncate">{opt.label}</span>
              {opt.badge !== undefined && (
                <span class="font-score text-[10px] opacity-80">({opt.badge})</span>
              )}
            </button>
          );
        }}
      </For>
    </div>
  );
}

export interface StepIndicatorProps {
  total: number;
  current: number; // 1-based
  labels?: string[];
  onStepClick?: (step: number) => void;
}

export function StepIndicator(props: StepIndicatorProps) {
  return (
    <div class="flex items-center gap-2">
      <For each={Array.from({ length: props.total }, (_, i) => i + 1)}>
        {(step) => {
          const done = () => step < props.current;
          const active = () => step === props.current;
          return (
            <button
              type="button"
              disabled={!props.onStepClick}
              onClick={() => props.onStepClick?.(step)}
              class={`flex-1 flex flex-col gap-1 text-left ${props.onStepClick ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div
                class={`h-2 rounded-full transition-all ${
                  active()
                    ? 'bg-ch-gold shadow-[0_0_10px_rgb(var(--ch-gold)/0.5)]'
                    : done()
                      ? 'bg-ch-turf'
                      : 'bg-ch-raised'
                }`}
              />
              {props.labels?.[step - 1] && (
                <span
                  class={`text-[10px] font-bold uppercase tracking-wider ${
                    active() ? 'text-ch-gold' : done() ? 'text-ch-turf' : 'text-ch-subtle'
                  }`}
                >
                  {step}. {props.labels[step - 1]}
                </span>
              )}
            </button>
          );
        }}
      </For>
    </div>
  );
}
