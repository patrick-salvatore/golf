import { For, Show, createMemo } from 'solid-js';
import type { HoleDefinition } from '~/lib/db';

/* ── Types ───────────────────────────────────────────────────── */

interface HoleUI {
  holeNumber: number;
  par: number;
  score: number;
  putts?: number;
  girStatus?: string;
  fairwayStatus?: string;
}

interface ScorecardProps {
  courseName: string;
  holes: HoleUI[];
  currentHoleNum: number;
  totalHoles: number;
  holeDefinitions: Partial<HoleDefinition>[];
  onHoleClick: (holeNum: number) => void;
  onBack: () => void;
}

/* ── Score classification ────────────────────────────────────── */

type ScoreType = 'eagle' | 'birdie' | 'par' | 'bogey' | 'double' | 'triple';

function getScoreType(score: number, par: number): ScoreType {
  const diff = score - par;
  if (diff <= -2) return 'eagle';
  if (diff === -1) return 'birdie';
  if (diff === 0) return 'par';
  if (diff === 1) return 'bogey';
  if (diff === 2) return 'double';
  return 'triple';
}

function scoreTextColor(type: ScoreType): string {
  switch (type) {
    case 'eagle':
      return 'text-emerald-300';
    case 'birdie':
      return 'text-emerald-400';
    case 'par':
      return 'text-white';
    case 'bogey':
      return 'text-amber-400';
    case 'double':
      return 'text-red-400';
    case 'triple':
      return 'text-red-500';
  }
}

/* ── Score cell ──────────────────────────────────────────────── */

function ScoreCell(props: { score: number; par: number; isCurrent: boolean }) {
  const type = () => getScoreType(props.score, props.par);
  const color = () => scoreTextColor(type());

  return (
    <div class="relative flex items-center justify-center w-4 h-4 mx-auto">
      {/* outer shape */}
      <div
        class={`absolute inset-0 ${
          type() === 'birdie' || type() === 'eagle'
            ? 'rounded-full border border-current'
            : type() === 'bogey' || type() === 'double' || type() === 'triple'
              ? 'rounded-none border border-current'
              : ''
        } ${color()}`}
      />

      {/* inner shape — eagle gets inner circle, double gets inner square */}
      <Show when={type() === 'eagle'}>
        <div
          class={`absolute inset-1.5 rounded-full border border-current ${color()}`}
        />
      </Show>
      <Show when={type() === 'double'}>
        <div class={`absolute inset-1.5 border border-current ${color()}`} />
      </Show>
      <Show when={type() === 'triple'}>
        <div class={`absolute inset-1 border border-current ${color()}`} />
        <div class={`absolute inset-2.5 border border-current ${color()}`} />
      </Show>

      {type() === 'par' && (
        <span class={`relative z-10 text-sm font-bold leading-none ${color()}`}>
          -
        </span>
      )}
    </div>
  );
}

/* ── Running to-par ─────────────────────────────────────────── */

function fmtToPar(n: number): string {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `${n}`;
}

/* ── Scorecard ───────────────────────────────────────────────── */

export function Scorecard(props: ScorecardProps) {
  const holeMap = createMemo(() => {
    const m: Record<number, HoleUI> = {};
    props.holes.forEach((h) => {
      m[h.holeNumber] = h;
    });
    return m;
  });

  const defMap = createMemo(() => {
    const m: Record<number, number> = {};
    props.holeDefinitions.forEach((d) => {
      if (d.holeNumber && d.par) {
        m[d.holeNumber] = d.par;
      }
    });
    return m;
  });

  const parFor = (holeNum: number) =>
    defMap()[holeNum] ?? holeMap()[holeNum]?.par ?? null;

  const playedHoles = createMemo(() =>
    props.holes.filter((h) => h.score != null),
  );

  const totalToPar = createMemo(() => {
    const played = playedHoles();
    if (played.length === 0) return null;
    return played.reduce((acc, h) => acc + (h.score - h.par), 0);
  });

  const frontNine = createMemo(() =>
    props.holes.filter((h) => h.holeNumber <= 9),
  );
  const backNine = createMemo(() =>
    props.holes.filter((h) => h.holeNumber >= 10),
  );

  const frontPar = createMemo(() =>
    Array.from({ length: 9 }, (_, i) => i + 1).reduce(
      (acc, n) => acc + (parFor(n) ?? 0),
      0,
    ),
  );
  const backPar = createMemo(() =>
    Array.from({ length: 9 }, (_, i) => i + 10).reduce(
      (acc, n) => acc + (parFor(n) ?? 0),
      0,
    ),
  );

  const frontScore = createMemo(() =>
    frontNine().reduce((acc, h) => acc + h.score, 0),
  );
  const backScore = createMemo(() =>
    backNine().reduce((acc, h) => acc + h.score, 0),
  );

  const handleCellClick = (holeNum: number) => {
    props.onHoleClick(holeNum);
  };

  return (
    <div class="min-h-screen flex flex-col bg-slate-950 text-white">
      {/* Header */}
      <div class="sticky top-0 z-20 bg-slate-900 border-b border-white/10 px-4 py-3 flex items-center gap-3">
        <button
          onClick={props.onBack}
          class="w-9 h-9 flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 transition-colors shrink-0"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="h-4 w-4"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fill-rule="evenodd"
              d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"
              clip-rule="evenodd"
            />
          </svg>
        </button>

        <div class="flex-1 min-w-0">
          <p class="text-xs text-slate-400 font-medium uppercase tracking-wider">
            Scorecard
          </p>
          <p class="text-sm font-bold text-white truncate">
            {props.courseName}
          </p>
        </div>

        <div class="text-right shrink-0">
          <Show
            when={totalToPar() !== null}
            fallback={<span class="text-slate-500 text-sm">No scores yet</span>}
          >
            <span
              class={`text-xl font-black ${
                totalToPar()! < 0
                  ? 'text-emerald-400'
                  : totalToPar()! === 0
                    ? 'text-white'
                    : 'text-amber-400'
              }`}
            >
              {fmtToPar(totalToPar()!)}
            </span>
            <p class="text-[10px] text-slate-500">
              {playedHoles().length} holes played
            </p>
          </Show>
        </div>
      </div>

      {/* Scrollable table */}
      <div class="flex-1 overflow-x-auto overflow-y-hidden">
        <div class="min-w-max">
          {/* ── Front nine ─────────────────────────────────────── */}
          <ScorecardNine
            label="OUT"
            holeNums={Array.from({ length: 9 }, (_, i) => i + 1)}
            holeMap={holeMap()}
            parFor={parFor}
            currentHoleNum={props.currentHoleNum}
            nineScore={frontNine().length > 0 ? frontScore() : null}
            ninePar={frontPar()}
            onCellClick={handleCellClick}
          />

          {/* Divider */}
          <Show when={props.totalHoles > 9}>
            <div class="h-px bg-white/10 mx-4" />

            {/* ── Back nine ──────────────────────────────────────── */}
            <ScorecardNine
              label="IN"
              holeNums={Array.from(
                { length: props.totalHoles - 9 },
                (_, i) => i + 10,
              )}
              holeMap={holeMap()}
              parFor={parFor}
              currentHoleNum={props.currentHoleNum}
              nineScore={backNine().length > 0 ? backScore() : null}
              ninePar={backPar()}
              onCellClick={handleCellClick}
            />
          </Show>

          {/* ── Totals row ──────────────────────────────────────── */}
          <Show when={playedHoles().length > 0}>
            <div class="h-px bg-white/10 mx-4" />
            <div class="flex items-center gap-0 px-4 py-3">
              <div class="w-14 shrink-0">
                <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Total
                </span>
              </div>
              <div class="flex-1" />
              <div class="flex items-center gap-4">
                <div class="text-center">
                  <p class="text-[10px] text-slate-500 uppercase">Par</p>
                  <p class="text-sm font-bold text-slate-300">
                    {frontPar() + backPar()}
                  </p>
                </div>
                <div class="text-center">
                  <p class="text-[10px] text-slate-500 uppercase">Score</p>
                  <p class="text-sm font-bold text-white">
                    {frontScore() + backScore()}
                  </p>
                </div>
                <div class="text-center">
                  <p class="text-[10px] text-slate-500 uppercase">+/-</p>
                  <p
                    class={`text-sm font-black ${
                      totalToPar()! < 0
                        ? 'text-emerald-400'
                        : totalToPar()! === 0
                          ? 'text-white'
                          : 'text-amber-400'
                    }`}
                  >
                    {fmtToPar(totalToPar()!)}
                  </p>
                </div>
              </div>
            </div>
          </Show>
        </div>
      </div>

      {/* Legend */}
      <div class="px-4 py-3 border-t border-white/10 flex items-center justify-center gap-4 flex-wrap">
        <LegendItem
          color="text-emerald-300"
          shape="circle-double"
          label="Eagle"
        />
        <LegendItem color="text-emerald-400" shape="circle" label="Birdie" />
        <LegendItem color="text-white" shape="plain" label="Par" />
        <LegendItem color="text-amber-400" shape="square" label="Bogey" />
        <LegendItem
          color="text-red-400"
          shape="square-double"
          label="Double+"
        />
      </div>
    </div>
  );
}

/* ── Nine-hole section ───────────────────────────────────────── */

function ScorecardNine(props: {
  label: string;
  holeNums: number[];
  holeMap: Record<number, HoleUI>;
  parFor: (n: number) => number | null;
  currentHoleNum: number;
  nineScore: number | null;
  ninePar: number;
  onCellClick: (n: number) => void;
}) {
  const CELL = 'w-10 shrink-0 text-center';
  const LABEL =
    'w-14 shrink-0 text-[10px] font-bold text-slate-400 uppercase tracking-wider';
  const TOT = 'w-12 shrink-0 text-center';

  return (
    <div class="px-0">
      {/* Hole number row */}
      <div class="flex items-center border-b border-white/5">
        <div class={`${LABEL} px-4 py-2`}>Hole</div>
        <For each={props.holeNums}>
          {(n) => (
            <div
              class={`${CELL} py-2 text-xs font-bold cursor-pointer transition-colors ${
                n === props.currentHoleNum
                  ? 'text-emerald-400 bg-emerald-500/10'
                  : 'text-slate-400 hover:text-white'
              }`}
              onClick={() => props.onCellClick(n)}
            >
              {n}
            </div>
          )}
        </For>
        <div
          class={`${TOT} py-2 text-[10px] font-bold text-slate-500 uppercase`}
        >
          {props.label}
        </div>
      </div>

      {/* Par row */}
      <div class="flex items-center border-b border-white/5">
        <div class={`${LABEL} px-4 py-2`}>Par</div>
        <For each={props.holeNums}>
          {(n) => (
            <div
              class={`${CELL} py-2 text-xs text-slate-400 cursor-pointer transition-colors ${
                n === props.currentHoleNum ? 'bg-emerald-500/10' : ''
              }`}
              onClick={() => props.onCellClick(n)}
            >
              {props.parFor(n) ?? '—'}
            </div>
          )}
        </For>
        <div class={`${TOT} py-2 text-xs text-slate-400`}>
          {props.ninePar || '—'}
        </div>
      </div>

      {/* Score row */}
      <div class="flex items-center">
        <div class={`${LABEL} px-4 py-2`}>Score</div>
        <For each={props.holeNums}>
          {(n) => {
            const hole = () => props.holeMap[n];
            const isCurrent = () => n === props.currentHoleNum;
            const isPlayed = () => hole() != null;

            return (
              <div
                class={`${CELL} py-2 cursor-pointer transition-colors ${
                  isCurrent() ? 'bg-emerald-500/10' : ''
                }`}
                onClick={() => props.onCellClick(n)}
              >
                <Show
                  when={isPlayed()}
                  fallback={
                    <Show when={isCurrent()}>
                      <div class="w-2 h-2 rounded-full bg-emerald-500 mx-auto animate-pulse" />
                    </Show>
                  }
                >
                  <ScoreCell
                    score={hole()!.score}
                    par={hole()!.par}
                    isCurrent={isCurrent()}
                  />
                </Show>
              </div>
            );
          }}
        </For>
        <div class={`${TOT} py-2`}>
          <Show when={props.nineScore !== null}>
            <span class="text-sm font-bold text-white">{props.nineScore}</span>
          </Show>
        </div>
      </div>
    </div>
  );
}

/* ── Legend item ─────────────────────────────────────────────── */

function LegendItem(props: {
  color: string;
  shape: 'circle' | 'circle-double' | 'plain' | 'square' | 'square-double';
  label: string;
}) {
  return (
    <div class="flex items-center gap-1.5">
      <div
        class={`relative w-5 h-5 flex items-center justify-center ${props.color}`}
      >
        <Show
          when={props.shape === 'circle' || props.shape === 'circle-double'}
        >
          <div class="absolute inset-0 rounded-full border border-current" />
        </Show>
        <Show when={props.shape === 'circle-double'}>
          <div class="absolute inset-1 rounded-full border border-current" />
        </Show>
        <Show
          when={props.shape === 'square' || props.shape === 'square-double'}
        >
          <div class="absolute inset-0 border border-current" />
        </Show>
        <Show when={props.shape === 'square-double'}>
          <div class="absolute inset-1 border border-current" />
        </Show>
        <span class="relative z-10 text-[10px] font-bold leading-none">
          {props.shape === 'circle-double'
            ? '3'
            : props.shape === 'circle'
              ? '3'
              : props.shape === 'square'
                ? '5'
                : props.shape === 'square-double'
                  ? '6'
                  : '4'}
        </span>
      </div>
      <span class="text-[10px] text-slate-400">{props.label}</span>
    </div>
  );
}
