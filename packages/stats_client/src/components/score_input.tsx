import type { Component, Accessor, Setter } from 'solid-js';
import { Card, ParSelector, ScoreGlyph } from '~/components/ui';

interface ScoreInputProps {
  par: Accessor<number>;
  setPar: Setter<number>;
  score: Accessor<number>;
  setScore: Setter<number>;
}

export const ScoreInput: Component<ScoreInputProps> = (props) => {
  return (
    <div class="grid grid-cols-2 gap-3">
      <Card padding="md" class="flex flex-col items-center justify-center py-5 gap-3">
        <span class="text-[10px] font-black uppercase tracking-widest text-ch-muted">
          Par
        </span>
        <ParSelector
          value={props.par()}
          onChange={(v) => props.setPar(v)}
          size="md"
          showLabel={false}
        />
      </Card>

      <Card tone="turf" padding="md" class="flex flex-col items-center justify-center py-5 gap-3">
        <span class="text-[10px] font-black uppercase tracking-widest text-ch-turf">
          Strokes
        </span>
        <div class="flex items-center gap-2">
          <button
            type="button"
            onClick={() => props.setScore((s) => Math.max(1, s - 1))}
            class="ch-btn-3d w-9 h-9 rounded-xl bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] text-ch-ink font-black text-lg flex items-center justify-center"
          >
            −
          </button>
          <ScoreGlyph score={props.score()} par={props.par()} size="lg" />
          <button
            type="button"
            onClick={() => props.setScore((s) => s + 1)}
            class="ch-btn-3d w-9 h-9 rounded-xl bg-ch-turf border-[1.5px] border-ch-turf-deep border-b-[3px] text-ch-turf-ink font-black text-lg flex items-center justify-center"
          >
            +
          </button>
        </div>
      </Card>
    </div>
  );
};
