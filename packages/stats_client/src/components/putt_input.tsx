import type { Component, Accessor, Setter } from 'solid-js';
import { Card, Stepper } from '~/components/ui';

interface PuttInputProps {
  putts: Accessor<number>;
  setPutts: Setter<number>;
}

export const PuttInput: Component<PuttInputProps> = (props) => {
  return (
    <Card
      tone={props.putts() >= 3 ? 'coral' : 'default'}
      padding="md"
      class="flex flex-col items-center justify-center py-5 gap-3"
    >
      <span class="text-[10px] font-black uppercase tracking-widest text-ch-muted">
        Putts {props.putts() >= 3 ? '🐍' : ''}
      </span>
      <Stepper
        value={props.putts()}
        min={0}
        max={10}
        size="md"
        valueClass={props.putts() >= 3 ? 'text-ch-coral' : 'text-ch-ink'}
        onChange={(v) => props.setPutts(v)}
      />
    </Card>
  );
};
