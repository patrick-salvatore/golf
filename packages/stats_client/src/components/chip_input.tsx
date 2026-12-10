import type { Component, Accessor, Setter } from 'solid-js';
import { Card, Stepper } from '~/components/ui';

interface ChipsInputProps {
  chips: Accessor<number>;
  setChips: Setter<number>;
}

export const ChipsInput: Component<ChipsInputProps> = (props) => {
  return (
    <Card padding="md" class="flex flex-col items-center justify-center py-5 gap-3">
      <span class="text-[10px] font-black uppercase tracking-widest text-ch-muted">
        Chips
      </span>
      <Stepper
        value={props.chips()}
        min={0}
        max={10}
        size="md"
        onChange={(v) => props.setChips(v)}
      />
    </Card>
  );
};
