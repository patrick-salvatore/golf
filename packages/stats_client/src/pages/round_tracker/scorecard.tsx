import { For, Show, createMemo } from 'solid-js';
import type { HoleDefinition } from '~/lib/db';
import { Card, PageHeader, ScoreGlyph } from '~/components/ui';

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

function fmtToPar(n: number): string {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `${n}`;
}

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
      if (d.holeNumber && d.par) m[d.holeNumber] = d.par;
    });
    return m;
  });

  const parFor = (holeNum: number) =>
    holeMap()[holeNum]?.par ?? defMap()[holeNum] ?? null;

  const playedHoles = createMemo(() => props.holes.filter((h) => h.score != null));

  const totalToPar = createMemo(() => {
    const played = playedHoles();
    if (played.length === 0) return null;
    return played.reduce((acc, h) => acc + (h.score - h.par), 0);
  });

  const frontNine = createMemo(() => props.holes.filter((h) => h.holeNumber <= 9));
  const backNine = createMemo(() => props.holes.filter((h) => h.holeNumber >= 10));

  const frontPar = createMemo(() =>
    Array.from({ length: 9 }, (_, i) => i + 1).reduce((acc, n) => acc + (parFor(n) ?? 0), 0),
  );
  const backPar = createMemo(() =>
    Array.from({ length: 9 }, (_, i) => i + 10).reduce((acc, n) => acc + (parFor(n) ?? 0), 0),
  );

  const frontScore = createMemo(() => frontNine().reduce((acc, h) => acc + h.score, 0));
  const backScore = createMemo(() => backNine().reduce((acc, h) => acc + h.score, 0));

  return (
    <div class="min-h-screen flex flex-col bg-ch-canvas text-ch-ink max-w-lg mx-auto px-4 pt-5 pb-12 space-y-4">
      <PageHeader
        onBack={props.onBack}
        eyebrow="Scorecard"
        eyebrowTone="turf"
        title={props.courseName}
        subtitle={`${playedHoles().length} of ${props.totalHoles} holes played`}
        rightSlot={
          <Show when={totalToPar() !== null}>
            <div class="text-right">
              <div
                class={`font-score text-2xl font-extrabold ${
                  totalToPar()! < 0
                    ? 'text-ch-turf'
                    : totalToPar()! === 0
                      ? 'text-ch-ink'
                      : 'text-ch-gold'
                }`}
              >
                {fmtToPar(totalToPar()!)}
              </div>
              <div class="text-[10px] font-black uppercase text-ch-muted">To Par</div>
            </div>
          </Show>
        }
      />

      <Card padding="none" class="overflow-x-auto">
        <div class="min-w-max">
          <ScorecardNine
            label="OUT"
            holeNums={Array.from({ length: 9 }, (_, i) => i + 1)}
            holeMap={holeMap()}
            parFor={parFor}
            currentHoleNum={props.currentHoleNum}
            nineScore={frontNine().length > 0 ? frontScore() : null}
            ninePar={frontPar()}
            onCellClick={props.onHoleClick}
          />

          <Show when={props.totalHoles > 9}>
            <div class="h-px bg-ch-border mx-3" />
            <ScorecardNine
              label="IN"
              holeNums={Array.from({ length: props.totalHoles - 9 }, (_, i) => i + 10)}
              holeMap={holeMap()}
              parFor={parFor}
              currentHoleNum={props.currentHoleNum}
              nineScore={backNine().length > 0 ? backScore() : null}
              ninePar={backPar()}
              onCellClick={props.onHoleClick}
            />
          </Show>

          <Show when={playedHoles().length > 0}>
            <div class="h-px bg-ch-border mx-3" />
            <div class="flex items-center justify-between px-4 py-3 bg-ch-inset">
              <span class="text-xs font-black uppercase tracking-wider text-ch-muted">Total</span>
              <div class="flex items-center gap-5 font-score">
                <div class="text-center">
                  <div class="text-[10px] text-ch-muted uppercase">Par</div>
                  <div class="text-sm font-bold text-ch-ink">{frontPar() + backPar()}</div>
                </div>
                <div class="text-center">
                  <div class="text-[10px] text-ch-muted uppercase">Score</div>
                  <div class="text-base font-extrabold text-ch-ink">
                    {frontScore() + backScore()}
                  </div>
                </div>
                <div class="text-center">
                  <div class="text-[10px] text-ch-muted uppercase">+/-</div>
                  <div
                    class={`text-base font-extrabold ${
                      totalToPar()! < 0
                        ? 'text-ch-turf'
                        : totalToPar()! === 0
                          ? 'text-ch-ink'
                          : 'text-ch-gold'
                    }`}
                  >
                    {fmtToPar(totalToPar()!)}
                  </div>
                </div>
              </div>
            </div>
          </Show>
        </div>
      </Card>

      {/* Authentic Golf Scorecard Legend */}
      <div class="flex items-center justify-center gap-4 flex-wrap pt-1">
        {[
          { score: 2, par: 4, label: 'Eagle' },
          { score: 3, par: 4, label: 'Birdie' },
          { score: 4, par: 4, label: 'Par' },
          { score: 5, par: 4, label: 'Bogey' },
          { score: 6, par: 4, label: 'Double+' },
        ].map((item) => (
          <div class="flex items-center gap-1.5">
            <ScoreGlyph score={item.score} par={item.par} size="sm" />
            <span class="text-[11px] font-bold text-ch-muted">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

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
  const LABEL = 'w-14 shrink-0 text-[10px] font-black text-ch-muted uppercase tracking-wider';
  const TOT = 'w-12 shrink-0 text-center';

  return (
    <div>
      <div class="flex items-center border-b border-ch-border/70 bg-ch-inset/60">
        <div class={`${LABEL} px-3 py-2`}>Hole</div>
        <For each={props.holeNums}>
          {(n) => (
            <div
              class={`${CELL} py-2 font-score text-xs font-extrabold cursor-pointer ${
                n === props.currentHoleNum
                  ? 'text-ch-gold bg-ch-gold/15'
                  : 'text-ch-muted hover:text-ch-ink'
              }`}
              onClick={() => props.onCellClick(n)}
            >
              {n}
            </div>
          )}
        </For>
        <div class={`${TOT} py-2 text-[10px] font-black text-ch-gold uppercase`}>
          {props.label}
        </div>
      </div>

      <div class="flex items-center border-b border-ch-border/50">
        <div class={`${LABEL} px-3 py-2`}>Par</div>
        <For each={props.holeNums}>
          {(n) => (
            <div
              class={`${CELL} py-2 font-score text-xs text-ch-muted cursor-pointer ${
                n === props.currentHoleNum ? 'bg-ch-gold/10' : ''
              }`}
              onClick={() => props.onCellClick(n)}
            >
              {props.parFor(n) ?? '—'}
            </div>
          )}
        </For>
        <div class={`${TOT} py-2 font-score text-xs font-bold text-ch-muted`}>
          {props.ninePar || '—'}
        </div>
      </div>

      <div class="flex items-center">
        <div class={`${LABEL} px-3 py-2.5`}>Score</div>
        <For each={props.holeNums}>
          {(n) => {
            const hole = () => props.holeMap[n];
            const isCurrent = () => n === props.currentHoleNum;
            return (
              <div
                class={`${CELL} py-2 cursor-pointer flex items-center justify-center ${
                  isCurrent() ? 'bg-ch-gold/10' : ''
                }`}
                onClick={() => props.onCellClick(n)}
              >
                <Show
                  when={hole()}
                  fallback={
                    <Show when={isCurrent()}>
                      <div class="w-2 h-2 rounded-full bg-ch-gold animate-ping" />
                    </Show>
                  }
                >
                  {(h) => <ScoreGlyph score={h().score} par={h().par} size="sm" />}
                </Show>
              </div>
            );
          }}
        </For>
        <div class={`${TOT} py-2`}>
          <Show when={props.nineScore !== null}>
            <span class="font-score text-sm font-extrabold text-ch-ink">{props.nineScore}</span>
          </Show>
        </div>
      </div>
    </div>
  );
}
