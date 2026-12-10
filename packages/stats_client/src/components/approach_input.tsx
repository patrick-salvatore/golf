import type { Component, Accessor, Setter } from 'solid-js';
import { Show } from 'solid-js';
import type { GIRStatus } from '~/lib/db';
import { Card, Chip, SectionHeader } from '~/components/ui';

interface ApproachInputProps {
  girStatus: Accessor<GIRStatus | null>;
  setGirStatus: Setter<GIRStatus | null>;
  proximity: Accessor<number>;
  setProximity: Setter<number>;
}

export const ApproachInput: Component<ApproachInputProps> = (props) => {
  return (
    <Card padding="md" class="space-y-5">
      <SectionHeader title="Approach (GIR)" tone="turf" />

      {/* Tactile Arcade D-Pad */}
      <div class="flex flex-col items-center gap-2">
        <Chip
          active={props.girStatus() === 'long'}
          tone="gold"
          class="w-24 h-11 justify-center"
          onClick={() => props.setGirStatus('long')}
        >
          ↑ Long
        </Chip>

        <div class="flex gap-2 items-center">
          <Chip
            active={props.girStatus() === 'left'}
            tone="gold"
            class="w-22 h-14 justify-center"
            onClick={() => props.setGirStatus('left')}
          >
            ← Left
          </Chip>
          <Chip
            active={props.girStatus() === 'hit'}
            tone="turf"
            class="w-28 h-14 justify-center font-display text-sm"
            onClick={() => props.setGirStatus('hit')}
          >
            🎯 On Green
          </Chip>
          <Chip
            active={props.girStatus() === 'right'}
            tone="gold"
            class="w-22 h-14 justify-center"
            onClick={() => props.setGirStatus('right')}
          >
            Right →
          </Chip>
        </div>

        <Chip
          active={props.girStatus() === 'short'}
          tone="gold"
          class="w-24 h-11 justify-center"
          onClick={() => props.setGirStatus('short')}
        >
          ↓ Short
        </Chip>
      </div>

      {/* Proximity Slider */}
      <Show when={props.girStatus() === 'hit'}>
        <div class="pt-4 border-t border-ch-border space-y-2 animate-ch-pop">
          <div class="flex justify-between items-center">
            <span class="text-xs font-black uppercase tracking-widest text-ch-turf">
              Proximity
            </span>
            <span class="font-score text-xl font-extrabold text-ch-ink">
              {props.proximity() === 45 ? '45+' : props.proximity()}{' '}
              <span class="text-xs text-ch-muted font-sans font-semibold">ft</span>
            </span>
          </div>
          <input
            type="range"
            min="1"
            max="45"
            value={props.proximity()}
            onInput={(e) => props.setProximity(parseInt(e.currentTarget.value))}
            class="w-full h-2.5 bg-ch-inset rounded-lg appearance-none cursor-pointer accent-ch-turf"
          />
          <div class="flex justify-between text-[10px] font-score text-ch-muted">
            <span>1ft</span>
            <span>15ft</span>
            <span>30ft</span>
            <span>45+ft</span>
          </div>
        </div>
      </Show>
    </Card>
  );
};
