import type { Component, Accessor, Setter } from 'solid-js';
import { Card, Stepper } from '~/components/ui';

interface PenaltyDropsProps {
  penaltyDrops: Accessor<number>;
  setPenaltyDrops: Setter<number>;
}

export const PenaltyDrops: Component<PenaltyDropsProps> = (props) => {
  return (
    <Card
      tone={props.penaltyDrops() > 0 ? 'coral' : 'default'}
      padding="md"
      class="flex flex-col items-center justify-center py-5 gap-3"
    >
      <span class="text-[10px] font-black uppercase tracking-widest text-ch-muted">
        Penalty Drops {props.penaltyDrops() > 0 ? '🌊' : ''}
      </span>
      <Stepper
        value={props.penaltyDrops()}
        min={0}
        max={10}
        size="md"
        valueClass={props.penaltyDrops() > 0 ? 'text-ch-coral' : 'text-ch-ink'}
        onChange={(v) => props.setPenaltyDrops(v)}
      />
    </Card>
  );
};
