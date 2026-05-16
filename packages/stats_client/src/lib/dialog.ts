/**
 * Global dialog store — replaces native alert() and confirm().
 *
 * Use showAlert() and showConfirm() from any component or module.
 * The <Dialog /> component in src/components/dialog.tsx renders
 * whatever is in the signal.
 */

import { createSignal } from 'solid-js';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

export type DialogConfig =
  | {
      type: 'alert';
      variant: AlertVariant;
      title?: string;
      message: string;
      confirmLabel?: string;
      onClose?: () => void;
    }
  | {
      type: 'confirm';
      title?: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      destructive?: boolean;
      onConfirm: () => void;
      onCancel?: () => void;
    };

const [_dialog, _setDialog] = createSignal<DialogConfig | null>(null);

/** Reactive accessor — consumed by <Dialog /> */
export const dialogSignal = _dialog;

export function showAlert(
  message: string,
  opts: {
    variant?: AlertVariant;
    title?: string;
    confirmLabel?: string;
    onClose?: () => void;
  } = {},
): void {
  _setDialog({
    type: 'alert',
    variant: opts.variant ?? 'info',
    title: opts.title,
    message,
    confirmLabel: opts.confirmLabel,
    onClose: opts.onClose,
  });
}

export function showConfirm(
  message: string,
  opts: {
    title?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
    onCancel?: () => void;
  },
): void {
  _setDialog({
    type: 'confirm',
    title: opts.title,
    message,
    confirmLabel: opts.confirmLabel,
    cancelLabel: opts.cancelLabel,
    destructive: opts.destructive,
    onConfirm: opts.onConfirm,
    onCancel: opts.onCancel,
  });
}

export function closeDialog(): void {
  _setDialog(null);
}
