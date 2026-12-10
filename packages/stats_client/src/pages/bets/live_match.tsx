import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { useNavigate, useParams } from '@solidjs/router';
import { useAuth } from '~/context/auth_provider';
import { useAppContext } from '~/context/app_provider';
import { BetsStore, generateClientEventId } from '~/bets/bets_store';
import type { StoredBetMatch } from '~/bets/bets_db';
import { MatchLiveSocket } from '~/bets/live_socket';
import {
  computeEffectiveHandicaps,
  defaultHoleMeta,
  evaluateMatch,
  formatAmount,
  formatUnsignedAmount,
  GAME_CATALOG_MAP,
  JUNK_DEFINITIONS,
  strokesOnHole,
  type BetEvent,
  type HoleScoreEntry,
  type JunkType,
} from '~/bets/engine';
import {
  ActionRow,
  AlertBanner,
  Badge,
  Button,
  Card,
  Chip,
  HolePillStrip,
  LeaderboardRow,
  LivePill,
  Modal,
  PageShell,
  ParSelector,
  PlayerAvatar,
  ScoreGlyph,
  SectionHeader,
  SegmentedTabs,
  Select,
  TeamBadge,
  Toast,
  ToggleRow,
} from '~/components/ui';
import SideBetDrawer from './side_bet_drawer';
import ActiveBetPanel from './active_bet_panel';
import MatchScorecard from './match_scorecard';
import VoidModal from './void_modal';

export default function LiveMatch() {
  const params = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeRound } = useAppContext();

  const [match, setMatch] = createSignal<StoredBetMatch | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [currentHole, setCurrentHole] = createSignal(1);
  const [liveConnected, setLiveConnected] = createSignal(false);
  const [toast, setToast] = createSignal('');
  const [activeTab, setActiveTab] = createSignal<
    'hole' | 'scorecard' | 'tally'
  >('hole');
  const [showSideBetDrawer, setShowSideBetDrawer] = createSignal(false);
  const [showPressModal, setShowPressModal] = createSignal(false);
  const [showDoubleModal, setShowDoubleModal] = createSignal(false);
  const [showHammerModal, setShowHammerModal] = createSignal(false);
  const [showFinishModal, setShowFinishModal] = createSignal(false);
  const [inspectedGameId, setInspectedGameId] = createSignal<number | null>(
    null,
  );
  const [inspectedSideBetId, setInspectedSideBetId] = createSignal<
    number | null
  >(null);
  const [editingStrokeIndex, setEditingStrokeIndex] = createSignal(false);
  const [voidTarget, setVoidTarget] = createSignal<
    { type: 'match' } | { type: 'game'; gameId: number; name: string } | null
  >(null);

  const [pressGameId, setPressGameId] = createSignal<number>(0);
  const [pressSegmentKey, setPressSegmentKey] = createSignal('front');
  const [pressIsAir, setPressIsAir] = createSignal(false);
  const [targetGameId, setTargetGameId] = createSignal<number>(0);

  let socket: MatchLiveSocket | null = null;

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      if (toast() === msg) setToast('');
    }, 2800);
  };

  onMount(async () => {
    const idNum = Number(params.id);
    const local = await BetsStore.getByLocalOrServerId(idNum);
    if (local) {
      setMatch(local);
      setLoading(false);
      const eval0 = evaluateMatch(local);
      const nextHole = Math.min(local.holesCount, eval0.holesCompleted + 1);
      setCurrentHole(Math.max(1, nextHole));

      const fresh = await BetsStore.refreshMatch(local);
      setMatch(fresh);
      connectLive(fresh);
    } else {
      setLoading(false);
    }
  });

  const connectLive = (m: StoredBetMatch) => {
    const username = user()?.username;
    if (!username || !m.serverId || !m.joinCode || m.status === 'completed')
      return;
    socket?.disconnect();
    socket = new MatchLiveSocket(username, m.joinCode, {
      onConnected: () => setLiveConnected(true),
      onDisconnected: () => setLiveConnected(false),
      onMatchUpdated: async (updated) => {
        const stored = await BetsStore.upsertFromServer(updated);
        setMatch(stored);
      },
      onEventsRecorded: async (events) => {
        const cur = match();
        if (!cur?.id) return;
        const updated = await BetsStore.mergeRemoteEvents(cur.id, events);
        if (updated) setMatch(updated);
      },
      onSideBetCreated: async (sb) => {
        const cur = match();
        if (!cur?.id) return;
        const updated = await BetsStore.upsertSideBetLocally(cur.id, sb);
        if (updated) {
          setMatch(updated);
          flashToast(`🎲 New side bet: ${sb.title}`);
        }
      },
      onSideBetUpdated: async (sb) => {
        const cur = match();
        if (!cur?.id) return;
        const updated = await BetsStore.upsertSideBetLocally(cur.id, sb);
        if (updated) setMatch(updated);
      },
    });
    socket.connect();
  };

  onCleanup(() => {
    socket?.disconnect();
  });

  const evaluation = createMemo(() => {
    const m = match();
    return m ? evaluateMatch(m) : null;
  });

  const holeMetaList = createMemo(() => {
    const m = match();
    if (!m) return [];
    return m.holeMeta.length > 0 ? m.holeMeta : defaultHoleMeta(m.holesCount);
  });

  const currentHoleMeta = createMemo(() => {
    const h = currentHole();
    return (
      holeMetaList().find((x) => x.holeNumber === h) || {
        holeNumber: h,
        par: 4,
        handicap: h,
      }
    );
  });

  const effHandicaps = createMemo(() => {
    const m = match();
    return m ? computeEffectiveHandicaps(m.players, 'net', m.settings) : {};
  });

  const myPlayer = createMemo(() => {
    const m = match();
    const u = user();
    if (!m) return null;
    return (
      m.players.find((p) => p.username === u?.username) || m.players[0] || null
    );
  });

  const isMatchAdmin = createMemo(() => {
    const m = match();
    const u = user();
    if (!m || !u) return false;
    if (m.createdByUsername && u.username && m.createdByUsername === u.username) return true;
    const myId = u.serverId ?? u.id;
    if (m.createdByUserId && myId && m.createdByUserId === myId) return true;
    return !m.serverId;
  });

  const scoredHoleNumbers = createMemo(() => {
    const ev = evaluation();
    if (!ev) return new Set<number>();
    return new Set(
      Object.entries(ev.holeScores)
        .filter(([, row]) => row && Object.keys(row).length > 0)
        .map(([h]) => Number(h)),
    );
  });

  const wolfGame = createMemo(
    () => match()?.games.find((g) => g.gameType === 'wolf') || null,
  );
  const bankerGame = createMemo(
    () => match()?.games.find((g) => g.gameType === 'banker') || null,
  );
  const junkGame = createMemo(
    () => match()?.games.find((g) => g.gameType === 'junk') || null,
  );
  const bbbGame = createMemo(
    () =>
      match()?.games.find((g) => g.gameType === 'bingo_bango_bongo') || null,
  );
  const scotchGame = createMemo(
    () => match()?.games.find((g) => g.gameType === 'scotch') || null,
  );
  const snakeGame = createMemo(
    () => match()?.games.find((g) => g.gameType === 'snake') || null,
  );

  createEffect(() => {
    const m = match();
    if (m && m.games.length > 0) {
      if (targetGameId() === 0) {
        setTargetGameId(m.games[0].id);
        const pressable = m.games.find(
          (g) => GAME_CATALOG_MAP[g.gameType]?.supportsPress,
        );
        if (pressable) setPressGameId(pressable.id);
      }
      if (inspectedGameId() === null && inspectedSideBetId() === null) {
        setInspectedGameId(m.games[0].id);
      }
    }
  });

  const emitEvent = async (ev: Omit<BetEvent, 'clientEventId'>) => {
    const m = match();
    if (!m?.id) return;
    const fullEv: BetEvent = {
      ...ev,
      clientEventId: generateClientEventId(),
      insertedAt: new Date().toISOString(),
    };
    const updated = await BetsStore.appendEvents(m.id, [fullEv]);
    if (updated) setMatch(updated);
  };

  const updatePlayerHoleScore = async (
    playerId: number,
    patch: Partial<HoleScoreEntry>,
  ) => {
    const h = currentHole();
    const existing = evaluation()?.holeScores[h]?.[playerId];
    const par = currentHoleMeta().par;
    const nextEntry: HoleScoreEntry = {
      gross:
        patch.gross !== undefined
          ? Math.max(1, Math.min(15, patch.gross))
          : (existing?.gross ?? par),
      putts:
        patch.putts !== undefined
          ? Math.max(0, Math.min(8, patch.putts))
          : existing?.putts,
      greensideBunker: patch.greensideBunker ?? existing?.greensideBunker,
      penaltyDrops: patch.penaltyDrops ?? existing?.penaltyDrops,
    };

    if (nextEntry.putts !== undefined && nextEntry.putts >= 3 && snakeGame()) {
      const pname = match()?.players.find(
        (p) => p.id === playerId,
      )?.displayName;
      flashToast(`🐍 3-Putt! ${pname} grabbed the Snake!`);
    }

    await emitEvent({
      holeNumber: h,
      eventType: 'hole_score',
      actorPlayerId: myPlayer()?.id ?? playerId,
      payload: { scores: { [playerId]: nextEntry } },
    });
  };

  const handleChangeHoleMeta = async (patch: {
    par?: number;
    handicap?: number;
  }) => {
    const m = match();
    if (!m?.id) return;
    const h = currentHole();
    const updated = await BetsStore.updateHoleMeta(m.id, h, patch);
    if (updated) setMatch(updated);
    if (patch.par !== undefined) {
      flashToast(`Hole #${h} set to Par ${patch.par}`);
    } else if (patch.handicap !== undefined) {
      setEditingStrokeIndex(false);
      flashToast(`Hole #${h} Stroke Index set to ${patch.handicap}`);
    }
  };

  const quickFillPars = async () => {
    const m = match();
    if (!m) return;
    const h = currentHole();
    const par = currentHoleMeta().par;
    const scores: Record<number, HoleScoreEntry> = {};
    for (const p of m.players) {
      scores[p.id] = { gross: par, putts: 2 };
    }
    await emitEvent({
      holeNumber: h,
      eventType: 'hole_score',
      actorPlayerId: myPlayer()?.id ?? null,
      payload: { scores },
    });
    flashToast(`Set all players to Par (${par}) on Hole #${h}`);
  };

  const handleCopyCode = async () => {
    const m = match();
    if (!m) return;
    const inviteUrl = `${window.location.origin}/bets/join/${m.joinCode}`;
    try {
      await navigator.clipboard.writeText(`${inviteUrl}`);
      flashToast(`Copied invite & code ${m.joinCode}!`);
    } catch {
      flashToast(`Join Code: ${m.joinCode}`);
    }
  };

  const handleSyncFromStats = async () => {
    const m = match();
    const ar = activeRound();
    const me = myPlayer();
    if (!m?.id || !ar?.id || !me) return;
    const updated = await BetsStore.pullStatsRoundIntoMatch(m.id, me.id, ar.id);
    if (updated) {
      setMatch(updated);
      flashToast(`Synced your scores & putts from ${ar.courseName}!`);
    }
  };

  const handleCallPress = async () => {
    const gid = pressGameId();
    if (!gid) return;
    await emitEvent({
      holeNumber: currentHole(),
      eventType: 'press',
      actorPlayerId: myPlayer()?.id ?? null,
      payload: {
        gameId: gid,
        segmentKey: pressSegmentKey(),
        startHole: currentHole(),
        isAirPress: pressIsAir(),
      },
    });
    setShowPressModal(false);
    flashToast(
      pressIsAir()
        ? `⚡ AIR PRESS called on #${currentHole()}!`
        : `⚡ PRESS called from Hole #${currentHole()}!`,
    );
  };

  const handleDoubleDown = async () => {
    const gid = targetGameId();
    if (!gid) return;
    await emitEvent({
      holeNumber: currentHole(),
      eventType: 'double',
      actorPlayerId: myPlayer()?.id ?? null,
      payload: { gameId: gid, startHole: currentHole(), factor: 2 },
    });
    setShowDoubleModal(false);
    flashToast(`🔥 DOUBLED DOWN (2x) from Hole #${currentHole()}!`);
  };

  const handleThrowHammer = async () => {
    const gid = targetGameId();
    if (!gid) return;
    const curHammer = evaluation()?.activeHammer;
    const nextMult = curHammer ? curHammer.proposedMultiplier * 2 : 2;
    await emitEvent({
      holeNumber: currentHole(),
      eventType: 'hammer_throw',
      actorPlayerId: myPlayer()?.id ?? null,
      payload: {
        gameId: gid,
        holeNumber: currentHole(),
        thrownByPlayerId: myPlayer()?.id ?? null,
        proposedMultiplier: nextMult,
      },
    });
    setShowHammerModal(false);
    flashToast(`🔨 HAMMER THROWN (${nextMult}x) on Hole #${currentHole()}!`);
  };

  const handleHammerResponse = async (accepted: boolean) => {
    const h = evaluation()?.activeHammer;
    if (!h) return;
    const responder = myPlayer();
    await emitEvent({
      holeNumber: h.holeNumber,
      eventType: 'hammer_response',
      actorPlayerId: responder?.id ?? null,
      payload: {
        gameId: h.gameId,
        holeNumber: h.holeNumber,
        accepted,
        foldedBySide: responder?.teamId || String(responder?.id || ''),
      },
    });
    flashToast(
      accepted
        ? `💪 HAMMER ACCEPTED (${h.proposedMultiplier}x)!`
        : `🏳️ Folded — hole conceded!`,
    );
  };

  const handleStartByeMatch = async () => {
    const m = match();
    const sug = evaluation()?.closeOutPrompt;
    if (!m?.id || !sug) return;
    const parentGame = m.games.find((g) => g.id === sug.gameId);
    const updated = await BetsStore.extendMatch(m.id, {
      extension_type: 'bye',
      parent_game_id: sug.gameId,
      start_hole: sug.remainingStartHole,
      end_hole: sug.remainingEndHole,
      stake: parentGame?.config.stake ?? 5,
      team_mode: parentGame?.config.teamMode ?? false,
      name: `Bye Match (Holes ${sug.remainingStartHole}–${sug.remainingEndHole})`,
    });
    if (updated) {
      setMatch(updated);
      flashToast(
        `🔥 Bye Match started for holes ${sug.remainingStartHole}–${sug.remainingEndHole}!`,
      );
    }
  };

  const handleFinishRound = () => {
    setShowFinishModal(true);
  };

  const confirmCompleteMatch = async () => {
    const m = match();
    if (!m?.id) return;
    setShowFinishModal(false);
    await BetsStore.completeMatch(m.id);
    navigate(`/bets/${m.id}/summary`);
  };

  const currentWolfPlayer = createMemo(() => {
    const m = match();
    const wg = wolfGame();
    if (!m || !wg) return null;
    const evalWg = evaluation()?.gameEvaluations.find(
      (g) => g.gameId === wg.id,
    );
    const wolfId = evalWg?.extra?.wolfOrderByHole?.[currentHole()];
    return (
      m.players.find((p) => p.id === wolfId) ||
      m.players[(currentHole() - 1) % m.players.length]
    );
  });

  const currentWolfPick = createMemo(() => {
    const m = match();
    const wg = wolfGame();
    if (!m || !wg) return null;
    const picks = (m.events || []).filter(
      (e) =>
        e.eventType === 'wolf_pick' &&
        e.holeNumber === currentHole() &&
        Number(e.payload.gameId) === wg.id,
    );
    return picks.length > 0 ? picks[picks.length - 1].payload : null;
  });

  const handleWolfPick = async (
    mode: 'partner' | 'lone' | 'blind' | 'pig',
    partnerPlayerId?: number,
  ) => {
    const wg = wolfGame();
    const wp = currentWolfPlayer();
    if (!wg || !wp) return;
    await emitEvent({
      holeNumber: currentHole(),
      eventType: 'wolf_pick',
      actorPlayerId: wp.id,
      payload: {
        gameId: wg.id,
        holeNumber: currentHole(),
        wolfPlayerId: wp.id,
        mode,
        partnerPlayerId: partnerPlayerId ?? null,
      },
    });
    flashToast(
      mode === 'blind'
        ? `🐺 ${wp.displayName} went BLIND WOLF (3x)!`
        : mode === 'lone'
          ? `🐺 ${wp.displayName} went LONE WOLF (2x)!`
          : `🐺 Wolf paired up!`,
    );
  };

  const hasJunkOnCurrentHole = (playerId: number, jt: JunkType): boolean => {
    const m = match();
    if (!m) return false;
    let active = false;
    for (const ev of m.events || []) {
      if (
        ev.eventType === 'junk_award' &&
        ev.holeNumber === currentHole() &&
        Number(ev.payload.playerId) === playerId &&
        ev.payload.junkType === jt
      ) {
        active = !ev.payload.removed;
      }
    }
    return active;
  };

  const toggleJunk = async (playerId: number, jt: JunkType) => {
    const currentlyOn = hasJunkOnCurrentHole(playerId, jt);
    await emitEvent({
      holeNumber: currentHole(),
      eventType: 'junk_award',
      actorPlayerId: playerId,
      payload: {
        holeNumber: currentHole(),
        playerId,
        junkType: jt,
        removed: currentlyOn,
      },
    });
  };

  return (
    <PageShell paddedBottom class="pt-3 px-3 space-y-3">
      <Toast message={toast()} />

      <Show
        when={!loading() && match()}
        fallback={
          <div class="text-center py-20 text-ch-muted font-display font-bold">
            {loading() ? 'Setting the tee...' : 'Match not found.'}
          </div>
        }
      >
        {(m) => {
          const ev = () => evaluation()!;
          const activeSideBetsForBanner = () =>
            ev().sideBetEvaluations.filter(
              (s) =>
                s.status === 'active' ||
                s.status === 'proposed' ||
                s.holeLabel === `Hole #${currentHole()}`,
            );

          return (
            <>
              {/* ── Top Bar ───────────────────────────────────────────── */}
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <Show when={m().joinCode && m().status !== 'completed'}>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        class="cursor-pointer"
                        title="Tap to copy invite link & code"
                      >
                        <Badge tone="gold" size="xs" mono>
                          🔗 {m().joinCode}
                        </Badge>
                      </button>
                    </Show>
                    <LivePill
                      active={liveConnected()}
                      label={liveConnected() ? 'Live Sync' : 'Offline'}
                      tone="turf"
                    />
                  </div>
                  <h1 class="font-display text-base font-extrabold text-ch-ink truncate mt-0.5">
                    {m().name}
                  </h1>
                </div>

                <div class="flex items-center gap-1.5 shrink-0">
                  <Show when={activeRound()}>
                    <Button
                      variant="surface"
                      size="xs"
                      onClick={handleSyncFromStats}
                    >
                      ↻ Stats
                    </Button>
                  </Show>
                  <Button variant="gold" size="xs" onClick={handleFinishRound}>
                    Finish
                  </Button>
                </div>
              </div>

              {/* ── Main View Tabs: Hole | Scorecard | Tally ──────────── */}
              <SegmentedTabs
                value={activeTab()}
                onChange={setActiveTab}
                tone="gold"
                size="sm"
                options={[
                  { value: 'hole', label: `⛳ Hole ${currentHole()}` },
                  { value: 'scorecard', label: '📋 Scorecard' },
                  { value: 'tally', label: '🏆 Tally' },
                ]}
              />

              {/* ── LIVE HAMMER CHALLENGE BANNER ──────────────────────── */}
              <Show when={ev().activeHammer}>
                {(hm) => {
                  const thrower = () =>
                    m().players.find((p) => p.id === hm().thrownByPlayerId)
                      ?.displayName || 'Opponent';
                  return (
                    <AlertBanner
                      tone="coral"
                      pulse
                      icon="🔨"
                      title={`HAMMER THROWN ON HOLE #${hm().holeNumber} — ${hm().proposedMultiplier}x STAKES`}
                      description={`${thrower()} threw the Hammer! Accept to play at ${hm().proposedMultiplier}x (and gain the Hammer back) or Fold to concede at ${hm().currentMultiplier}x.`}
                    >
                      <div class="grid grid-cols-2 gap-2 pt-1">
                        <Button
                          variant="turf"
                          size="sm"
                          onClick={() => handleHammerResponse(true)}
                        >
                          💪 ACCEPT ({hm().proposedMultiplier}x)
                        </Button>
                        <Button
                          variant="coral"
                          size="sm"
                          onClick={() => handleHammerResponse(false)}
                        >
                          🏳️ FOLD ({hm().currentMultiplier}x)
                        </Button>
                      </div>
                    </AlertBanner>
                  );
                }}
              </Show>

              {/* ── EARLY CLOSE-OUT BYE MATCH PROMPT ──────────────────── */}
              <Show when={ev().closeOutPrompt}>
                {(sug) => (
                  <AlertBanner
                    tone="gold"
                    icon="🏆"
                    title={`${sug().gameName} Closed Out (${sug().winnerLabel})`}
                    description={`Start a Bye Match for holes ${sug().remainingStartHole}–${sug().remainingEndHole}?`}
                    action={
                      <Button
                        variant="gold"
                        size="xs"
                        onClick={handleStartByeMatch}
                      >
                        Start Bye →
                      </Button>
                    }
                  />
                )}
              </Show>

              {/* ══════════════════════════════════════════════════════
                  TAB 1: HOLE ENTRY (Clean — no bet cards cluttering!)
                 ══════════════════════════════════════════════════════ */}
              <Show when={activeTab() === 'hole'}>
                {/* ── Hole Pill Strip ───────────────────────────────────── */}
                <HolePillStrip
                  totalHoles={m().holesCount}
                  currentHole={currentHole()}
                  scoredHoles={scoredHoleNumbers()}
                  onSelect={setCurrentHole}
                />

                {/* ── Current Hole Scorecard ────────────────────────────── */}
                <Card padding="md" class="space-y-3">
                  <div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-display text-2xl font-extrabold text-ch-ink">
                        Hole {currentHole()}
                      </span>
                      <Show when={currentHoleMeta().yardage}>
                        <Badge tone="sky" size="xs" mono>
                          {currentHoleMeta().yardage} yds
                        </Badge>
                      </Show>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingStrokeIndex(!editingStrokeIndex())
                        }
                        class="cursor-pointer"
                        title="Tap to adjust Stroke Index (handicap difficulty 1–18)"
                      >
                        <Badge
                          tone={editingStrokeIndex() ? 'gold' : 'muted'}
                          size="xs"
                          mono
                        >
                          SI {currentHoleMeta().handicap}
                        </Badge>
                      </button>
                    </div>
                    <Button variant="surface" size="xs" onClick={quickFillPars}>
                      All Par
                    </Button>
                  </div>

                  {/* Live Freeform Par Selector (Par 3 | Par 4 | Par 5) */}
                  <div class="flex items-center justify-between gap-2">
                    <ParSelector
                      value={currentHoleMeta().par}
                      onChange={(nextPar) =>
                        handleChangeHoleMeta({ par: nextPar })
                      }
                    />
                  </div>

                  {/* Optional Compact Stroke Index (1–18) Picker */}
                  <Show when={editingStrokeIndex()}>
                    <div class="p-2.5 rounded-2xl bg-ch-inset border border-ch-border space-y-2 animate-ch-pop">
                      <div class="grid grid-cols-9 gap-1">
                        <For each={Array.from({ length: 18 }, (_, i) => i + 1)}>
                          {(si) => (
                            <button
                              type="button"
                              onClick={() =>
                                handleChangeHoleMeta({ handicap: si })
                              }
                              class={`py-1 rounded-lg font-score text-xs font-extrabold border transition-colors cursor-pointer ${
                                currentHoleMeta().handicap === si
                                  ? 'bg-ch-gold text-ch-gold-ink border-ch-gold-deep'
                                  : 'bg-ch-surface text-ch-muted border-ch-border hover:text-ch-ink'
                              }`}
                            >
                              {si}
                            </button>
                          )}
                        </For>
                      </div>
                    </div>
                  </Show>

                  <div class="space-y-2">
                    <For each={m().players}>
                      {(p) => {
                        const entry = () =>
                          ev().holeScores[currentHole()]?.[p.id];
                        const gross = () => entry()?.gross;
                        const putts = () => entry()?.putts;
                        const pops = () =>
                          strokesOnHole(
                            effHandicaps()[p.id] || 0,
                            currentHole(),
                            holeMetaList(),
                          );
                        const netVal = () =>
                          gross() !== undefined ? gross()! - pops() : undefined;
                        const par = () => currentHoleMeta().par;
                        const holdsSnake = () =>
                          ev().gameEvaluations.find(
                            (g) => g.gameType === 'snake',
                          )?.extra?.snakeHolderId === p.id;
                        const netTotal = () =>
                          ev().combined.netByPlayer[p.id] || 0;

                        return (
                          <div class="p-3 rounded-2xl bg-ch-inset border-[1.5px] border-ch-border flex items-center justify-between gap-2">
                            <div class="flex items-center gap-2.5 min-w-0 flex-1">
                              <PlayerAvatar
                                name={p.displayName}
                                size="sm"
                                badge={holdsSnake() ? '🐍' : undefined}
                              />
                              <div class="min-w-0 flex-1">
                                <div class="flex items-center gap-1.5">
                                  <Show when={p.teamId}>
                                    <TeamBadge teamId={p.teamId} />
                                  </Show>
                                  <span class="font-display font-bold text-sm text-ch-ink truncate">
                                    {p.displayName}
                                  </span>
                                  <Show when={pops() > 0}>
                                    <span
                                      class="text-ch-turf text-xs font-black tracking-tighter"
                                      title={`Receives ${pops()} stroke(s)`}
                                    >
                                      {'•'.repeat(Math.min(3, pops()))}
                                    </span>
                                  </Show>
                                </div>
                                <div class="text-[11px] text-ch-muted flex items-center gap-2 mt-0.5 font-score">
                                  <span>
                                    Net:{' '}
                                    <strong class="text-ch-ink">
                                      {netVal() ?? '—'}
                                    </strong>
                                  </span>
                                  <span
                                    class={`font-extrabold ${
                                      netTotal() > 0
                                        ? 'text-ch-turf'
                                        : netTotal() < 0
                                          ? 'text-ch-coral'
                                          : 'text-ch-subtle'
                                    }`}
                                  >
                                    {formatAmount(netTotal(), m().stakeSymbol)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Tactile Score Stepper + Authentic Scorecard Glyph */}
                            <div class="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updatePlayerHoleScore(p.id, {
                                    gross: (gross() ?? par() + 1) - 1,
                                  })
                                }
                                class="ch-btn-3d w-9 h-9 rounded-xl bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] text-ch-ink font-black text-lg flex items-center justify-center"
                              >
                                −
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  gross() === undefined &&
                                  updatePlayerHoleScore(p.id, { gross: par() })
                                }
                                class="w-10 flex items-center justify-center"
                              >
                                <ScoreGlyph
                                  score={gross()}
                                  par={par()}
                                  size="md"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updatePlayerHoleScore(p.id, {
                                    gross: (gross() ?? par() - 1) + 1,
                                  })
                                }
                                class="ch-btn-3d w-9 h-9 rounded-xl bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] text-ch-ink font-black text-lg flex items-center justify-center"
                              >
                                +
                              </button>
                            </div>

                            <Show when={snakeGame() || junkGame()}>
                              <Chip
                                size="xs"
                                tone={(putts() ?? 0) >= 3 ? 'coral' : 'gold'}
                                active={(putts() ?? 0) >= 3}
                                onClick={() => {
                                  const nextPutt =
                                    putts() === undefined
                                      ? 2
                                      : putts()! >= 4
                                        ? 1
                                        : putts()! + 1;
                                  updatePlayerHoleScore(p.id, {
                                    putts: nextPutt,
                                  });
                                }}
                              >
                                {putts() !== undefined
                                  ? `${putts()}P`
                                  : 'Putts'}
                              </Chip>
                            </Show>
                          </div>
                        );
                      }}
                    </For>
                  </div>

                  {/* Prev / Next Hole Navigation */}
                  <div class="flex items-center justify-between pt-2">
                    <Button
                      variant="surface"
                      size="sm"
                      disabled={currentHole() <= 1}
                      onClick={() => setCurrentHole((h) => Math.max(1, h - 1))}
                    >
                      ← Hole {currentHole() - 1}
                    </Button>
                    <Show
                      when={currentHole() < m().holesCount}
                      fallback={
                        <Button
                          variant="turf"
                          size="sm"
                          onClick={handleFinishRound}
                        >
                          19th-Hole Tally 🏆 →
                        </Button>
                      }
                    >
                      <Button
                        variant="gold"
                        size="sm"
                        onClick={() =>
                          setCurrentHole((h) => Math.min(m().holesCount, h + 1))
                        }
                      >
                        Hole {currentHole() + 1} →
                      </Button>
                    </Show>
                  </div>
                </Card>

                {/* ── CONTEXTUAL: WOLF PICKER ───────────────────────────── */}
                <Show when={wolfGame() && currentWolfPlayer()}>
                  {(wp) => (
                    <Card tone="gold" padding="md" class="space-y-2.5">
                      <SectionHeader
                        title={`🐺 Wolf on #${currentHole()}: ${wp().displayName}`}
                        tone="gold"
                        rightSlot={
                          <Show when={currentWolfPick()}>
                            {(pk) => (
                              <Badge tone="turf" size="xs">
                                {String(pk().mode).toUpperCase()}
                              </Badge>
                            )}
                          </Show>
                        }
                      />
                      <div class="flex flex-wrap gap-1.5">
                        <For each={m().players.filter((p) => p.id !== wp().id)}>
                          {(partner) => (
                            <Chip
                              size="sm"
                              tone="turf"
                              active={
                                currentWolfPick()?.mode === 'partner' &&
                                Number(currentWolfPick()?.partnerPlayerId) ===
                                  partner.id
                              }
                              onClick={() =>
                                handleWolfPick('partner', partner.id)
                              }
                            >
                              Pick {partner.displayName}
                            </Chip>
                          )}
                        </For>
                        <Chip
                          size="sm"
                          tone="gold"
                          active={currentWolfPick()?.mode === 'lone'}
                          onClick={() => handleWolfPick('lone')}
                        >
                          🐺 Lone Wolf (2x)
                        </Chip>
                        <Chip
                          size="sm"
                          tone="coral"
                          active={currentWolfPick()?.mode === 'blind'}
                          onClick={() => handleWolfPick('blind')}
                        >
                          🔥 Blind Wolf (3x)
                        </Chip>
                      </div>
                    </Card>
                  )}
                </Show>

                {/* ── CONTEXTUAL: BANKER WAGERS ─────────────────────────── */}
                <Show when={bankerGame()}>
                  {(bg) => {
                    const bankerPlayer = () =>
                      m().players[(currentHole() - 1) % m().players.length];
                    return (
                      <Card tone="gold" padding="md" class="space-y-2">
                        <SectionHeader
                          title={`🏦 Banker on #${currentHole()}: ${bankerPlayer()?.displayName}`}
                          tone="gold"
                          rightSlot={
                            <Button
                              variant="coral"
                              size="xs"
                              onClick={() =>
                                emitEvent({
                                  holeNumber: currentHole(),
                                  eventType: 'banker_bet',
                                  actorPlayerId: bankerPlayer()?.id ?? null,
                                  payload: {
                                    gameId: bg().id,
                                    holeNumber: currentHole(),
                                    bankerPlayerId: bankerPlayer()?.id,
                                    bankerPressed: true,
                                  },
                                })
                              }
                            >
                              Press All (2x)
                            </Button>
                          }
                        />
                        <p class="text-xs text-ch-muted">
                          Default bet{' '}
                          {formatUnsignedAmount(
                            bg().config.stake,
                            m().stakeSymbol,
                          )}{' '}
                          vs Banker
                          {bg().config.parThreeDouble &&
                          currentHoleMeta().par === 3
                            ? ' · Par-3 Auto 2x Active!'
                            : ''}
                        </p>
                      </Card>
                    );
                  }}
                </Show>

                {/* ── CONTEXTUAL: BINGO BANGO BONGO ─────────────────────── */}
                <Show when={bbbGame()}>
                  <Card tone="turf" padding="md" class="space-y-2.5">
                    <SectionHeader
                      title={`🎯 Bingo · Bango · Bongo (#${currentHole()})`}
                      tone="turf"
                    />
                    <div class="grid grid-cols-3 gap-2">
                      {(['bingo', 'bango', 'bongo'] as const).map((slot) => (
                        <Select
                          label={slot.toUpperCase()}
                          onChange={(e) =>
                            emitEvent({
                              holeNumber: currentHole(),
                              eventType: 'bbb_award',
                              actorPlayerId: myPlayer()?.id ?? null,
                              payload: {
                                holeNumber: currentHole(),
                                [slot]: e.currentTarget.value
                                  ? Number(e.currentTarget.value)
                                  : null,
                              },
                            })
                          }
                        >
                          <option value="">—</option>
                          <For each={m().players}>
                            {(p) => (
                              <option value={String(p.id)}>
                                {p.displayName}
                              </option>
                            )}
                          </For>
                        </Select>
                      ))}
                    </div>
                  </Card>
                </Show>

                {/* ── CONTEXTUAL: SCOTCH PROX ───────────────────────────── */}
                <Show when={scotchGame()}>
                  <Card
                    tone="gold"
                    padding="sm"
                    class="flex items-center justify-between gap-2"
                  >
                    <span class="text-xs font-display font-extrabold text-ch-gold">
                      🥃 Scotch Prox (1 pt) on #{currentHole()}
                    </span>
                    <div class="w-36">
                      <Select
                        onChange={(e) =>
                          emitEvent({
                            holeNumber: currentHole(),
                            eventType: 'scotch_award',
                            actorPlayerId: myPlayer()?.id ?? null,
                            payload: {
                              holeNumber: currentHole(),
                              proxPlayerId: e.currentTarget.value
                                ? Number(e.currentTarget.value)
                                : null,
                            },
                          })
                        }
                      >
                        <option value="">None</option>
                        <For each={m().players}>
                          {(p) => (
                            <option value={String(p.id)}>
                              {p.displayName}
                            </option>
                          )}
                        </For>
                      </Select>
                    </div>
                  </Card>
                </Show>

                {/* ── CONTEXTUAL: JUNK / DOTS QUICK CHIPS ───────────────── */}
                <Show when={junkGame()}>
                  {(jg) => {
                    const manualJunks = () =>
                      JUNK_DEFINITIONS.filter(
                        (d) =>
                          d.mode !== 'auto' &&
                          (jg().config.junkTypes || []).includes(d.type) &&
                          (!d.par3Only || currentHoleMeta().par === 3),
                      );
                    return (
                      <Show when={manualJunks().length > 0}>
                        <Card tone="turf" padding="md" class="space-y-2.5">
                          <SectionHeader
                            title={`🎯 Junk / Dots on Hole #${currentHole()}`}
                            tone="turf"
                          />
                          <div class="space-y-2">
                            <For each={m().players}>
                              {(p) => (
                                <div class="flex items-center gap-2 flex-wrap">
                                  <span class="text-xs font-display font-bold text-ch-ink w-20 truncate">
                                    {p.displayName}
                                  </span>
                                  <For each={manualJunks()}>
                                    {(jd) => (
                                      <Chip
                                        size="xs"
                                        tone="turf"
                                        active={hasJunkOnCurrentHole(
                                          p.id,
                                          jd.type,
                                        )}
                                        onClick={() =>
                                          toggleJunk(p.id, jd.type)
                                        }
                                      >
                                        {jd.emoji} {jd.label}
                                      </Chip>
                                    )}
                                  </For>
                                </div>
                              )}
                            </For>
                          </div>
                        </Card>
                      </Show>
                    );
                  }}
                </Show>
              </Show>

              {/* ══════════════════════════════════════════════════════
                  TAB 2: FULL GROUP SCORECARD
                 ══════════════════════════════════════════════════════ */}
              <Show when={activeTab() === 'scorecard'}>
                <MatchScorecard
                  match={m()}
                  holeScores={ev().holeScores}
                  netByPlayer={ev().combined.netByPlayer}
                  currentHole={currentHole()}
                  onSelectHole={(h) => {
                    setCurrentHole(h);
                    setActiveTab('hole');
                  }}
                />
              </Show>

              {/* ══════════════════════════════════════════════════════
                  TAB 3: LIVE TALLY & BET STANDINGS INSPECTOR
                 ══════════════════════════════════════════════════════ */}
              <Show when={activeTab() === 'tally'}>
                <div class="space-y-4">
                  {/* Overall Combined Standings */}
                  <Card tone="gold" padding="md" class="space-y-2.5">
                    <SectionHeader
                      title={`Overall Standings (${ev().holesCompleted}/${m().holesCount} holes)`}
                      tone="gold"
                    />
                    <div class="space-y-1.5">
                      <For
                        each={[...m().players].sort(
                          (a, b) =>
                            (ev().combined.netByPlayer[b.id] || 0) -
                            (ev().combined.netByPlayer[a.id] || 0),
                        )}
                      >
                        {(p, idx) => (
                          <LeaderboardRow
                            rank={idx() + 1}
                            name={p.displayName}
                            subtitle={`HCP ${p.handicap}${p.teamId ? ` · Team ${p.teamId}` : ''}`}
                            valueText={formatAmount(
                              ev().combined.netByPlayer[p.id] || 0,
                              m().stakeSymbol,
                            )}
                            numericValue={ev().combined.netByPlayer[p.id] || 0}
                          />
                        )}
                      </For>
                    </div>
                  </Card>

                  {/* Inspect Individual Bets */}
                  <div class="space-y-2.5">
                    <SectionHeader title="Inspect Active Bets" />
                    <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      <For
                        each={ev().gameEvaluations.filter((g) => !g.isSideBet)}
                      >
                        {(ge) => (
                          <Chip
                            size="sm"
                            tone="gold"
                            active={inspectedGameId() === ge.gameId}
                            onClick={() => {
                              setInspectedSideBetId(null);
                              setInspectedGameId(ge.gameId);
                            }}
                          >
                            🏆 {ge.name}
                          </Chip>
                        )}
                      </For>

                      <For
                        each={ev().gameEvaluations.filter((g) => g.isSideBet)}
                      >
                        {(ge) => (
                          <Chip
                            size="sm"
                            tone="turf"
                            active={inspectedGameId() === ge.gameId}
                            onClick={() => {
                              setInspectedSideBetId(null);
                              setInspectedGameId(ge.gameId);
                            }}
                          >
                            ↳ {ge.name}
                          </Chip>
                        )}
                      </For>

                      <For each={activeSideBetsForBanner()}>
                        {(sb) => (
                          <Chip
                            size="sm"
                            tone="azalea"
                            active={inspectedSideBetId() === sb.sideBetId}
                            onClick={() => {
                              setInspectedGameId(null);
                              setInspectedSideBetId(sb.sideBetId);
                            }}
                          >
                            🎲 {sb.title}
                          </Chip>
                        )}
                      </For>
                    </div>

                    <ActiveBetPanel
                      match={m()}
                      isAdmin={isMatchAdmin()}
                      selectedGame={(() => {
                        const gid = inspectedGameId();
                        if (!gid) return null;
                        const g = m().games.find((x) => x.id === gid);
                        const ge = ev().gameEvaluations.find(
                          (x) => x.gameId === gid,
                        );
                        return g && ge ? { game: g, evaluation: ge } : null;
                      })()}
                      selectedSideBet={(() => {
                        const sbid = inspectedSideBetId();
                        if (!sbid) return null;
                        const sb = m().sideBets.find((x) => x.id === sbid);
                        const sbe = ev().sideBetEvaluations.find(
                          (x) => x.sideBetId === sbid,
                        );
                        return sb && sbe
                          ? { sideBet: sb, evaluation: sbe }
                          : null;
                      })()}
                      onUpdateSideBet={async (sbId, attrs) => {
                        const updated = await BetsStore.updateSideBet(
                          m().id!,
                          sbId,
                          attrs,
                        );
                        if (updated) setMatch(updated);
                      }}
                      onVoidGame={(g) =>
                        setVoidTarget({ type: 'game', gameId: g.id, name: g.name })
                      }
                      onVoidSideBet={async (sb) => {
                        const updated = await BetsStore.updateSideBet(
                          m().id!,
                          sb.id,
                          { status: 'cancelled', winner_player_ids: [] },
                        );
                        if (updated) {
                          setMatch(updated);
                          flashToast(`🚫 Voided side bet: ${sb.title}`);
                        }
                      }}
                    />

                    <Show
                      when={
                        isMatchAdmin() &&
                        m().status !== 'completed' &&
                        m().status !== 'voided'
                      }
                    >
                      <div class="pt-2">
                        <Button
                          variant="outline"
                          size="sm"
                          fullWidth
                          class="text-ch-coral border-ch-coral/35 hover:bg-ch-coral/10"
                          onClick={() => setVoidTarget({ type: 'match' })}
                        >
                          🚫 Cancel / Void Entire Match (Clear Slate to $0)
                        </Button>
                      </div>
                    </Show>
                  </div>
                </div>
              </Show>

              {/* ── FINISH / END EARLY MODAL ─────────────────────────── */}
              <Modal
                open={showFinishModal()}
                onClose={() => setShowFinishModal(false)}
                tone={ev().holesCompleted < m().holesCount ? 'gold' : 'default'}
                eyebrow={`${ev().holesCompleted} of ${m().holesCount} holes scored`}
                title={
                  ev().holesCompleted < m().holesCount
                    ? 'Ending Round Early?'
                    : 'Finish Round & Tally'
                }
              >
                {(() => {
                  const isEarly = () => ev().holesCompleted < m().holesCount;
                  const openManualCount = () =>
                    m().sideBets.filter(
                      (sb) =>
                        (sb.status === 'active' || sb.status === 'proposed') &&
                        !sb.autoResolveRule,
                    ).length;

                  return (
                    <div class="space-y-3">
                      <Show when={openManualCount() > 0}>
                        <AlertBanner
                          tone="gold"
                          icon="⚠️"
                          description={`You still have ${openManualCount()} open manual side bet${openManualCount() === 1 ? '' : 's'} not settled yet.`}
                        />
                      </Show>

                      <p class="text-xs text-ch-muted leading-relaxed">
                        {isEarly()
                          ? 'You haven’t finished all configured holes yet. Finalize and lock the current standings as-is, or void & archive the match to clear the slate ($0 for everyone).'
                          : 'Finalizing permanently locks this match into everyone’s P&L history and revokes the join code.'}
                      </p>

                      <div class="space-y-2">
                        <ActionRow
                          icon="🏆"
                          tone="turf"
                          title={
                            isEarly()
                              ? `Finish & Settle (${ev().holesCompleted}/${m().holesCount} Holes)`
                              : 'Finish & Lock Match'
                          }
                          subtitle="Permanently finalize standings and go to the 19th-Hole Summary"
                          onClick={confirmCompleteMatch}
                        />

                        <Show when={isEarly() && isMatchAdmin()}>
                          <ActionRow
                            icon="🪦"
                            tone="coral"
                            title="Void & Archive Match"
                            subtitle="Clear the slate ($0 for everyone) and move to Graveyard"
                            badge="$0"
                            onClick={() => {
                              setShowFinishModal(false);
                              setVoidTarget({ type: 'match' });
                            }}
                          />
                        </Show>
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        fullWidth
                        onClick={() => setShowFinishModal(false)}
                      >
                        Keep Playing
                      </Button>
                    </div>
                  );
                })()}
              </Modal>

              <VoidModal
                open={Boolean(voidTarget())}
                title={
                  voidTarget()?.type === 'game'
                    ? `Void "${(voidTarget() as any).name}"?`
                    : `Void "${m().name}"?`
                }
                description={
                  voidTarget()?.type === 'game'
                    ? 'Clears the slate ($0 for everyone) for this specific bet while keeping the rest of the round active.'
                    : 'Cancels every bet and side bet in this match ($0 for everyone), revokes the join code, and tombstones it in the Graveyard. Completed matches can never be voided.'
                }
                onClose={() => setVoidTarget(null)}
                onConfirm={async (reason) => {
                  const target = voidTarget();
                  if (!target || !m().id) return;
                  if (target.type === 'game') {
                    const updated = await BetsStore.voidGame(
                      m().id!,
                      target.gameId,
                      reason,
                    );
                    if (updated) {
                      setMatch(updated);
                      flashToast(`🚫 Voided "${target.name}" ($0)`);
                    }
                  } else {
                    await BetsStore.voidMatch(m(), reason);
                    navigate('/bets/history');
                  }
                }}
              />

              {/* ── Sticky Bottom Escalation & Side Bet Bar ───────────── */}
              <div class="fixed bottom-0 inset-x-0 z-40 bg-ch-surface/95 backdrop-blur-md border-t-[1.5px] border-ch-border p-2.5">
                <div class="max-w-lg mx-auto grid grid-cols-4 gap-2">
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => setShowPressModal(true)}
                  >
                    ⚡ Press
                  </Button>
                  <Button
                    variant="surface"
                    size="sm"
                    onClick={() => setShowDoubleModal(true)}
                  >
                    🔥 2x
                  </Button>
                  <Button
                    variant="coral"
                    size="sm"
                    onClick={() => setShowHammerModal(true)}
                  >
                    🔨 Hammer
                  </Button>
                  <Button
                    variant="azalea"
                    size="sm"
                    onClick={() => setShowSideBetDrawer(true)}
                  >
                    🎲 Side Bet
                  </Button>
                </div>
              </div>

              {/* ── PRESS MODAL ───────────────────────────────────────── */}
              <Modal
                open={showPressModal()}
                onClose={() => setShowPressModal(false)}
                tone="gold"
                eyebrow={`Hole #${currentHole()}`}
                title="⚡ Call a Press"
              >
                <p class="text-xs text-ch-muted">
                  Starts a fresh All-Square parallel bet from Hole #
                  {currentHole()} forward while the original bet keeps running.
                </p>
                <Select
                  label="Game"
                  value={String(pressGameId())}
                  onChange={(e) =>
                    setPressGameId(Number(e.currentTarget.value))
                  }
                >
                  <For each={m().games}>
                    {(g) => <option value={String(g.id)}>{g.name}</option>}
                  </For>
                </Select>
                <div class="space-y-1.5">
                  <label class="block text-xs font-bold text-ch-muted">
                    Segment
                  </label>
                  <div class="grid grid-cols-2 gap-1.5">
                    {[
                      { k: 'front', l: 'Front 9' },
                      { k: 'back', l: 'Back 9' },
                      { k: 'overall', l: 'Overall' },
                      { k: 'main', l: 'Match' },
                    ].map((s) => (
                      <Chip
                        size="sm"
                        tone="gold"
                        class="justify-center"
                        active={pressSegmentKey() === s.k}
                        onClick={() => setPressSegmentKey(s.k)}
                      >
                        {s.l}
                      </Chip>
                    ))}
                  </div>
                </div>
                <ToggleRow
                  label="✈️ Air Press"
                  description={`1-hole theatrical press on Hole #${currentHole()}`}
                  checked={pressIsAir()}
                  onChange={setPressIsAir}
                  tone="gold"
                />
                <div class="grid grid-cols-2 gap-2">
                  <Button
                    variant="surface"
                    onClick={() => setShowPressModal(false)}
                  >
                    Cancel
                  </Button>
                  <Button variant="gold" onClick={handleCallPress}>
                    ⚡ Press!
                  </Button>
                </div>
              </Modal>

              {/* ── DOUBLE DOWN MODAL ─────────────────────────────────── */}
              <Modal
                open={showDoubleModal()}
                onClose={() => setShowDoubleModal(false)}
                tone="gold"
                eyebrow={`From Hole #${currentHole()}`}
                title="🔥 Double Down (2x)"
              >
                <p class="text-xs text-ch-muted">
                  Doubles the stake going forward from Hole #{currentHole()} —
                  completed holes stay untouched.
                </p>
                <Select
                  label="Target Game"
                  value={String(targetGameId())}
                  onChange={(e) =>
                    setTargetGameId(Number(e.currentTarget.value))
                  }
                >
                  <For each={m().games}>
                    {(g) => <option value={String(g.id)}>{g.name}</option>}
                  </For>
                </Select>
                <div class="grid grid-cols-2 gap-2">
                  <Button
                    variant="surface"
                    onClick={() => setShowDoubleModal(false)}
                  >
                    Cancel
                  </Button>
                  <Button variant="gold" onClick={handleDoubleDown}>
                    🔥 Double (2x)
                  </Button>
                </div>
              </Modal>

              {/* ── HAMMER MODAL ──────────────────────────────────────── */}
              <Modal
                open={showHammerModal()}
                onClose={() => setShowHammerModal(false)}
                tone="coral"
                eyebrow={`Hole #${currentHole()} Dare`}
                title="🔨 Throw the Hammer!"
              >
                <p class="text-xs text-ch-muted">
                  Double the current hole mid-play! Opponents must either Accept
                  at 2x stakes or Fold and concede the hole immediately.
                </p>
                <Select
                  label="Target Game"
                  value={String(targetGameId())}
                  onChange={(e) =>
                    setTargetGameId(Number(e.currentTarget.value))
                  }
                >
                  <For each={m().games}>
                    {(g) => <option value={String(g.id)}>{g.name}</option>}
                  </For>
                </Select>
                <div class="grid grid-cols-2 gap-2">
                  <Button
                    variant="surface"
                    onClick={() => setShowHammerModal(false)}
                  >
                    Cancel
                  </Button>
                  <Button variant="coral" onClick={handleThrowHammer}>
                    🔨 THROW HAMMER
                  </Button>
                </div>
              </Modal>

              {/* ── THROW-IN SIDE BET DRAWER ──────────────────────────── */}
              <Show when={showSideBetDrawer()}>
                <SideBetDrawer
                  match={m()}
                  currentHole={currentHole()}
                  currentPlayerId={myPlayer()?.id ?? m().players[0]?.id ?? 1}
                  onClose={() => setShowSideBetDrawer(false)}
                  onCreateSideBet={async (attrs) => {
                    const updated = await BetsStore.addSideBet(m().id!, attrs);
                    if (updated) {
                      setMatch(updated);
                      flashToast(`🎲 Threw side bet: ${attrs.title}`);
                    }
                  }}
                  onUpdateSideBet={async (sbId, attrs) => {
                    const updated = await BetsStore.updateSideBet(
                      m().id!,
                      sbId,
                      attrs,
                    );
                    if (updated) setMatch(updated);
                  }}
                  onAddSubGame={async (gamePayload) => {
                    const updated = await BetsStore.addSubGame(
                      m().id!,
                      gamePayload,
                    );
                    if (updated) {
                      setMatch(updated);
                      flashToast(`🔥 Added ${gamePayload.name} underneath!`);
                    }
                  }}
                />
              </Show>
            </>
          );
        }}
      </Show>
    </PageShell>
  );
}
