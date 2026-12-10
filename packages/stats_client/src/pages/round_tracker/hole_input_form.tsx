/**
 * HoleInputForm — orchestrator for per-hole stat entry.
 *
 * Owns the sticky header, shared Score + PenaltyDrops inputs, and the
 * playing/edit footers.  Delegates all mode-specific stat fields to either
 * LegacyHoleForm (default) or AdvancedHoleForm (shot-by-shot), selected
 * by tracker.trackingMode which is locked at round-start.
 */

import { createMemo, Show } from 'solid-js';
import { ScoreInput } from '~/components/score_input';
import { PenaltyDrops } from '~/components/penalty_drops_input';
import { LegacyHoleForm } from './legacy_hole_form';
import { AdvancedHoleForm } from './advanced_hole_form';
import { useClubs } from '~/lib/reactive';
import type { ShotData } from '~/components/shot_by_shot';

export const HoleInputForm = (props: any) => {
  const clubs = useClubs.all();
  const isAdvanced = () => props.tracker.trackingMode === 'advanced';

  const currentScore = createMemo(() => {
    const savedTotal = props.round.holes
      .filter((h: any) => h.holeNumber !== props.round.currentHoleNum)
      .reduce((acc: number, h: any) => acc + (h.score - h.par), 0);
    const delta = savedTotal + (props.holeInput.score - props.holeInput.par);
    if (delta === 0) return 'E';
    return delta > 0 ? `+${delta}` : `${delta}`;
  });

  // Tiny wrapper so setHoleInput's value-or-updater pattern stays in one place
  const set = (key: string) => (v: any) =>
    props.setHoleInput(key, typeof v === 'function' ? v(props.holeInput[key]) : v);

  return (
    <div class="flex-1 flex flex-col pb-8">

      {/* ── Sticky header ─────────────────────────────────────────── */}
      <div class="bg-slate-900/80 backdrop-blur-md p-4 sticky top-0 z-10 border-b border-white/5">
        <div class="max-w-md mx-auto flex justify-between items-center">

          {/* Left: end-round button + hole label */}
          <div class="flex items-center gap-3">
            <Show when={props.tracker.step === 'playing'}>
              <button
                onClick={props.onEndRound}
                class="w-8 h-8 flex items-center justify-center rounded-full bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-white transition-colors rotate-180"
                title="End Round"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fill-rule="evenodd" d="M3 3a1 1 0 00-1 1v12a1 1 0 102 0V4a1 1 0 00-1-1zm10.293 9.293a1 1 0 001.414 1.414l3-3a1 1 0 000-1.414l-3-3a1 1 0 10-1.414 1.414L14.586 9H7a1 1 0 100 2h7.586l-1.293 1.293z" clip-rule="evenodd" />
                </svg>
              </button>
            </Show>

            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-xs font-bold text-emerald-500 uppercase tracking-widest">
                  {props.tracker.step === 'edit' ? 'Editing ' : ''}Hole {props.round.currentHoleNum}
                </h2>
                <Show when={isAdvanced()}>
                  <span class="text-[9px] font-bold uppercase tracking-wider text-violet-400 bg-violet-500/10 border border-violet-500/20 rounded-full px-1.5 py-0.5">
                    Advanced
                  </span>
                </Show>
              </div>
              <span class="text-white font-semibold truncate max-w-[180px] block">
                {props.round.courseName}
              </span>
            </div>
          </div>

          {/* Right: score to par + scorecard button */}
          <div class="flex items-center gap-3">
            <div class="text-right">
              <span class="text-xs text-slate-400 block">Total</span>
              <span class="font-mono font-bold text-white text-lg">{currentScore()}</span>
            </div>
            <button
              onClick={props.onOpenScorecard}
              class="w-9 h-9 flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 border border-white/10 transition-colors"
              title="View scorecard"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M3 14h18M10 3v18M14 3v18M3 6a3 3 0 013-3h12a3 3 0 013 3v12a3 3 0 01-3 3H6a3 3 0 01-3-3V6z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* ── Scrollable body ───────────────────────────────────────── */}
      <div class="flex-1 overflow-y-auto p-4 max-w-md mx-auto w-full space-y-6">

        {/* Score — shared by both modes */}
        <ScoreInput
          par={() => props.holeInput.par}
          setPar={set('par')}
          score={() => props.holeInput.score}
          setScore={set('score')}
        />

        {/* Penalty drops — shared by both modes */}
        <PenaltyDrops
          penaltyDrops={() => props.holeInput.penaltyDrops}
          setPenaltyDrops={set('penaltyDrops')}
        />

        {/* Mode-specific form */}
        <Show
          when={isAdvanced()}
          fallback={
            <LegacyHoleForm
              par={() => props.holeInput.par}
              fairwayStatus={() => props.holeInput.fairwayStatus}
              setFairwayStatus={(v) => set('fairwayStatus')(v)}
              girStatus={() => props.holeInput.girStatus}
              setGirStatus={(v) => set('girStatus')(v)}
              proximity={() => props.holeInput.proximity}
              setProximity={(v) => set('proximity')(v)}
              fairwayBunker={() => props.holeInput.fairwayBunker}
              setFairwayBunker={(v) => set('fairwayBunker')(v)}
              greensideBunker={() => props.holeInput.greensideBunker}
              setGreensideBunker={(v) => set('greensideBunker')(v)}
              chips={() => props.holeInput.chips}
              setChips={(v) => set('chips')(v)}
              putts={() => props.holeInput.putts}
              setPutts={(v) => set('putts')(v)}
            />
          }
        >
          <AdvancedHoleForm
            shots={() => props.holeInput.shots}
            setShots={(shots: ShotData[]) => props.setHoleInput('shots', shots)}
            par={() => props.holeInput.par}
            score={() => props.holeInput.score}
            clubs={clubs}
          />
        </Show>

      </div>

      {/* ── Footer: playing mode ──────────────────────────────────── */}
      <Show when={props.tracker.step === 'playing'}>
        <div class="p-4 bg-gradient-to-t from-golf-dark to-transparent sticky bottom-0 z-20 flex gap-3">
          <Show when={props.round.currentHoleNum > 1}>
            <button
              onClick={props.prevHole}
              class="w-1/3 bg-slate-800 hover:bg-slate-700 text-white p-4 rounded-xl font-bold text-lg shadow-xl active:scale-[0.98] transition-all flex items-center justify-center"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
              </svg>
            </button>
          </Show>
          <button
            onClick={props.saveHole}
            class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-white p-4 rounded-xl font-bold text-lg shadow-xl shadow-emerald-900/40 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            <span>Next Hole</span>
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clip-rule="evenodd" />
            </svg>
          </button>
        </div>
      </Show>

      {/* ── Footer: edit mode ─────────────────────────────────────── */}
      <Show when={props.tracker.step === 'edit'}>
        <div class="p-4 bg-gradient-to-t from-golf-dark to-transparent sticky bottom-0 z-20 space-y-2">
          {/* Hole navigation */}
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
          {/* Save / Cancel */}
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
