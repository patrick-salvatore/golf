import { Show, splitProps, type JSX } from 'solid-js';

export interface InputProps extends JSX.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helper?: string;
  error?: string;
  mono?: boolean;
}

export function Input(props: InputProps) {
  const [local, rest] = splitProps(props, ['label', 'helper', 'error', 'mono', 'class']);
  return (
    <div class="space-y-1">
      <Show when={local.label}>
        <label class="block text-xs font-bold text-ch-muted">{local.label}</label>
      </Show>
      <input
        class={`input-field text-sm ${local.mono ? 'font-score tracking-wider' : ''} ${
          local.error ? 'border-ch-coral focus:border-ch-coral' : ''
        } ${local.class ?? ''}`}
        {...rest}
      />
      <Show when={local.error}>
        <p class="text-[11px] font-semibold text-ch-coral">{local.error}</p>
      </Show>
      <Show when={!local.error && local.helper}>
        <p class="text-[11px] text-ch-subtle">{local.helper}</p>
      </Show>
    </div>
  );
}

export interface SelectProps extends JSX.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helper?: string;
}

export function Select(props: SelectProps) {
  const [local, rest] = splitProps(props, ['label', 'helper', 'class', 'children']);
  return (
    <div class="space-y-1">
      <Show when={local.label}>
        <label class="block text-xs font-bold text-ch-muted">{local.label}</label>
      </Show>
      <select class={`input-field text-sm ${local.class ?? ''}`} {...rest}>
        {local.children}
      </select>
      <Show when={local.helper}>
        <p class="text-[11px] text-ch-subtle">{local.helper}</p>
      </Show>
    </div>
  );
}

export interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  tone?: 'gold' | 'turf' | 'azalea';
  class?: string;
}

export function ToggleRow(props: ToggleRowProps) {
  const activeBg = () =>
    props.tone === 'turf'
      ? 'bg-ch-turf border-ch-turf-deep'
      : props.tone === 'azalea'
        ? 'bg-ch-azalea border-ch-azalea-deep'
        : 'bg-ch-gold border-ch-gold-deep';

  return (
    <button
      type="button"
      onClick={() => props.onChange(!props.checked)}
      class={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-ch-inset border-[1.5px] border-ch-border hover:border-ch-border-strong text-left transition-colors ${props.class ?? ''}`}
    >
      <div class="min-w-0">
        <div class="text-xs font-bold text-ch-ink">{props.label}</div>
        <Show when={props.description}>
          <div class="text-[11px] text-ch-muted mt-0.5">{props.description}</div>
        </Show>
      </div>
      <div
        class={`w-11 h-6 rounded-full border p-0.5 transition-colors shrink-0 flex items-center ${
          props.checked ? activeBg() : 'bg-ch-raised border-ch-border'
        }`}
      >
        <div
          class={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
            props.checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </div>
    </button>
  );
}
