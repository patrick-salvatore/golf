import { createSignal, For } from 'solid-js';
import { Button, Chip, Input, Modal } from '~/components/ui';

const QUICK_REASONS = [
  'Rainout / Weather',
  'Wrong setup',
  'Player withdrew',
  'Scoring mistake',
];

export interface VoidModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}

export default function VoidModal(props: VoidModalProps) {
  const [reason, setReason] = createSignal('');
  const [submitting, setSubmitting] = createSignal(false);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await props.onConfirm(reason().trim());
      setReason('');
      props.onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      tone="coral"
      eyebrow="Admin Action · Clears Slate to $0"
      title={props.title}
    >
      <p class="text-xs text-ch-muted leading-relaxed">{props.description}</p>

      <div class="space-y-2">
        <div class="text-[10px] font-black uppercase tracking-wider text-ch-muted">
          Reason (optional — logged for everyone)
        </div>
        <div class="flex flex-wrap gap-1.5">
          <For each={QUICK_REASONS}>
            {(r) => (
              <Chip
                size="xs"
                tone="coral"
                active={reason() === r}
                onClick={() => setReason(reason() === r ? '' : r)}
              >
                {r}
              </Chip>
            )}
          </For>
        </div>
        <Input
          value={reason()}
          onInput={(e) => setReason(e.currentTarget.value)}
          placeholder="Or type a custom reason..."
        />
      </div>

      <div class="grid grid-cols-2 gap-2 pt-1">
        <Button variant="surface" size="sm" onClick={props.onClose}>
          Keep Active
        </Button>
        <Button
          variant="coral"
          size="sm"
          loading={submitting()}
          onClick={handleConfirm}
        >
          {props.confirmLabel ?? '🚫 Void & Clear Slate'}
        </Button>
      </div>
    </Modal>
  );
}
