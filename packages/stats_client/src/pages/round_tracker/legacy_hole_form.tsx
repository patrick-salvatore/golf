/**
 * LegacyHoleForm — the default stat-entry form.
 *
 * Captures per-hole aggregate stats: fairway hit/miss, GIR direction,
 * proximity to hole, bunker flags, chips, and putts.
 * Supports SG:Putting via proximity_to_hole + putts.
 */

import { Show } from 'solid-js';
import type { Accessor, Setter } from 'solid-js';
import { ApproachInput } from '~/components/approach_input';
import { ChipsInput } from '~/components/chip_input';
import { FairwayInput } from '~/components/fairway_input';
import { PuttInput } from '~/components/putt_input';
import { RecoveryInput } from '~/components/recovery_input';
import type { FairwayStatus, GIRStatus } from '~/lib/db';

export interface LegacyHoleFormProps {
  par: Accessor<number>;

  fairwayStatus: Accessor<FairwayStatus | null>;
  setFairwayStatus: Setter<FairwayStatus | null>;

  girStatus: Accessor<GIRStatus | null>;
  setGirStatus: Setter<GIRStatus | null>;

  proximity: Accessor<number>;
  setProximity: Setter<number>;

  fairwayBunker: Accessor<boolean>;
  setFairwayBunker: Setter<boolean>;

  greensideBunker: Accessor<boolean>;
  setGreensideBunker: Setter<boolean>;

  chips: Accessor<number>;
  setChips: Setter<number>;

  putts: Accessor<number>;
  setPutts: Setter<number>;
}

export function LegacyHoleForm(props: LegacyHoleFormProps) {
  return (
    <div class="space-y-6">
      {/* Fairway — only on par 4 and 5 */}
      <Show when={props.par() > 3}>
        <FairwayInput
          status={props.fairwayStatus}
          setStatus={props.setFairwayStatus}
        />
      </Show>

      {/* Approach / GIR + proximity slider */}
      <ApproachInput
        girStatus={props.girStatus}
        setGirStatus={props.setGirStatus}
        proximity={props.proximity}
        setProximity={props.setProximity}
      />

      {/* Fairway bunker / greenside bunker toggles */}
      <RecoveryInput
        fairwayBunker={props.fairwayBunker}
        setFairwayBunker={props.setFairwayBunker}
        greensideBunker={props.greensideBunker}
        setGreensideBunker={props.setGreensideBunker}
      />

      {/* Chips + Putts side by side */}
      <div class="grid grid-cols-2 gap-4">
        <ChipsInput chips={props.chips} setChips={props.setChips} />
        <PuttInput putts={props.putts} setPutts={props.setPutts} />
      </div>
    </div>
  );
}
