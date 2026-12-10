import type { Component, Accessor, Setter } from 'solid-js';
import { Card, Chip, SectionHeader } from '~/components/ui';

interface RecoveryInputProps {
  fairwayBunker: Accessor<boolean>;
  setFairwayBunker: Setter<boolean>;
  greensideBunker: Accessor<boolean>;
  setGreensideBunker: Setter<boolean>;
}

export const RecoveryInput: Component<RecoveryInputProps> = (props) => {
  return (
    <Card padding="md" class="space-y-3">
      <SectionHeader title="Recovery & Bunkers" />
      <div class="grid grid-cols-2 gap-2.5">
        <Chip
          active={props.fairwayBunker()}
          tone="gold"
          size="md"
          class="justify-center py-3"
          onClick={() => props.setFairwayBunker(!props.fairwayBunker())}
        >
          🏖️ Fairway Bunker
        </Chip>
        <Chip
          active={props.greensideBunker()}
          tone="gold"
          size="md"
          class="justify-center py-3"
          onClick={() => props.setGreensideBunker(!props.greensideBunker())}
        >
          ⛳ Greenside Bunker
        </Chip>
      </div>
    </Card>
  );
};
