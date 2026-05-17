import { createMemo, createEffect, Show } from 'solid-js';
import { ApproachInput } from '~/components/approach_input';
import { ChipsInput } from '~/components/chip_input';
import { ClubSelector } from '~/components/club_selector';
import { FairwayInput } from '~/components/fairway_input';
import { PenaltyDrops } from '~/components/penalty_drops_input';
import { PuttInput } from '~/components/putt_input';
import { RecoveryInput } from '~/components/recovery_input';
import { ScoreInput } from '~/components/score_input';

export const HoleInputForm = (props: any) => {
  // Auto-normalize putts when putter strokes in the club sequence exceed
  // the putts field. "max wins" — the higher value is taken as authoritative.
  createEffect(() => {
    const counts: Record<number, number> = props.holeInput.clubCounts;
    const clubList: () => any[] = props.clubs ?? [];
    const putterCount = Object.entries(counts)
      .filter(([idStr]) => {
        const id = parseInt(idStr, 10);
        const club = clubList().find((c: any) => c.id === id);
        return club?.type?.toLowerCase() === 'putter';
      })
      .reduce((sum, [, n]) => sum + (n as number), 0);

    if (putterCount > 0 && putterCount > props.holeInput.putts) {
      props.setHoleInput('putts', putterCount);
    }
  });

  const currentScore = createMemo(() => {
    const savedTotal = props.round.holes
      .filter((h: any) => h.holeNumber !== props.round.currentHoleNum)
      .reduce((acc: number, h: any) => acc + (h.score - h.par), 0);

    const score = savedTotal + (props.holeInput.score - props.holeInput.par);
    if (score === 0) {
      return 'E';
    } else if (score > 0) {
      return `+${score}`;
    }

    return score;
  });

  return (
    <div class="flex-1 flex flex-col pb-8">
      {/* Header */}
      <div class="bg-slate-900/80 backdrop-blur-md p-4 sticky top-0 z-10 border-b border-white/5">
        <div class="max-w-md mx-auto flex justify-between items-center">
          <div class="flex items-center gap-3">
            {/* End Round button — only shown during active play, not when editing a saved round */}
            <Show when={props.tracker.step === 'playing'}>
              <button
                onClick={props.onEndRound}
                class="w-8 h-8 flex items-center justify-center rounded-full bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-white transition-colors rotate-180"
                title="End Round"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  class="h-4 w-4"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fill-rule="evenodd"
                    d="M3 3a1 1 0 00-1 1v12a1 1 0 102 0V4a1 1 0 00-1-1zm10.293 9.293a1 1 0 001.414 1.414l3-3a1 1 0 000-1.414l-3-3a1 1 0 10-1.414 1.414L14.586 9H7a1 1 0 100 2h7.586l-1.293 1.293z"
                    clip-rule="evenodd"
                  />
                </svg>
              </button>
            </Show>
            <div>
              <h2 class="text-xs font-bold text-emerald-500 uppercase tracking-widest">
                {props.tracker.step === 'edit' ? 'Editing ' : ''}Hole{' '}
                {props.round.currentHoleNum}
              </h2>
              <span class="text-white font-semibold truncate max-w-[200px] block">
                {props.round.courseName}
              </span>
            </div>
          </div>
          <div class="flex items-center gap-3">
            <div class="text-right">
              <span class="text-xs text-slate-400 block">Total</span>
              <span class="font-mono font-bold text-white text-lg">
                {currentScore()}
              </span>
            </div>
            <button
              onClick={props.onOpenScorecard}
              class="w-9 h-9 flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 border border-white/10 transition-colors"
              title="View scorecard"
            >
              {/* Table/grid icon */}
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M3 14h18M10 3v18M14 3v18M3 6a3 3 0 013-3h12a3 3 0 013 3v12a3 3 0 01-3 3H6a3 3 0 01-3-3V6z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-4 max-w-md mx-auto w-full space-y-6">
        <ScoreInput
          par={() => props.holeInput.par}
          setPar={(v) =>
            props.setHoleInput(
              'par',
              typeof v === 'function' ? v(props.holeInput.par) : v,
            )
          }
          score={() => props.holeInput.score}
          setScore={(v) =>
            props.setHoleInput(
              'score',
              typeof v === 'function' ? v(props.holeInput.score) : v,
            )
          }
        />

        <div class="card p-0 overflow-hidden bg-transparent border-none shadow-none">
          <div class="flex justify-between items-baseline mb-2 px-1">
            <label class="text-slate-400 text-xs font-bold uppercase tracking-wider">
              Club Sequence
            </label>
          </div>
          <ClubSelector
            clubs={props.clubs}
            clubCounts={props.holeInput.clubCounts}
            onClubSelect={props.addClubToHole}
            onClubRemove={props.removeClubFromHole}
          />
        </div>

        <Show when={props.holeInput.par > 3}>
          <FairwayInput
            status={() => props.holeInput.fairwayStatus}
            setStatus={(v) =>
              props.setHoleInput(
                'fairwayStatus',
                typeof v === 'function' ? v(props.holeInput.fairwayStatus) : v,
              )
            }
          />
        </Show>

        <PenaltyDrops
          penaltyDrops={() => props.holeInput.penaltyDrops}
          setPenaltyDrops={(v) =>
            props.setHoleInput(
              'penaltyDrops',
              typeof v === 'function' ? v(props.holeInput.penaltyDrops) : v,
            )
          }
        />

        <ApproachInput
          girStatus={() => props.holeInput.girStatus}
          setGirStatus={(v) =>
            props.setHoleInput(
              'girStatus',
              typeof v === 'function' ? v(props.holeInput.girStatus) : v,
            )
          }
          proximity={() => props.holeInput.proximity}
          setProximity={(v) =>
            props.setHoleInput(
              'proximity',
              typeof v === 'function' ? v(props.holeInput.proximity) : v,
            )
          }
        />

        <RecoveryInput
          fairwayBunker={() => props.holeInput.fairwayBunker}
          setFairwayBunker={(v) =>
            props.setHoleInput(
              'fairwayBunker',
              typeof v === 'function' ? v(props.holeInput.fairwayBunker) : v,
            )
          }
          greensideBunker={() => props.holeInput.greensideBunker}
          setGreensideBunker={(v) =>
            props.setHoleInput(
              'greensideBunker',
              typeof v === 'function' ? v(props.holeInput.greensideBunker) : v,
            )
          }
        />

        <div class="grid grid-cols-2 gap-4">
          <ChipsInput
            chips={() => props.holeInput.chips}
            setChips={(v) =>
              props.setHoleInput(
                'chips',
                typeof v === 'function' ? v(props.holeInput.chips) : v,
              )
            }
          />

          <PuttInput
            putts={() => props.holeInput.putts}
            setPutts={(v) =>
              props.setHoleInput(
                'putts',
                typeof v === 'function' ? v(props.holeInput.putts) : v,
              )
            }
          />
        </div>
      </div>

      {/* Footer */}
      <Show when={props.tracker.step === 'playing'}>
        <div class="p-4 bg-gradient-to-t from-golf-dark to-transparent sticky bottom-0 z-20 flex gap-3">
          <Show when={props.round.currentHoleNum > 1}>
            <button
              onClick={props.prevHole}
              class="w-1/3 bg-slate-800 hover:bg-slate-700 text-white p-4 rounded-xl font-bold text-lg shadow-xl active:scale-[0.98] transition-all flex items-center justify-center"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="h-5 w-5"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fill-rule="evenodd"
                  d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414-1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>
          </Show>
          <button
            onClick={props.saveHole}
            class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-white p-4 rounded-xl font-bold text-lg shadow-xl shadow-emerald-900/40 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            <span>Next Hole</span>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-5 w-5"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z"
                clip-rule="evenodd"
              />
            </svg>
          </button>
        </div>
      </Show>

      <Show when={props.tracker.step === 'edit'}>
        <div class="p-4 bg-gradient-to-t from-golf-dark to-transparent sticky bottom-0 z-20 space-y-2">
          {/* Hole navigation row */}
          <div class="flex gap-2">
            <button
              onClick={props.editPrevHole}
              disabled={props.tracker.editingHoleNum <= 1}
              class="flex-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-white py-2.5 rounded-xl font-bold shadow-xl active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 text-sm"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
              </svg>
              Prev
            </button>
            <button
              onClick={props.editNextHole}
              disabled={props.tracker.editingHoleNum >= (props.round.holeDefinitions?.length || 18)}
              class="flex-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-white py-2.5 rounded-xl font-bold shadow-xl active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 text-sm"
            >
              Next
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clip-rule="evenodd" />
              </svg>
            </button>
          </div>
          {/* Save / Cancel row */}
          <div class="flex gap-3">
            <button
              onClick={props.handleCancelEdit}
              class="w-1/3 bg-slate-800 hover:bg-slate-700 text-white p-4 rounded-xl font-bold text-lg shadow-xl active:scale-[0.98] transition-all"
            >
              Cancel
            </button>
            <button
              onClick={props.saveEditedHole}
              class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-white p-4 rounded-xl font-bold text-lg shadow-xl shadow-emerald-900/40 active:scale-[0.98] transition-all"
            >
              Save Changes
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
};
