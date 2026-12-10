import { A } from '@solidjs/router';
import { Show, splitProps, type JSX } from 'solid-js';

export type ButtonVariant =
  | 'gold'
  | 'turf'
  | 'coral'
  | 'azalea'
  | 'sky'
  | 'violet'
  | 'surface'
  | 'outline'
  | 'ghost';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  gold:
    'bg-ch-gold text-ch-gold-ink border-[1.5px] border-ch-gold-deep border-b-[4px] active:border-b-[2px] hover:brightness-105 shadow-md shadow-black/20',
  turf:
    'bg-ch-turf text-ch-turf-ink border-[1.5px] border-ch-turf-deep border-b-[4px] active:border-b-[2px] hover:brightness-105 shadow-md shadow-black/20',
  coral:
    'bg-ch-coral text-ch-coral-ink border-[1.5px] border-ch-coral-deep border-b-[4px] active:border-b-[2px] hover:brightness-105 shadow-md shadow-black/20',
  azalea:
    'bg-ch-azalea text-ch-azalea-ink border-[1.5px] border-ch-azalea-deep border-b-[4px] active:border-b-[2px] hover:brightness-105 shadow-md shadow-black/20',
  sky:
    'bg-ch-sky text-ch-sky-ink border-[1.5px] border-ch-sky-deep border-b-[4px] active:border-b-[2px] hover:brightness-105 shadow-md shadow-black/20',
  violet:
    'bg-ch-violet text-ch-violet-ink border-[1.5px] border-ch-violet-deep border-b-[4px] active:border-b-[2px] hover:brightness-105 shadow-md shadow-black/20',
  surface:
    'bg-ch-raised text-ch-ink border-[1.5px] border-ch-border border-b-[3px] active:border-b-[2px] hover:border-ch-border-strong',
  outline:
    'bg-transparent text-ch-ink border-[1.5px] border-ch-border hover:bg-ch-raised/60 hover:border-ch-border-strong',
  ghost:
    'bg-transparent text-ch-muted hover:text-ch-ink hover:bg-ch-raised/50',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'px-2.5 py-1.5 text-[11px] rounded-xl gap-1',
  sm: 'px-3.5 py-2 text-xs rounded-xl gap-1.5',
  md: 'px-4 py-2.5 text-sm rounded-2xl gap-2',
  lg: 'px-5 py-3.5 text-base rounded-2xl gap-2',
  icon: 'w-10 h-10 rounded-xl p-0 justify-center',
};

export interface ButtonProps extends JSX.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
  leftIcon?: JSX.Element;
  rightIcon?: JSX.Element;
}

export function Button(props: ButtonProps) {
  const [local, rest] = splitProps(props, [
    'variant',
    'size',
    'fullWidth',
    'loading',
    'leftIcon',
    'rightIcon',
    'class',
    'children',
    'disabled',
    'type',
  ]);

  const cls = () =>
    [
      'ch-btn-3d inline-flex items-center justify-center font-display font-extrabold tracking-tight select-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none',
      VARIANT_CLASSES[local.variant ?? 'gold'],
      SIZE_CLASSES[local.size ?? 'md'],
      local.fullWidth ? 'w-full' : '',
      local.class ?? '',
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <button
      type={local.type ?? 'button'}
      disabled={local.disabled || local.loading}
      class={cls()}
      {...rest}
    >
      <Show when={local.loading}>
        <span class="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin shrink-0" />
      </Show>
      <Show when={!local.loading && local.leftIcon}>{local.leftIcon}</Show>
      <span>{local.children}</span>
      <Show when={!local.loading && local.rightIcon}>{local.rightIcon}</Show>
    </button>
  );
}

export interface ButtonLinkProps {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  leftIcon?: JSX.Element;
  rightIcon?: JSX.Element;
  class?: string;
  children?: JSX.Element;
  title?: string;
}

export function ButtonLink(props: ButtonLinkProps) {
  const cls = () =>
    [
      'ch-btn-3d inline-flex items-center justify-center font-display font-extrabold tracking-tight select-none',
      VARIANT_CLASSES[props.variant ?? 'gold'],
      SIZE_CLASSES[props.size ?? 'md'],
      props.fullWidth ? 'w-full' : '',
      props.class ?? '',
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <A href={props.href} class={cls()} title={props.title}>
      <Show when={props.leftIcon}>{props.leftIcon}</Show>
      <span>{props.children}</span>
      <Show when={props.rightIcon}>{props.rightIcon}</Show>
    </A>
  );
}
