import { createSignal, For } from 'solid-js';
import { GAME_CATALOG, JUNK_DEFINITIONS } from '~/bets/engine';
import {
  Badge,
  Card,
  Chip,
  Input,
  PageHeader,
  PageShell,
  SectionHeader,
} from '~/components/ui';

const CATEGORIES = [
  { id: 'all', label: 'All Games' },
  { id: 'match', label: 'Match & Nassau' },
  { id: 'pot', label: 'Skins & Pots' },
  { id: 'rotating', label: 'Wolf & Rotating' },
  { id: 'team', label: 'Team 2v2' },
  { id: 'points', label: 'Points & 3P' },
  { id: 'side', label: 'Side Games' },
] as const;

export default function RulesPlaybook() {
  const [cat, setCat] = createSignal<string>('all');
  const [search, setSearch] = createSignal('');

  const filtered = () => {
    const q = search().trim().toLowerCase();
    return GAME_CATALOG.filter((g) => {
      if (cat() !== 'all' && g.category !== cat()) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.howToPlay.toLowerCase().includes(q)
      );
    });
  };

  return (
    <PageShell>
      <PageHeader
        backHref="/bets"
        eyebrow="First-Tee Reference"
        eyebrowTone="turf"
        title="Golf Betting Playbook"
        subtitle="Every format, press rule, hammer dare & junk dot — zero arguments on 18"
      />

      {/* Escalations & Side Bets Guide */}
      <Card tone="gold" padding="md" class="space-y-3">
        <SectionHeader title="⚡ Presses, Doubles, Hammer & Side Bets" tone="gold" />
        <div class="grid gap-2 text-xs text-ch-muted">
          <div class="p-3 rounded-xl bg-ch-inset border border-ch-border">
            <span class="font-display font-extrabold text-ch-gold">⚡ Press (New Parallel Bet):</span>{' '}
            Starts a fresh All-Square bet from the next unscored hole to the end of the segment. Original bet keeps running!
          </div>
          <div class="p-3 rounded-xl bg-ch-inset border border-ch-border">
            <span class="font-display font-extrabold text-ch-coral">🔥 Double Down (2x):</span>{' '}
            Doubles the unit value going forward without changing already-played holes.
          </div>
          <div class="p-3 rounded-xl bg-ch-inset border border-ch-border">
            <span class="font-display font-extrabold text-ch-coral">🔨 Hammer (Accept or Fold):</span>{' '}
            Double the hole mid-play! Opponent must Accept (gaining the Hammer back for 4x) or Fold and concede at current stakes.
          </div>
          <div class="p-3 rounded-xl bg-ch-inset border border-ch-border">
            <span class="font-display font-extrabold text-ch-azalea">🎲 Side Bets Underneath:</span>{' '}
            Throw instant props with odds (2:1, 3:1), hole CTPs, Next Birdie, or a 1v1 Sub-Match underneath the main game!
          </div>
        </div>
      </Card>

      {/* Search & Category Chips */}
      <div class="space-y-3">
        <Input
          value={search()}
          onInput={(e) => setSearch(e.currentTarget.value)}
          placeholder="Search formats (Wolf, Vegas, Scotch, Banker...)"
        />
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <For each={CATEGORIES}>
            {(c) => (
              <Chip active={cat() === c.id} tone="gold" size="xs" onClick={() => setCat(c.id)}>
                {c.label}
              </Chip>
            )}
          </For>
        </div>
      </div>

      {/* Games List */}
      <div class="space-y-3">
        <For each={filtered()}>
          {(g) => (
            <Card padding="md" class="space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <h3 class="font-display font-extrabold text-base text-ch-ink">{g.name}</h3>
                  <p class="text-xs font-bold text-ch-gold">{g.tagline}</p>
                </div>
                <Badge tone="surface" size="xs" mono>
                  {g.minPlayers === g.maxPlayers
                    ? `${g.minPlayers}P`
                    : `${g.minPlayers}–${g.maxPlayers}P`}
                </Badge>
              </div>
              <p class="text-xs text-ch-muted leading-relaxed">{g.howToPlay}</p>
              {g.scoringBreakdown && g.scoringBreakdown.length > 0 && (
                <div class="space-y-1.5 pt-1">
                  <div class="text-[10px] font-black uppercase tracking-widest text-ch-gold">
                    Point &amp; Payout System
                  </div>
                  <div class="grid gap-1.5">
                    <For each={g.scoringBreakdown}>
                      {(row) => (
                        <div class="p-2.5 rounded-xl bg-ch-inset border border-ch-border">
                          <div class="font-display font-extrabold text-xs text-ch-ink">
                            {row.label}
                          </div>
                          <p class="text-[11px] text-ch-muted leading-snug mt-0.5">{row.detail}</p>
                        </div>
                      )}
                    </For>
                  </div>
                </div>
              )}
              <div class="flex flex-wrap gap-1.5">
                {g.supportsPress && <Badge tone="gold" size="xs">⚡ Pressable</Badge>}
                {g.supportsDouble && <Badge tone="coral" size="xs">🔥 2x Double</Badge>}
                {g.supportsHammer && <Badge tone="azalea" size="xs">🔨 Hammer</Badge>}
              </div>
              <div class="text-[11px] font-semibold text-ch-turf bg-ch-turf/10 border border-ch-turf/25 rounded-xl px-3 py-2">
                💡 {g.proTip}
              </div>
            </Card>
          )}
        </For>
      </div>

      {/* Junk / Dots Glossary */}
      <Card tone="turf" padding="md" class="space-y-3">
        <SectionHeader title="🎯 Junk / Dots Menu" tone="turf" />
        <div class="grid gap-2">
          <For each={JUNK_DEFINITIONS}>
            {(j) => (
              <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-ch-inset border border-ch-border text-xs">
                <div>
                  <span class="font-display font-bold text-ch-ink">
                    {j.emoji} {j.label}
                  </span>
                  <p class="text-[11px] text-ch-muted mt-0.5">{j.description}</p>
                </div>
                <Badge tone={j.defaultValue > 0 ? 'turf' : 'coral'} size="xs" mono>
                  {j.defaultValue > 0 ? `+${j.defaultValue}` : j.defaultValue}
                </Badge>
              </div>
            )}
          </For>
        </div>
      </Card>
    </PageShell>
  );
}
