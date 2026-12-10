import type { Component, Accessor, Setter } from 'solid-js';
import { Card, Chip, SectionHeader } from '~/components/ui';

interface FairwayInputProps {
  status: Accessor<'hit' | 'left' | 'right' | null>;
  setStatus: Setter<'hit' | 'left' | 'right' | null>;
}

export const FairwayInput: Component<FairwayInputProps> = (props) => {
  return (
    <Card padding="md" class="space-y-3">
      <SectionHeader title="Fairway" />
      <div class="grid grid-cols-3 gap-2">
        <Chip
          active={props.status() === 'left'}
          tone="gold"
          size="md"
          class="justify-center py-2.5"
          onClick={() => props.setStatus('left')}
        >
          ← Left
        </Chip>
        <Chip
          active={props.status() === 'hit'}
          tone="turf"
          size="md"
          class="justify-center py-2.5"
          onClick={() => props.setStatus('hit')}
        >
          ✓ Hit
        </Chip>
        <Chip
          active={props.status() === 'right'}
          tone="gold"
          size="md"
          class="justify-center py-2.5"
          onClick={() => props.setStatus('right')}
        >
          Right →
        </Chip>
      </div>
    </Card>
  );
};
