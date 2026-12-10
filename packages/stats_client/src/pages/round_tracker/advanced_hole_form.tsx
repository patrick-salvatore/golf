/**
 * AdvancedHoleForm — shot-by-shot stat-entry form.
 *
 * Records every stroke with club, starting distance/lie, and ending
 * distance/lie. From this the server derives all aggregate fields and
 * computes all four Strokes Gained categories (OTT, APP, ARG, Putting)
 * plus per-club usage stats.
 */

import type { Accessor } from 'solid-js';
import { ShotByShot, type ShotData } from '~/components/shot_by_shot';
import type { Club } from '~/lib/db';

export interface AdvancedHoleFormProps {
  shots: Accessor<ShotData[]>;
  setShots: (shots: ShotData[]) => void;
  par: Accessor<number>;
  score: Accessor<number>;
  clubs: Club[];
}

export function AdvancedHoleForm(props: AdvancedHoleFormProps) {
  return (
    <div class="bg-slate-800/40 rounded-2xl border border-white/5 p-4">
      <ShotByShot
        shots={props.shots}
        setShots={props.setShots}
        par={props.par}
        score={props.score}
        clubs={props.clubs}
      />
    </div>
  );
}
