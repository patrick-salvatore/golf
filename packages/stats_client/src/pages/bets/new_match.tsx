import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { useNavigate, useSearchParams } from '@solidjs/router';
import { useAuth } from '~/context/auth_provider';
import { useAppContext } from '~/context/app_provider';
import * as userApi from '~/api/users';
import * as betsApi from '~/api/bets';
import type { BetSeriesRecord } from '~/bets/bets_db';
import { CoursesLocalStore } from '~/lib/local/courses';
import {
  extractCourseTees,
  STANDARD_TEES,
  type CourseTeeOption,
} from '~/lib/course_tees';
import type { LocalCourse } from '~/lib/local/types';
import type { ServerUser } from '~/lib/server/types';
import { BetsStore } from '~/bets/bets_store';
import {
  formatUnsignedAmount,
  freeformHoleMeta,
  GAME_CATALOG_MAP,
  JUNK_DEFINITIONS,
  STAKE_UNITS,
  type GameConfig,
  type GameType,
  type HoleMeta,
  type JunkType,
  type ScoringMode,
  type StakeUnit,
} from '~/bets/engine';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Chip,
  GameTypeIllustration,
  GoldCoinIcon,
  Input,
  Modal,
  PageShell,
  PlayerAvatar,
  SectionHeader,
  Select,
  TeamBadge,
  ToggleRow,
  TrophyIcon,
} from '~/components/ui';

type SetupView = 'summary' | 'edit_name' | 'edit_pot' | 'players' | 'game_type' | 'game_config';

interface DraftPlayer {
  tempId: string;
  userId?: number | null;
  username?: string | null;
  guestName?: string | null;
  displayName: string;
  handicap: number;
  teamId: string | null;
}

const MAIN_GAME_TYPES: GameType[] = [
  'match_play',
  'nassau',
  'stroke_play',
  'stableford',
  'skins',
  'banker',
  'wolf',
  'sixes',
  'nines',
  'vegas',
  'best_ball',
  'high_low',
  'scotch',
  'quota',
  'defender',
  'acey_deucey',
];

const QUICK_BUYINS = [5, 10, 20, 50, 100, 200];

function defaultMatchTitle(): string {
  const day = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  return `${day} Match`;
}

export default function NewMatch() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams<{ seriesId?: string }>();
  const { user } = useAuth();
  const { activeRound } = useAppContext();

  const [view, setView] = createSignal<SetupView>('summary');

  // Match core fields
  const [matchName, setMatchName] = createSignal(defaultMatchTitle());
  const [courses, setCourses] = createSignal<LocalCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = createSignal<number | null>(null);
  const [selectedCourseObj, setSelectedCourseObj] = createSignal<LocalCourse | null>(null);
  const [availableTees, setAvailableTees] = createSignal<CourseTeeOption[]>([]);
  const [selectedTeeId, setSelectedTeeId] = createSignal<string | null>(null);
  const [selectedTeeName, setSelectedTeeName] = createSignal<string | null>('White');
  const [selectedTeeColor, setSelectedTeeColor] = createSignal<string | null>('white');
  const [courseName, setCourseName] = createSignal('');
  const [holesCount, setHolesCount] = createSignal<9 | 18>(18);
  const [holeMeta, setHoleMeta] = createSignal<HoleMeta[]>(freeformHoleMeta(18));
  const [stakeUnit, setStakeUnit] = createSignal<StakeUnit>('dollars');
  const [stakeSymbol, setStakeSymbol] = createSignal('$');
  const [buyInPerPlayer, setBuyInPerPlayer] = createSignal<number>(20);
  const [linkStatsRound, setLinkStatsRound] = createSignal(false);

  // Series linking (optional multi-round carryover tab)
  const [seriesList, setSeriesList] = createSignal<BetSeriesRecord[]>([]);
  const [selectedSeriesId, setSelectedSeriesId] = createSignal<number | null>(null);
  const [showNewSeriesInput, setShowNewSeriesInput] = createSignal(false);
  const [newSeriesName, setNewSeriesName] = createSignal('');
  const [creatingSeries, setCreatingSeries] = createSignal(false);

  // Players & handicaps
  const [players, setPlayers] = createSignal<DraftPlayer[]>([]);
  const [useTeams, setUseTeams] = createSignal(false);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [searchResults, setSearchResults] = createSignal<ServerUser[]>([]);
  const [searching, setSearching] = createSignal(false);
  const [guestName, setGuestName] = createSignal('');
  const [guestHcp, setGuestHcp] = createSignal('12');
  const [handicapAllowance, setHandicapAllowance] = createSignal(1.0);
  const [offLowMan, setOffLowMan] = createSignal(true);

  // Main Game definition
  const [gameConfigured, setGameConfigured] = createSignal(false);
  const [selectedGameType, setSelectedGameType] = createSignal<GameType>('nassau');
  const [teamMode, setTeamMode] = createSignal(false); // false = 1v1, true = 2v2
  const [scoringMode, setScoringMode] = createSignal<ScoringMode>('net');
  const [matchPayoutMode, setMatchPayoutMode] = createSignal<'flat' | 'per_hole'>('flat');
  // Nassau Front/Back prize input (string so empty = equal thirds!)
  const [ninePrizeInput, setNinePrizeInput] = createSignal<string>('');
  // Per-hole / per-unit stake for Skins / Wolf / Vegas / Per-Hole Match Play
  const [unitStake, setUnitStake] = createSignal<number>(5);
  const [allowPresses, setAllowPresses] = createSignal(true);
  const [autoPressAt, setAutoPressAt] = createSignal<number>(2);
  // Format-specific toggles
  const [carryovers, setCarryovers] = createSignal(true);
  const [validateCarryover, setValidateCarryover] = createSignal(false);
  const [backNineDouble, setBackNineDouble] = createSignal(false);
  const [skinsBirdieStake, setSkinsBirdieStake] = createSignal<string>('');
  const [skinsEagleStake, setSkinsEagleStake] = createSignal<string>('');
  const [birdieFlip, setBirdieFlip] = createSignal(true);
  const [eagleDoubleFlip, setEagleDoubleFlip] = createSignal(true);

  // Optional stacked side games
  const [enableJunk, setEnableJunk] = createSignal(false);
  const [junkStake, setJunkStake] = createSignal(1);
  const [junkBirdieStake, setJunkBirdieStake] = createSignal<string>('5');
  const [junkEagleStake, setJunkEagleStake] = createSignal<string>('10');
  const [junkTypes, setJunkTypes] = createSignal<JunkType[]>([
    'birdie',
    'eagle',
    'greenie',
    'sandy',
    'barkie',
  ]);
  const [enableSnake, setEnableSnake] = createSignal(false);
  const [snakeStake, setSnakeStake] = createSignal(5);
  const [snakeMode, setSnakeMode] = createSignal<'flat' | 'escalating' | 'doubling'>('escalating');
  const [enableRabbit, setEnableRabbit] = createSignal(false);
  const [rabbitStake, setRabbitStake] = createSignal(5);

  // Game Type screen helpers
  const [showMascotTip, setShowMascotTip] = createSignal(true);
  const [filterRecommended, setFilterRecommended] = createSignal(false);
  const [showAllFormats, setShowAllFormats] = createSignal(false);
  const [infoGameType, setInfoGameType] = createSignal<GameType | null>(null);

  const [creating, setCreating] = createSignal(false);
  const [error, setError] = createSignal('');

  onMount(async () => {
    const me = user();
    if (me) {
      setPlayers([
        {
          tempId: 'p-me',
          userId: me.serverId ?? me.id ?? null,
          username: me.username,
          displayName: me.display_name || me.displayName || me.username,
          handicap: Number(me.handicap_index ?? me.handicapIndex ?? 0),
          teamId: null,
        },
      ]);
    }

    try {
      const localCourses = await CoursesLocalStore.getAll();
      setCourses(localCourses);
      // Also pull published courses from server in background if online
      CoursesLocalStore.search('')
        .then((synced) => {
          if (synced.length > 0) setCourses(synced);
        })
        .catch(() => {});
    } catch {
      // ignore
    }

    const ar = activeRound();
    if (ar) {
      setCourseName(ar.courseName);
      setLinkStatsRound(true);
    }

    try {
      const users = await userApi.searchUsers('');
      setSearchResults(users.filter((u) => u.username !== me?.username));
    } catch {
      // offline
    }

    try {
      const loadedSeries = await betsApi.listSeries();
      setSeriesList(loadedSeries);
      if (searchParams.seriesId) {
        const sid = Number(searchParams.seriesId);
        if (!Number.isNaN(sid) && loadedSeries.some((s) => s.id === sid)) {
          setSelectedSeriesId(sid);
        }
      }
    } catch {
      // offline
    }
  });

  const handleQuickCreateSeries = async (e: Event) => {
    e.preventDefault();
    const name = newSeriesName().trim();
    if (!name) return;
    setCreatingSeries(true);
    try {
      const created = await betsApi.createSeries({
        name,
        stake_unit: stakeUnit(),
        stake_symbol: stakeSymbol(),
        carryover_enabled: true,
      });
      setSeriesList((prev) => [created, ...prev]);
      setSelectedSeriesId(created.id);
      setNewSeriesName('');
      setShowNewSeriesInput(false);
    } catch {
      setError('Could not create series right now.');
    } finally {
      setCreatingSeries(false);
    }
  };

  // ── Pot Math (Matches IMG_5136 / IMG_5138 / IMG_5139 / IMG_5140!) ─────────
  const playerCount = createMemo(() => Math.max(1, players().length));
  const effectivePotPlayers = createMemo(() => Math.max(2, players().length));
  const totalPot = createMemo(
    () => Math.round(buyInPerPlayer() * effectivePotPlayers() * 100) / 100,
  );

  // Nassau Front/Back prize & Overall prize derived from totalPot!
  const equalThirdPrize = createMemo(() => Math.round((totalPot() / 3) * 100) / 100);
  const nassauNinePrize = createMemo(() => {
    const raw = ninePrizeInput().trim();
    if (raw === '') return equalThirdPrize();
    const num = Number(raw);
    if (Number.isNaN(num) || num < 0) return equalThirdPrize();
    return Math.min(num, totalPot() / 2);
  });
  const nassauOverallPrize = createMemo(() => {
    const rest = Math.round((totalPot() - nassauNinePrize() * 2) * 100) / 100;
    return Math.max(0, rest);
  });

  // ── Helpers ───────────────────────────────────────────────────────────────

  const applyTeeOption = (tee: CourseTeeOption) => {
    setSelectedTeeId(tee.id);
    setSelectedTeeName(tee.name);
    setSelectedTeeColor(tee.color);
    if (tee.holes.length > 0) {
      setHoleMeta(tee.holes);
    }
  };

  const handleSelectCourse = async (courseIdStr: string) => {
    if (!courseIdStr) {
      setSelectedCourseId(null);
      setSelectedCourseObj(null);
      setAvailableTees([]);
      setSelectedTeeId(null);
      setHoleMeta(freeformHoleMeta(holesCount()));
      return;
    }
    const c = courses().find(
      (x) => String(x.id) === courseIdStr || String(x.serverId) === courseIdStr,
    );
    if (!c) return;
    setSelectedCourseId(c.serverId ?? c.id ?? null);
    setCourseName(c.name);

    // Hydrate full holeDefinitions (local first, then server if needed)
    let hydrated = c.id ? await CoursesLocalStore.getById(c.id) : c;
    if ((!hydrated?.holeDefinitions || hydrated.holeDefinitions.length === 0) && c.serverId) {
      try {
        hydrated = await CoursesLocalStore.fetchById(c.serverId);
      } catch {
        // offline fallback
      }
    }
    setSelectedCourseObj(hydrated ?? c);

    const tees = extractCourseTees(hydrated ?? c, holesCount());
    setAvailableTees(tees);
    if (tees.length > 0) {
      applyTeeOption(tees[0]);
    } else {
      setHoleMeta(freeformHoleMeta(holesCount()));
    }
  };

  const handleHolesChange = (count: 9 | 18) => {
    setHolesCount(count);
    const course = selectedCourseObj();
    if (course) {
      const tees = extractCourseTees(course, count);
      setAvailableTees(tees);
      const matchTee = tees.find((t) => t.id === selectedTeeId()) || tees[0];
      if (matchTee) {
        applyTeeOption(matchTee);
        return;
      }
    }
    const cur = holeMeta();
    if (cur.length >= count) setHoleMeta(cur.slice(0, count));
    else setHoleMeta(freeformHoleMeta(count));
  };

  const handleUserSearch = async (q: string) => {
    setSearchQuery(q);
    setSearching(true);
    try {
      const res = await userApi.searchUsers(q);
      setSearchResults(res);
    } catch {
      // offline
    } finally {
      setSearching(false);
    }
  };

  const setGroupingMode = (teamsEnabled: boolean) => {
    setUseTeams(teamsEnabled);
    if (!teamsEnabled) {
      setPlayers((prev) => prev.map((p) => ({ ...p, teamId: null })));
    } else {
      const letters = ['A', 'B', 'C', 'D'];
      setPlayers((prev) =>
        prev.map((p, idx) => ({
          ...p,
          teamId: p.teamId ?? letters[idx % Math.min(2, letters.length)],
        })),
      );
    }
  };

  const cyclePlayerTeam = (tempId: string, currentTeam: string | null) => {
    const count = players().length;
    const pool =
      count >= 4 ? ['A', 'B', 'C', 'D'] : count === 3 ? ['A', 'B', 'C'] : ['A', 'B'];
    const curIdx = currentTeam ? pool.indexOf(currentTeam) : -1;
    const nextTeam = pool[(curIdx + 1) % pool.length];
    updatePlayer(tempId, { teamId: nextTeam });
  };

  const addRegisteredPlayer = (u: ServerUser) => {
    if (players().some((p) => p.username === u.username)) return;
    const nextIdx = players().length;
    setPlayers((prev) => [
      ...prev,
      {
        tempId: `u-${u.id}`,
        userId: u.id,
        username: u.username,
        displayName: u.display_name || u.username,
        handicap: Number(u.handicap_index ?? 0),
        teamId: useTeams() ? (nextIdx % 2 === 0 ? 'A' : 'B') : null,
      },
    ]);
  };

  const addGuestPlayer = (e: Event) => {
    e.preventDefault();
    const name = guestName().trim();
    if (!name) return;
    const nextIdx = players().length;
    setPlayers((prev) => [
      ...prev,
      {
        tempId: `g-${Date.now()}-${nextIdx}`,
        guestName: name,
        displayName: name,
        handicap: Number(guestHcp()) || 0,
        teamId: useTeams() ? (nextIdx % 2 === 0 ? 'A' : 'B') : null,
      },
    ]);
    setGuestName('');
  };

  const updatePlayer = (tempId: string, patch: Partial<DraftPlayer>) => {
    setPlayers((prev) => prev.map((p) => (p.tempId === tempId ? { ...p, ...patch } : p)));
  };

  const removePlayer = (tempId: string) => {
    setPlayers((prev) => prev.filter((p) => p.tempId !== tempId));
  };

  const randomizeTeams = () => {
    const shuffled = [...players()].sort(() => Math.random() - 0.5);
    const half = Math.ceil(shuffled.length / 2);
    const teamMap = new Map<string, 'A' | 'B'>();
    shuffled.forEach((p, idx) => teamMap.set(p.tempId, idx < half ? 'A' : 'B'));
    setPlayers((prev) => prev.map((p) => ({ ...p, teamId: teamMap.get(p.tempId) ?? 'A' })));
  };

  const balanceTeams = () => {
    const sorted = [...players()].sort((a, b) => a.handicap - b.handicap);
    const teamMap = new Map<string, 'A' | 'B'>();
    sorted.forEach((p, idx) => {
      const round = Math.floor(idx / 2);
      const isA = round % 2 === 0 ? idx % 2 === 0 : idx % 2 === 1;
      teamMap.set(p.tempId, isA ? 'A' : 'B');
    });
    setPlayers((prev) => prev.map((p) => ({ ...p, teamId: teamMap.get(p.tempId) ?? 'A' })));
  };

  const toggleJunkType = (jt: JunkType) => {
    setJunkTypes((prev) => (prev.includes(jt) ? prev.filter((x) => x !== jt) : [...prev, jt]));
  };

  const visibleGameTypes = createMemo(() => {
    const base = showAllFormats() ? MAIN_GAME_TYPES : MAIN_GAME_TYPES.slice(0, 10);
    if (!filterRecommended()) return base;
    const count = Math.max(2, players().length);
    return MAIN_GAME_TYPES.filter((gt) => {
      const item = GAME_CATALOG_MAP[gt];
      return count >= item.minPlayers && count <= item.maxPlayers;
    });
  });

  const currentGameCatalog = createMemo(() => GAME_CATALOG_MAP[selectedGameType()]);

  const supportsSidesToggle = createMemo(() => {
    const gt = selectedGameType();
    return gt === 'nassau' || gt === 'match_play' || gt === 'best_ball';
  });

  const supportsPerHoleToggle = createMemo(() => {
    const gt = selectedGameType();
    return gt === 'nassau' || gt === 'match_play' || gt === 'best_ball' || gt === 'sixes';
  });

  const gameSummarySubtitle = createMemo(() => {
    const gt = selectedGameType();
    const sym = stakeSymbol();
    if (gt === 'nassau') {
      if (matchPayoutMode() === 'per_hole') {
        return `${holesCount()} Holes · ${formatUnsignedAmount(unitStake(), sym)}/hole · ${allowPresses() ? 'Presses ON' : 'No presses'}`;
      }
      return `${holesCount()} Holes · Front/Back ${formatUnsignedAmount(nassauNinePrize(), sym)} · Overall ${formatUnsignedAmount(nassauOverallPrize(), sym)} · Buy-in ${formatUnsignedAmount(buyInPerPlayer(), sym)}`;
    }
    if (gt === 'match_play' || gt === 'best_ball') {
      if (matchPayoutMode() === 'per_hole') {
        return `${holesCount()} Holes · ${formatUnsignedAmount(unitStake(), sym)} per hole · ${teamMode() ? '2v2' : '1v1'}`;
      }
      return `${holesCount()} Holes · ${formatUnsignedAmount(totalPot(), sym)} pot · Buy-in ${formatUnsignedAmount(buyInPerPlayer(), sym)} · ${teamMode() ? '2v2' : '1v1'}`;
    }
    return `${holesCount()} Holes · ${formatUnsignedAmount(unitStake(), sym)} / unit · Buy-in ${formatUnsignedAmount(buyInPerPlayer(), sym)}`;
  });

  const buildMainGameConfig = (): GameConfig => {
    const gt = selectedGameType();
    const isPerHole = matchPayoutMode() === 'per_hole';

    if (gt === 'nassau') {
      // Prize pool splits (e.g. Front $100, Back $100, Overall $200 out of $400 pot)
      // For 2 sides, net transfer per losing player on a prize P is P / 2!
      const perSideNetFront = Math.round((nassauNinePrize() / 2) * 100) / 100;
      const perSideNetBack = Math.round((nassauNinePrize() / 2) * 100) / 100;
      const perSideNetOverall = Math.round((nassauOverallPrize() / 2) * 100) / 100;
      return {
        stake: isPerHole ? unitStake() : perSideNetFront,
        frontStake: isPerHole ? unitStake() : perSideNetFront,
        backStake: isPerHole ? unitStake() : perSideNetBack,
        overallStake: isPerHole ? unitStake() : perSideNetOverall,
        matchPayoutMode: matchPayoutMode(),
        scoringMode: scoringMode(),
        teamMode: teamMode(),
        nassauFormat: 'match',
        autoPressAt: allowPresses() ? autoPressAt() : 0,
        maxPresses: allowPresses() ? 3 : 0,
        allowLastHolePress: allowPresses(),
      };
    }

    if (gt === 'match_play' || gt === 'best_ball') {
      return {
        stake: isPerHole ? unitStake() : buyInPerPlayer(),
        matchPayoutMode: matchPayoutMode(),
        scoringMode: scoringMode(),
        teamMode: gt === 'best_ball' || teamMode(),
        autoPressAt: allowPresses() ? autoPressAt() : 0,
        maxPresses: allowPresses() ? 3 : 0,
        allowLastHolePress: allowPresses(),
      };
    }

    const parseOptionalNum = (raw: string): number | undefined => {
      const t = raw.trim();
      if (!t) return undefined;
      const n = Number(t);
      return Number.isNaN(n) || n < 0 ? undefined : n;
    };

    return {
      ...GAME_CATALOG_MAP[gt].defaultConfig,
      stake: unitStake(),
      scoringMode: scoringMode(),
      teamMode: GAME_CATALOG_MAP[gt].requiresTeams || teamMode(),
      matchPayoutMode: supportsPerHoleToggle() ? matchPayoutMode() : undefined,
      autoPressAt: allowPresses() ? autoPressAt() : 0,
      carryovers: carryovers(),
      validateCarryover: validateCarryover(),
      backNineDouble: backNineDouble(),
      birdieStake: gt === 'skins' ? parseOptionalNum(skinsBirdieStake()) : undefined,
      eagleStake: gt === 'skins' ? parseOptionalNum(skinsEagleStake()) : undefined,
      birdieFlip: birdieFlip(),
      eagleDoubleFlip: eagleDoubleFlip(),
    };
  };

  const handleStartRound = async () => {
    if (!matchName().trim()) {
      setError('Give your match a name first.');
      setView('edit_name');
      return;
    }
    if (players().length < 2) {
      setError('Challenge at least 1 other player (or add a guest) before starting.');
      return;
    }
    if (!gameConfigured()) {
      setError('Tap "Add a game" to pick your format first.');
      return;
    }

    setCreating(true);
    setError('');
    try {
      const ar = activeRound();
      const meUsername = user()?.username;
      const allTempIds = players().map((p) => p.tempId);

      const gamesPayload: Array<{
        game_type: string;
        name: string;
        is_side_bet?: boolean;
        participant_ids?: string[];
        start_hole?: number;
        end_hole?: number;
        config: Record<string, any>;
      }> = [
        {
          game_type: selectedGameType(),
          name: currentGameCatalog().name,
          is_side_bet: false,
          participant_ids: allTempIds,
          start_hole: 1,
          end_hole: holesCount(),
          config: buildMainGameConfig(),
        },
      ];

      if (enableJunk()) {
        const parseOpt = (raw: string): number | undefined => {
          const t = raw.trim();
          if (!t) return undefined;
          const n = Number(t);
          return Number.isNaN(n) || n < 0 ? undefined : n;
        };
        gamesPayload.push({
          game_type: 'junk',
          name: 'Junk / Dots',
          is_side_bet: true,
          participant_ids: allTempIds,
          start_hole: 1,
          end_hole: holesCount(),
          config: {
            stake: junkStake(),
            birdieStake: parseOpt(junkBirdieStake()),
            eagleStake: parseOpt(junkEagleStake()),
            junkMustMakePar: true,
            junkTypes: junkTypes(),
          },
        });
      }
      if (enableSnake()) {
        gamesPayload.push({
          game_type: 'snake',
          name: 'Snake 🐍',
          is_side_bet: true,
          participant_ids: allTempIds,
          start_hole: 1,
          end_hole: holesCount(),
          config: { stake: snakeStake(), snakeMode: snakeMode() },
        });
      }
      if (enableRabbit()) {
        gamesPayload.push({
          game_type: 'rabbit',
          name: 'Rabbit 🐇',
          is_side_bet: true,
          participant_ids: allTempIds,
          start_hole: 1,
          end_hole: holesCount(),
          config: { stake: rabbitStake(), scoringMode: scoringMode() },
        });
      }

      const created = await BetsStore.createMatch({
        name: matchName().trim(),
        course_id: selectedCourseId(),
        course_name: courseName().trim(),
        holes_count: holesCount(),
        stake_unit: stakeUnit(),
        stake_symbol: stakeSymbol(),
        series_id: selectedSeriesId(),
        hole_meta: holeMeta(),
        settings: {
          handicapAllowance: handicapAllowance(),
          offLowMan: offLowMan(),
          maxDoubleMultiplier: 8,
          maxPressesPerSegment: 3,
          allowLastHolePress: true,
          teeName: selectedTeeName(),
          teeColor: selectedTeeColor(),
        },
        players: players().map((p, idx) => ({
          temp_id: p.tempId,
          user_id: p.userId ?? null,
          guest_name: p.guestName ?? null,
          display_name: p.displayName,
          handicap: p.handicap,
          team_id: useTeams() ? p.teamId : null,
          seat_order: idx,
          linked_round_id:
            linkStatsRound() && ar && p.username === meUsername
              ? (ar.serverId ?? ar.id ?? null)
              : null,
        })),
        games: gamesPayload,
      });

      if (linkStatsRound() && ar?.id) {
        const myPlayer = created.players.find((p) => p.username === meUsername);
        if (myPlayer && created.id) {
          await BetsStore.pullStatsRoundIntoMatch(created.id, myPlayer.id, ar.id);
        }
      }

      navigate(`/bets/${created.id}`);
    } catch (e) {
      console.error(e);
      setError('Failed to start match. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  // Shared centered header matching reference screens
  const SubViewHeader = (p: { title: string; subtitle?: string; onBack: () => void }) => (
    <div class="relative flex items-center justify-center py-1 mb-2">
      <button
        type="button"
        onClick={p.onBack}
        class="ch-btn-3d absolute left-0 w-10 h-10 rounded-full bg-ch-surface border-[1.5px] border-ch-border shadow-sm flex items-center justify-center text-ch-ink font-bold text-lg hover:border-ch-border-strong cursor-pointer"
        aria-label="Back"
      >
        ‹
      </button>
      <div class="text-center">
        <h1 class="font-display text-xl font-extrabold text-ch-ink leading-tight">{p.title}</h1>
        <Show when={p.subtitle}>
          <p class="text-xs text-ch-muted mt-0.5">{p.subtitle}</p>
        </Show>
      </div>
    </div>
  );

  return (
    <PageShell size="sm" class="pt-4 pb-16 space-y-4">
      <Show when={error()}>
        <AlertBanner tone="coral" icon="🚨" description={error()} />
      </Show>

      {/* ══════════════════════════════════════════════════════════════════
          VIEW 1: MATCH SETUP SUMMARY (IMG_5136 & IMG_5140)
         ══════════════════════════════════════════════════════════════════ */}
      <Show when={view() === 'summary'}>
        <SubViewHeader title="Summary" onBack={() => navigate('/bets')} />

        {/* Name Card */}
        <Card
          padding="md"
          interactive
          onClick={() => {
            setError('');
            setView('edit_name');
          }}
          class="rounded-3xl flex items-center justify-between gap-3"
        >
          <div class="min-w-0">
            <div class="text-xs font-semibold text-ch-muted">Name</div>
            <div class="font-display text-base font-extrabold text-ch-ink truncate mt-0.5">
              {matchName() || 'Tap to name match'}
            </div>
          </div>
          <span class="text-sm font-display font-extrabold text-ch-turf shrink-0">Edit</span>
        </Card>

        {/* Course & Tees Card (Startup Page Tee Selector!) */}
        <Card padding="md" class="rounded-3xl space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-semibold text-ch-muted">📍 Course &amp; Tees</div>
            <Show when={selectedCourseObj() && availableTees().length > 0}>
              <Badge tone="turf" size="xs" mono>
                Par {holeMeta().reduce((a, h) => a + h.par, 0)} · {holeMeta().length}H auto-filled
              </Badge>
            </Show>
          </div>

          <Show when={courses().length > 0}>
            <Select
              value={String(selectedCourseId() ?? '')}
              onChange={(e) => handleSelectCourse(e.currentTarget.value)}
            >
              <option value="">Freeform (enter par on each hole)</option>
              <For each={courses()}>
                {(c) => (
                  <option value={String(c.serverId ?? c.id)}>
                    {c.name} {c.city ? `(${c.city})` : ''}
                  </option>
                )}
              </For>
            </Select>
          </Show>

          {/* Tees to Select From */}
          <div class="space-y-1.5">
            <div class="text-[11px] font-bold text-ch-muted">
              {availableTees().length > 0
                ? 'Select Tees (auto-fills Par, Stroke Index & Yardage)'
                : 'Select Tees'}
            </div>
            <Show
              when={availableTees().length > 0}
              fallback={
                <div class="flex flex-wrap gap-1.5">
                  <For each={STANDARD_TEES}>
                    {(t) => {
                      const active = () =>
                        (selectedTeeName() || '').toLowerCase() === t.name.toLowerCase();
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTeeName(t.name);
                            setSelectedTeeColor(t.color);
                          }}
                          class={`ch-btn-3d inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-display font-extrabold border-[1.5px] transition-all cursor-pointer ${
                            active()
                              ? 'bg-ch-turf/15 border-ch-turf text-ch-ink'
                              : 'bg-ch-inset border-ch-border text-ch-muted hover:text-ch-ink'
                          }`}
                        >
                          <span
                            class="w-3 h-3 rounded-full border border-black/30 shrink-0"
                            style={{ 'background-color': t.swatchHex }}
                          />
                          <span>{t.name}</span>
                        </button>
                      );
                    }}
                  </For>
                </div>
              }
            >
              <div class="grid grid-cols-2 gap-2">
                <For each={availableTees()}>
                  {(tee) => {
                    const active = () => selectedTeeId() === tee.id;
                    return (
                      <button
                        type="button"
                        onClick={() => applyTeeOption(tee)}
                        class={`ch-btn-3d p-2.5 rounded-2xl border-[1.5px] text-left transition-all cursor-pointer ${
                          active()
                            ? 'bg-ch-turf/15 border-ch-turf shadow-sm'
                            : 'bg-ch-inset border-ch-border hover:border-ch-border-strong'
                        }`}
                      >
                        <div class="flex items-center gap-2">
                          <span
                            class="w-3.5 h-3.5 rounded-full border border-black/30 shrink-0"
                            style={{ 'background-color': tee.swatchHex }}
                          />
                          <span class="font-display font-extrabold text-xs text-ch-ink truncate">
                            {tee.name}
                          </span>
                        </div>
                        <div class="text-[11px] font-score text-ch-muted mt-1">
                          Par {tee.totalPar}
                          {tee.totalYardage > 0
                            ? ` · ${tee.totalYardage.toLocaleString()} yds`
                            : ''}
                        </div>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>
          </div>
        </Card>

        {/* Pot & Players Card */}
        <Card padding="lg" class="rounded-3xl space-y-4">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <GoldCoinIcon class="w-7 h-7" />
              <span class="text-sm font-semibold text-ch-muted">Pot</span>
            </div>
            <button
              type="button"
              onClick={() => setView('edit_pot')}
              class="text-sm font-display font-extrabold text-ch-turf hover:underline cursor-pointer"
            >
              Edit
            </button>
          </div>

          <div class="flex items-baseline justify-between gap-2 pb-3 border-b border-ch-border">
            <div class="font-display text-4xl font-extrabold text-ch-turf tracking-tight font-score">
              {formatUnsignedAmount(totalPot(), stakeSymbol())}
            </div>
            <div class="text-xs font-semibold text-ch-muted">
              {formatUnsignedAmount(buyInPerPlayer(), stakeSymbol())} buy-in each
            </div>
          </div>

          {/* Players Section */}
          <div class="space-y-3">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-ch-muted">Players</span>
              <span class="font-display font-extrabold text-ch-ink">
                {playerCount()} in
              </span>
            </div>

            <div class="space-y-2.5">
              <For each={players()}>
                {(p, idx) => (
                  <div class="flex items-center justify-between gap-2.5">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar name={p.displayName} size="md" />
                      <div class="min-w-0">
                        <div class="font-display font-extrabold text-sm text-ch-ink truncate">
                          {p.displayName}
                          {idx() === 0 ? ' (you)' : ''}
                        </div>
                        <div class="text-xs text-ch-muted truncate">
                          {p.username ? `@${p.username}` : 'Guest'} · HCP {p.handicap}
                        </div>
                      </div>
                    </div>

                    <span
                      class={`text-xs font-display font-extrabold shrink-0 ${
                        idx() === 0
                          ? 'text-ch-turf'
                          : p.userId
                            ? 'text-ch-turf'
                            : 'text-ch-gold'
                      }`}
                    >
                      {idx() === 0 ? 'Host' : p.userId ? 'Paired' : 'Guest'}
                    </span>
                  </div>
                )}
              </For>
            </div>

            {/* + Challenge players row */}
            <button
              type="button"
              onClick={() => {
                setError('');
                setView('players');
              }}
              class="w-full flex items-center gap-3 pt-2 text-left group cursor-pointer"
            >
              <div class="w-9 h-9 rounded-full bg-ch-turf/15 border border-ch-turf/30 text-ch-turf flex items-center justify-center text-lg font-black group-hover:bg-ch-turf group-hover:text-ch-turf-ink transition-colors">
                +
              </div>
              <span class="font-display font-extrabold text-sm text-ch-turf">
                Challenge players
              </span>
            </button>
          </div>
        </Card>

        {/* Game Card */}
        <Card
          padding="lg"
          interactive
          onClick={() => {
            setError('');
            setView(gameConfigured() ? 'game_config' : 'game_type');
          }}
          class="rounded-3xl space-y-2.5"
        >
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <TrophyIcon class="w-9 h-9" />
              <span class="text-sm font-semibold text-ch-muted">Game</span>
            </div>
            <span class="text-sm font-display font-extrabold text-ch-turf">
              {gameConfigured() ? 'Edit' : 'Set'}
            </span>
          </div>

          <Show
            when={gameConfigured()}
            fallback={
              <div class="pt-0.5">
                <div class="font-display text-lg font-extrabold text-ch-turf">Add a game</div>
                <p class="text-xs text-ch-muted mt-0.5">
                  Pick Nassau, Match Play, Skins, Wolf &amp; configure the pot
                </p>
              </div>
            }
          >
            <div class="space-y-2 pt-0.5">
              <div class="font-display text-lg font-extrabold text-ch-ink">
                {currentGameCatalog().name} · {scoringMode() === 'net' ? 'Net' : 'Gross'}
              </div>
              <p class="text-xs text-ch-muted leading-relaxed">{gameSummarySubtitle()}</p>
              <Show when={enableJunk() || enableSnake() || enableRabbit()}>
                <div class="flex flex-wrap gap-1.5 pt-1">
                  <Show when={enableJunk()}>
                    <Badge tone="turf" size="xs">🎯 Junk ({formatUnsignedAmount(junkStake(), stakeSymbol())})</Badge>
                  </Show>
                  <Show when={enableSnake()}>
                    <Badge tone="coral" size="xs">🐍 Snake ({formatUnsignedAmount(snakeStake(), stakeSymbol())})</Badge>
                  </Show>
                  <Show when={enableRabbit()}>
                    <Badge tone="gold" size="xs">🐇 Rabbit ({formatUnsignedAmount(rabbitStake(), stakeSymbol())})</Badge>
                  </Show>
                </div>
              </Show>
            </div>
          </Show>
        </Card>

        {/* Optional Series / Golf Trip Link Card */}
        <Card padding="md" class="rounded-3xl space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="text-lg">🏆</span>
              <span class="text-xs font-semibold text-ch-muted">
                Series / Trip (optional)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowNewSeriesInput(!showNewSeriesInput())}
              class="text-xs font-display font-extrabold text-ch-turf hover:underline cursor-pointer"
            >
              {showNewSeriesInput() ? 'Cancel' : '+ New Series'}
            </button>
          </div>

          <Show when={showNewSeriesInput()}>
            <form onSubmit={handleQuickCreateSeries} class="flex gap-2">
              <div class="flex-1">
                <Input
                  value={newSeriesName()}
                  onInput={(e) => setNewSeriesName(e.currentTarget.value)}
                  placeholder="e.g. Scottsdale Trip 2026"
                />
              </div>
              <Button
                type="submit"
                variant="turf"
                size="sm"
                loading={creatingSeries()}
                disabled={!newSeriesName().trim()}
              >
                Create
              </Button>
            </form>
          </Show>

          <Select
            value={String(selectedSeriesId() ?? '')}
            onChange={(e) =>
              setSelectedSeriesId(
                e.currentTarget.value ? Number(e.currentTarget.value) : null,
              )
            }
          >
            <option value="">Standalone match (not part of a series)</option>
            <For each={seriesList()}>
              {(s) => (
                <option value={String(s.id)}>
                  🏆 {s.name} ({s.matches.length} round{s.matches.length === 1 ? '' : 's'})
                </option>
              )}
            </For>
          </Select>

          <Show when={selectedSeriesId()}>
            <p class="text-[11px] text-ch-turf font-semibold">
              ✓ This match will automatically roll into the series running tally.
            </p>
          </Show>
        </Card>

        {/* Optional Stats Round Link */}
        <Show when={activeRound()}>
          {(ar) => (
            <ToggleRow
              label="Link to Active Stats Round"
              description={`Auto-sync your scores & putts from ${ar().courseName}`}
              checked={linkStatsRound()}
              onChange={setLinkStatsRound}
              tone="turf"
            />
          )}
        </Show>

        {/* Primary Pill CTA + Cancel */}
        <div class="pt-3 space-y-3 text-center">
          <Button
            variant="turf"
            size="lg"
            fullWidth
            loading={creating()}
            disabled={!gameConfigured() || players().length < 2 || !matchName().trim()}
            onClick={handleStartRound}
            class="rounded-full py-4 text-base"
          >
            Start Round
          </Button>
          <button
            type="button"
            onClick={() => navigate('/bets')}
            class="text-sm font-display font-bold text-ch-coral hover:underline cursor-pointer"
          >
            Cancel Round
          </button>
        </div>
      </Show>

      {/* ══════════════════════════════════════════════════════════════════
          VIEW 2: EDIT NAME, COURSE (OPTIONAL) & UNIT
         ══════════════════════════════════════════════════════════════════ */}
      <Show when={view() === 'edit_name'}>
        <SubViewHeader
          title="Match Details"
          subtitle="Name your round"
          onBack={() => setView('summary')}
        />

        <Card padding="lg" class="rounded-3xl space-y-4">
          <Input
            label="Match Name *"
            value={matchName()}
            onInput={(e) => setMatchName(e.currentTarget.value)}
            placeholder="e.g. Wednesday Nassau"
            required
          />

          <Show when={courses().length > 0}>
            <Select
              label="Saved Course (optional — auto-loads pars & stroke index)"
              onChange={(e) => handleSelectCourse(e.currentTarget.value)}
            >
              <option value="">No saved course selected</option>
              <For each={courses()}>
                {(c) => (
                  <option value={String(c.serverId ?? c.id)}>
                    {c.name} {c.city ? `(${c.city})` : ''}
                  </option>
                )}
              </For>
            </Select>
          </Show>

          <Input
            label="Course Name (optional)"
            value={courseName()}
            onInput={(e) => setCourseName(e.currentTarget.value)}
            placeholder="e.g. Bethpage Black"
          />

          <div class="space-y-1.5">
            <label class="block text-xs font-bold text-ch-muted">Tally Unit</label>
            <div class="flex flex-wrap gap-1.5">
              <For each={STAKE_UNITS}>
                {(u) => (
                  <Chip
                    size="sm"
                    tone="turf"
                    active={stakeUnit() === u.unit}
                    onClick={() => {
                      setStakeUnit(u.unit);
                      setStakeSymbol(u.symbol);
                    }}
                  >
                    {u.label}
                  </Chip>
                )}
              </For>
            </div>
            <Show when={stakeUnit() === 'custom'}>
              <Input
                maxLength={8}
                value={stakeSymbol()}
                onInput={(e) => setStakeSymbol(e.currentTarget.value)}
                placeholder="Custom unit"
                class="mt-2"
              />
            </Show>
          </div>
        </Card>

        <Button
          variant="turf"
          size="lg"
          fullWidth
          disabled={!matchName().trim()}
          onClick={() => setView('summary')}
          class="rounded-full py-3.5"
        >
          Done
        </Button>
      </Show>

      {/* ══════════════════════════════════════════════════════════════════
          VIEW 3: EDIT POT & BUY-IN
         ══════════════════════════════════════════════════════════════════ */}
      <Show when={view() === 'edit_pot'}>
        <SubViewHeader
          title="Pot & Stakes"
          subtitle="Set the buy-in per player"
          onBack={() => setView('summary')}
        />

        <Card padding="lg" class="rounded-3xl space-y-5 text-center">
          <div class="flex items-center justify-center gap-2">
            <GoldCoinIcon class="w-8 h-8" />
            <span class="font-display text-sm font-bold text-ch-muted">Total Pot</span>
          </div>
          <div class="font-score text-5xl font-extrabold text-ch-turf">
            {formatUnsignedAmount(totalPot(), stakeSymbol())}
          </div>
          <p class="text-xs text-ch-muted">
            {effectivePotPlayers()} players × {formatUnsignedAmount(buyInPerPlayer(), stakeSymbol())} buy-in each
          </p>

          <div class="flex flex-wrap justify-center gap-2">
            <For each={QUICK_BUYINS}>
              {(amt) => (
                <Chip
                  size="md"
                  tone="turf"
                  active={buyInPerPlayer() === amt}
                  onClick={() => setBuyInPerPlayer(amt)}
                >
                  {formatUnsignedAmount(amt, stakeSymbol())}
                </Chip>
              )}
            </For>
          </div>

          <div class="max-w-[200px] mx-auto">
            <Input
              label={`Custom Buy-in (${stakeSymbol()})`}
              type="number"
              step="1"
              min="1"
              mono
              value={buyInPerPlayer()}
              onInput={(e) => setBuyInPerPlayer(Math.max(1, Number(e.currentTarget.value) || 1))}
              class="text-center text-lg font-extrabold"
            />
          </div>
        </Card>

        <Button
          variant="turf"
          size="lg"
          fullWidth
          onClick={() => setView('summary')}
          class="rounded-full py-3.5"
        >
          Save Pot
        </Button>
      </Show>

      {/* ══════════════════════════════════════════════════════════════════
          VIEW 4: CHALLENGE PLAYERS (PAIR USERS + GUESTS + HANDICAPS)
         ══════════════════════════════════════════════════════════════════ */}
      <Show when={view() === 'players'}>
        <SubViewHeader
          title="Challenge Players"
          subtitle={`${players().length} in this match`}
          onBack={() => setView('summary')}
        />

        <Card padding="md" class="rounded-3xl space-y-3">
          <SectionHeader
            title={`Current Group (${players().length})`}
            tone="turf"
            rightSlot={
              <Show when={useTeams() && players().length >= 4}>
                <div class="flex gap-1.5">
                  <Button variant="surface" size="xs" onClick={randomizeTeams}>
                    🎲 Random
                  </Button>
                  <Button variant="surface" size="xs" onClick={balanceTeams}>
                    ⚖️ Balance
                  </Button>
                </div>
              </Show>
            }
          />

          {/* Individual (1v1v1) vs Teams toggle */}
          <div class="grid grid-cols-2 gap-2">
            <Chip
              size="sm"
              tone="turf"
              class="justify-center"
              active={!useTeams()}
              onClick={() => setGroupingMode(false)}
            >
              👤 Individual
            </Chip>
            <Chip
              size="sm"
              tone="turf"
              class="justify-center"
              active={useTeams()}
              onClick={() => setGroupingMode(true)}
            >
              🤝 Teams
            </Chip>
          </div>
          <p class="text-[11px] text-ch-muted">
            {useTeams()
              ? `Tap a player's badge to cycle teams (${players().length >= 4 ? 'A / B / C / D' : players().length === 3 ? 'A / B / C' : 'A / B'}).`
              : 'Everyone plays their own ball (Nines, Skins, Stroke Play, Wolf, Stableford).'}
          </p>

          <div class="space-y-2">
            <For each={players()}>
              {(p, idx) => (
                <div class="flex items-center gap-2.5 p-2.5 rounded-2xl bg-ch-inset border border-ch-border">
                  <Show when={useTeams()}>
                    <TeamBadge
                      teamId={p.teamId}
                      size="md"
                      onClick={() => cyclePlayerTeam(p.tempId, p.teamId)}
                    />
                  </Show>
                  <PlayerAvatar name={p.displayName} size="sm" />
                  <div class="flex-1 min-w-0">
                    <div class="font-display font-bold text-sm text-ch-ink truncate">
                      {p.displayName}
                    </div>
                    <div class="text-[11px] text-ch-muted">
                      {p.username ? `@${p.username}` : 'Guest'}
                    </div>
                  </div>
                  <div class="flex items-center gap-1">
                    <span class="text-[10px] font-black text-ch-muted">HCP</span>
                    <input
                      type="number"
                      step="0.5"
                      min="-10"
                      max="54"
                      value={p.handicap}
                      onInput={(e) =>
                        updatePlayer(p.tempId, { handicap: Number(e.currentTarget.value) || 0 })
                      }
                      class="w-16 bg-ch-surface border-[1.5px] border-ch-border rounded-xl px-2 py-1 font-score text-xs font-bold text-ch-ink text-center"
                    />
                  </div>
                  <Show when={idx() > 0}>
                    <button
                      type="button"
                      onClick={() => removePlayer(p.tempId)}
                      class="w-7 h-7 rounded-lg text-ch-muted hover:text-ch-coral hover:bg-ch-coral/15 flex items-center justify-center text-xs font-bold"
                    >
                      ✕
                    </button>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Card>

        <Card padding="md" class="rounded-3xl space-y-3">
          <SectionHeader title="Clubhouse Players" />
          <Input
            value={searchQuery()}
            onInput={(e) => handleUserSearch(e.currentTarget.value)}
            placeholder="Search username..."
          />
          <Show when={searching()}>
            <p class="text-xs text-ch-muted">Searching...</p>
          </Show>
          <div class="flex flex-wrap gap-1.5">
            <For
              each={searchResults().filter(
                (u) => !players().some((p) => p.username === u.username),
              )}
            >
              {(u) => (
                <Chip size="sm" tone="turf" onClick={() => addRegisteredPlayer(u)}>
                  + {u.display_name || u.username}
                </Chip>
              )}
            </For>
          </div>
        </Card>

        <Card padding="md" class="rounded-3xl">
          <form onSubmit={addGuestPlayer} class="space-y-3">
            <SectionHeader title="+ Quick Add Guest" />
            <div class="flex gap-2">
              <div class="flex-1">
                <Input
                  value={guestName()}
                  onInput={(e) => setGuestName(e.currentTarget.value)}
                  placeholder="Buddy's name"
                />
              </div>
              <div class="w-20">
                <Input
                  type="number"
                  step="0.5"
                  mono
                  value={guestHcp()}
                  onInput={(e) => setGuestHcp(e.currentTarget.value)}
                  placeholder="HCP"
                  class="text-center"
                />
              </div>
              <Button type="submit" variant="turf" disabled={!guestName().trim()}>
                Add
              </Button>
            </div>
          </form>
        </Card>

        <Card padding="md" class="rounded-3xl space-y-3">
          <SectionHeader title="Handicap Allowance" tone="turf" />
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-ch-ink">Allowance</span>
            <div class="flex gap-1.5">
              {[
                { label: '100%', val: 1.0 },
                { label: '90%', val: 0.9 },
                { label: '80%', val: 0.8 },
              ].map((opt) => (
                <Chip
                  size="xs"
                  tone="turf"
                  active={handicapAllowance() === opt.val}
                  onClick={() => setHandicapAllowance(opt.val)}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
          </div>
          <ToggleRow
            label="Play Off the Low Man"
            description="Lowest handicap plays at 0; others receive the difference"
            checked={offLowMan()}
            onChange={setOffLowMan}
            tone="turf"
          />
        </Card>

        <Button
          variant="turf"
          size="lg"
          fullWidth
          onClick={() => setView('summary')}
          class="rounded-full py-3.5"
        >
          Done ({players().length} players)
        </Button>
      </Show>

      {/* ══════════════════════════════════════════════════════════════════
          VIEW 5: GAME TYPE GRID (IMG_5137)
         ══════════════════════════════════════════════════════════════════ */}
      <Show when={view() === 'game_type'}>
        <SubViewHeader
          title="Game Type"
          subtitle="Define the game"
          onBack={() => setView('summary')}
        />

        <div class="flex items-center justify-between px-0.5">
          <h2 class="font-display font-extrabold text-sm text-ch-ink">
            Select a game type
          </h2>
          <button
            type="button"
            onClick={() => setShowAllFormats(!showAllFormats())}
            class="text-xs font-display font-bold text-ch-turf hover:underline cursor-pointer"
          >
            {showAllFormats() ? 'Show top 10' : `Show all ${MAIN_GAME_TYPES.length}`}
          </button>
        </div>

        {/* 2-Column Illustrated Game Type Grid */}
        <div class="grid grid-cols-2 gap-3">
          <For each={visibleGameTypes()}>
            {(gt) => {
              const item = GAME_CATALOG_MAP[gt];
              const selected = () => selectedGameType() === gt;
              return (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedGameType(gt);
                    if (item.requiresTeams) {
                      setTeamMode(true);
                      setGroupingMode(true);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedGameType(gt);
                      if (item.requiresTeams) setTeamMode(true);
                    }
                  }}
                  class={`relative ch-btn-3d rounded-3xl p-4 flex flex-col items-center justify-center gap-2 text-center border-[1.5px] transition-all cursor-pointer select-none ${
                    selected()
                      ? 'bg-ch-turf/15 border-ch-turf shadow-[0_0_0_2px_rgb(var(--ch-turf)/0.25)]'
                      : 'bg-ch-surface border-ch-border hover:border-ch-border-strong'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`About ${item.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInfoGameType(gt);
                    }}
                    class="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-ch-raised/90 hover:bg-ch-turf/20 border border-ch-border text-ch-muted hover:text-ch-turf flex items-center justify-center text-[11px] font-serif font-extrabold transition-colors cursor-pointer"
                  >
                    i
                  </button>
                  <GameTypeIllustration type={gt} class="w-12 h-12" />
                  <span class="font-display font-extrabold text-sm text-ch-ink leading-tight">
                    {item.shortName}
                  </span>
                </div>
              );
            }}
          </For>
        </div>

        {/* Game Format Info Modal */}
        <Show when={infoGameType()}>
          {(gt) => {
            const item = () => GAME_CATALOG_MAP[gt()];
            return (
              <Modal
                open
                onClose={() => setInfoGameType(null)}
                tone="gold"
                eyebrow={
                  item().minPlayers === item().maxPlayers
                    ? `${item().minPlayers} Players`
                    : `${item().minPlayers}–${item().maxPlayers} Players`
                }
                title={item().name}
              >
                <div class="flex items-center gap-3 p-3 rounded-2xl bg-ch-inset border border-ch-border">
                  <GameTypeIllustration type={gt()} class="w-12 h-12 shrink-0" />
                  <p class="text-xs font-display font-bold text-ch-ink leading-snug">
                    {item().tagline}
                  </p>
                </div>

                <p class="text-xs text-ch-muted leading-relaxed">{item().howToPlay}</p>

                <Show when={item().scoringBreakdown && item().scoringBreakdown!.length > 0}>
                  <div class="space-y-1.5">
                    <div class="text-[10px] font-black uppercase tracking-widest text-ch-gold">
                      Point &amp; Payout System
                    </div>
                    <div class="space-y-1.5">
                      <For each={item().scoringBreakdown}>
                        {(row) => (
                          <div class="p-2.5 rounded-xl bg-ch-inset border border-ch-border space-y-0.5">
                            <div class="font-display font-extrabold text-xs text-ch-ink">
                              {row.label}
                            </div>
                            <p class="text-[11px] text-ch-muted leading-snug">{row.detail}</p>
                          </div>
                        )}
                      </For>
                    </div>
                  </div>
                </Show>

                <div class="flex flex-wrap gap-1.5">
                  <Show when={item().supportsPress}>
                    <Badge tone="gold" size="xs">⚡ Pressable</Badge>
                  </Show>
                  <Show when={item().supportsDouble}>
                    <Badge tone="coral" size="xs">🔥 2x Double</Badge>
                  </Show>
                  <Show when={item().supportsHammer}>
                    <Badge tone="azalea" size="xs">🔨 Hammer</Badge>
                  </Show>
                </div>

                <div class="text-[11px] font-semibold text-ch-turf bg-ch-turf/10 border border-ch-turf/25 rounded-xl px-3 py-2">
                  💡 {item().proTip}
                </div>

                <div class="grid grid-cols-2 gap-2 pt-1">
                  <Button variant="surface" size="sm" onClick={() => setInfoGameType(null)}>
                    Close
                  </Button>
                  <Button
                    variant="turf"
                    size="sm"
                    onClick={() => {
                      setSelectedGameType(gt());
                      if (item().requiresTeams) setTeamMode(true);
                      setInfoGameType(null);
                    }}
                  >
                    Select {item().shortName}
                  </Button>
                </div>
              </Modal>
            );
          }}
        </Show>

        {/* Player-Count Suggestion Card */}
        <Show when={showMascotTip()}>
          <Card padding="md" class="rounded-3xl border-ch-border-strong/50 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <p class="text-xs font-semibold text-ch-ink leading-snug">
                {effectivePotPlayers()} players, stakes on. Want a game built for that?
              </p>
              <button
                type="button"
                onClick={() => setShowMascotTip(false)}
                class="text-ch-muted hover:text-ch-ink text-xs font-bold px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <Chip
              size="sm"
              tone="turf"
              active={filterRecommended()}
              onClick={() => setFilterRecommended(!filterRecommended())}
            >
              {filterRecommended()
                ? `Showing best games for ${effectivePotPlayers()} players ✓`
                : `Which game fits ${effectivePotPlayers()} players?`}
            </Chip>
          </Card>
        </Show>

        <Button
          variant="turf"
          size="lg"
          fullWidth
          onClick={() => setView('game_config')}
          class="rounded-full py-4 text-base"
        >
          Continue
        </Button>
      </Show>

      {/* ══════════════════════════════════════════════════════════════════
          VIEW 6: DEFINE GAME & POT SPLIT (IMG_5138 & IMG_5139)
         ══════════════════════════════════════════════════════════════════ */}
      <Show when={view() === 'game_config'}>
        <SubViewHeader
          title={currentGameCatalog().name}
          subtitle="Define the game"
          onBack={() => setView('game_type')}
        />

        {/* Holes Pill Toggle */}
        <div class="grid grid-cols-2 gap-2.5">
          {([9, 18] as const).map((h) => (
            <button
              type="button"
              onClick={() => handleHolesChange(h)}
              class={`ch-btn-3d py-3 rounded-full font-display font-extrabold text-sm border-[1.5px] transition-all cursor-pointer ${
                holesCount() === h
                  ? 'bg-ch-turf text-ch-turf-ink border-ch-turf-deep shadow-sm'
                  : 'bg-ch-surface text-ch-ink border-ch-turf/40 hover:border-ch-turf'
              }`}
            >
              {h} Holes
            </button>
          ))}
        </div>

        {/* SIDES (1v1 vs 2v2) */}
        <Show when={supportsSidesToggle()}>
          <div class="space-y-2">
            <div class="text-[11px] font-black uppercase tracking-widest text-ch-muted px-1">
              SIDES
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTeamMode(false)}
                class={`ch-btn-3d py-3 rounded-full font-display font-extrabold text-sm border-[1.5px] transition-all cursor-pointer ${
                  !teamMode()
                    ? 'bg-ch-turf text-ch-turf-ink border-ch-turf-deep'
                    : 'bg-ch-surface text-ch-ink border-ch-turf/40 hover:border-ch-turf'
                }`}
              >
                1v1
              </button>
              <button
                type="button"
                onClick={() => {
                  setTeamMode(true);
                  setGroupingMode(true);
                }}
                class={`ch-btn-3d py-3 rounded-full font-display font-extrabold text-sm border-[1.5px] transition-all cursor-pointer ${
                  teamMode()
                    ? 'bg-ch-turf text-ch-turf-ink border-ch-turf-deep'
                    : 'bg-ch-surface text-ch-ink border-ch-turf/40 hover:border-ch-turf'
                }`}
              >
                2v2
              </button>
            </div>
          </div>
        </Show>

        {/* PAYOUT STYLE (Overall Pot vs Per Hole) */}
        <Show when={supportsPerHoleToggle()}>
          <div class="space-y-2">
            <div class="text-[11px] font-black uppercase tracking-widest text-ch-muted px-1">
              PAYOUT STYLE
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMatchPayoutMode('flat')}
                class={`ch-btn-3d py-2.5 rounded-full font-display font-extrabold text-xs border-[1.5px] transition-all cursor-pointer ${
                  matchPayoutMode() === 'flat'
                    ? 'bg-ch-turf text-ch-turf-ink border-ch-turf-deep'
                    : 'bg-ch-surface text-ch-ink border-ch-turf/40'
                }`}
              >
                🏆 Overall Pot
              </button>
              <button
                type="button"
                onClick={() => setMatchPayoutMode('per_hole')}
                class={`ch-btn-3d py-2.5 rounded-full font-display font-extrabold text-xs border-[1.5px] transition-all cursor-pointer ${
                  matchPayoutMode() === 'per_hole'
                    ? 'bg-ch-turf text-ch-turf-ink border-ch-turf-deep'
                    : 'bg-ch-surface text-ch-ink border-ch-turf/40'
                }`}
              >
                ⛳ Per Hole
              </button>
            </div>
          </div>
        </Show>

        {/* POT Card (Exact IMG_5138 & IMG_5139 structure!) */}
        <div class="space-y-2">
          <div class="text-[11px] font-black uppercase tracking-widest text-ch-muted px-1">
            POT
          </div>
          <Card padding="none" class="rounded-3xl overflow-hidden divide-y divide-ch-border">
            {/* Stakes per player */}
            <div class="flex items-center justify-between px-4 py-3.5">
              <span class="text-sm font-semibold text-ch-ink">Stakes per player</span>
              <div class="flex items-center gap-1.5 bg-ch-inset border-[1.5px] border-ch-border focus-within:border-ch-turf rounded-2xl px-3 py-1.5">
                <span class="text-sm font-bold text-ch-muted">{stakeSymbol()}</span>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={buyInPerPlayer()}
                  onInput={(e) => setBuyInPerPlayer(Math.max(1, Number(e.currentTarget.value) || 1))}
                  class="w-16 bg-transparent font-score text-sm font-extrabold text-ch-ink text-right focus:outline-none"
                />
              </div>
            </div>

            {/* Total Pot */}
            <div class="flex items-center justify-between px-4 py-3.5">
              <span class="text-sm font-semibold text-ch-ink">Pot</span>
              <span class="font-score text-base font-extrabold text-ch-muted">
                {formatUnsignedAmount(totalPot(), stakeSymbol())}
              </span>
            </div>

            {/* Nassau Front 9 / Back 9 Prize + Auto Overall Prize */}
            <Show when={selectedGameType() === 'nassau' && matchPayoutMode() === 'flat'}>
              <div class="flex items-center justify-between px-4 py-3.5 gap-3">
                <span class="text-sm font-semibold text-ch-ink">Front 9 / Back 9 prize</span>
                <div class="flex items-center gap-1.5 bg-ch-inset border-[1.5px] border-ch-border focus-within:border-ch-turf rounded-2xl px-3 py-1.5">
                  <span class="text-sm font-bold text-ch-muted">{stakeSymbol()}</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max={totalPot() / 2}
                    value={ninePrizeInput()}
                    placeholder={equalThirdPrize().toFixed(2)}
                    onInput={(e) => setNinePrizeInput(e.currentTarget.value)}
                    class="w-20 bg-transparent font-score text-sm font-extrabold text-ch-ink text-right focus:outline-none placeholder:text-ch-subtle"
                  />
                </div>
              </div>

              <div class="flex items-center justify-between px-4 py-3.5">
                <span class="text-sm font-semibold text-ch-ink">Overall prize</span>
                <span class="font-score text-base font-extrabold text-ch-ink">
                  {formatUnsignedAmount(nassauOverallPrize(), stakeSymbol())}
                </span>
              </div>
            </Show>

            {/* Per-Hole / Per-Unit Stake Input */}
            <Show
              when={
                matchPayoutMode() === 'per_hole' ||
                (selectedGameType() !== 'nassau' &&
                  selectedGameType() !== 'match_play' &&
                  selectedGameType() !== 'best_ball')
              }
            >
              <div class="flex items-center justify-between px-4 py-3.5 gap-3">
                <span class="text-sm font-semibold text-ch-ink">
                  {matchPayoutMode() === 'per_hole'
                    ? 'Stake per hole'
                    : selectedGameType() === 'skins'
                      ? 'Stake per skin'
                      : 'Stake per unit / point'}
                </span>
                <div class="flex items-center gap-1.5 bg-ch-inset border-[1.5px] border-ch-border focus-within:border-ch-turf rounded-2xl px-3 py-1.5">
                  <span class="text-sm font-bold text-ch-muted">{stakeSymbol()}</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0.25"
                    value={unitStake()}
                    onInput={(e) => setUnitStake(Math.max(0.25, Number(e.currentTarget.value) || 1))}
                    class="w-16 bg-transparent font-score text-sm font-extrabold text-ch-ink text-right focus:outline-none"
                  />
                </div>
              </div>
            </Show>

            {/* Allow Presses Toggle (IMG_5139!) */}
            <Show when={currentGameCatalog().supportsPress}>
              <div class="px-4 py-3.5 space-y-2.5">
                <div class="flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="text-sm font-bold text-ch-ink">Allow presses</div>
                    <p class="text-[11px] text-ch-muted leading-snug mt-0.5">
                      If a match is won before its last hole or falls behind, start a new parallel bet called a press.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAllowPresses(!allowPresses())}
                    class={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 flex items-center cursor-pointer ${
                      allowPresses() ? 'bg-ch-turf' : 'bg-ch-raised border border-ch-border'
                    }`}
                  >
                    <div
                      class={`w-6 h-6 rounded-full bg-white shadow transition-transform ${
                        allowPresses() ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <Show when={allowPresses()}>
                  <div class="flex items-center gap-1.5 pt-1">
                    <span class="text-[11px] font-bold text-ch-muted">Auto-Press:</span>
                    {[
                      { label: 'Manual', val: 0 },
                      { label: '2 Down', val: 2 },
                      { label: '1 Down', val: 1 },
                    ].map((opt) => (
                      <Chip
                        size="xs"
                        tone="turf"
                        active={autoPressAt() === opt.val}
                        onClick={() => setAutoPressAt(opt.val)}
                      >
                        {opt.label}
                      </Chip>
                    ))}
                  </div>
                </Show>
              </div>
            </Show>

            {/* Skins Birdie & Eagle Custom Payouts + Extra Options */}
            <Show when={selectedGameType() === 'skins'}>
              <div class="flex items-center justify-between px-4 py-3 gap-3">
                <div>
                  <span class="text-sm font-semibold text-ch-ink">🐦 Birdie skin payout</span>
                  <p class="text-[11px] text-ch-muted">Leave blank to use base skin stake</p>
                </div>
                <div class="flex items-center gap-1.5 bg-ch-inset border-[1.5px] border-ch-border focus-within:border-ch-turf rounded-2xl px-3 py-1.5">
                  <span class="text-sm font-bold text-ch-muted">{stakeSymbol()}</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={skinsBirdieStake()}
                    placeholder={String(unitStake())}
                    onInput={(e) => setSkinsBirdieStake(e.currentTarget.value)}
                    class="w-16 bg-transparent font-score text-sm font-extrabold text-ch-ink text-right focus:outline-none placeholder:text-ch-subtle"
                  />
                </div>
              </div>

              <div class="flex items-center justify-between px-4 py-3 gap-3">
                <div>
                  <span class="text-sm font-semibold text-ch-ink">🦅 Eagle skin payout</span>
                  <p class="text-[11px] text-ch-muted">Leave blank to use base skin stake</p>
                </div>
                <div class="flex items-center gap-1.5 bg-ch-inset border-[1.5px] border-ch-border focus-within:border-ch-turf rounded-2xl px-3 py-1.5">
                  <span class="text-sm font-bold text-ch-muted">{stakeSymbol()}</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={skinsEagleStake()}
                    placeholder={String(unitStake())}
                    onInput={(e) => setSkinsEagleStake(e.currentTarget.value)}
                    class="w-16 bg-transparent font-score text-sm font-extrabold text-ch-ink text-right focus:outline-none placeholder:text-ch-subtle"
                  />
                </div>
              </div>

              <div class="px-4 py-3 flex flex-wrap gap-1.5">
                <Chip size="xs" tone="turf" active={carryovers()} onClick={() => setCarryovers(!carryovers())}>
                  Carryovers
                </Chip>
                <Chip size="xs" tone="turf" active={validateCarryover()} onClick={() => setValidateCarryover(!validateCarryover())}>
                  Par to Validate
                </Chip>
                <Chip size="xs" tone="turf" active={backNineDouble()} onClick={() => setBackNineDouble(!backNineDouble())}>
                  Back-9 2x
                </Chip>
              </div>
            </Show>

            <Show when={selectedGameType() === 'vegas'}>
              <div class="px-4 py-3 flex flex-wrap gap-1.5">
                <Chip size="xs" tone="turf" active={birdieFlip()} onClick={() => setBirdieFlip(!birdieFlip())}>
                  Birdie Flip (45→54)
                </Chip>
                <Chip size="xs" tone="turf" active={eagleDoubleFlip()} onClick={() => setEagleDoubleFlip(!eagleDoubleFlip())}>
                  Eagle 2x Flip
                </Chip>
              </div>
            </Show>
          </Card>

          <Show when={selectedGameType() === 'nassau' && matchPayoutMode() === 'flat'}>
            <p class="text-[11px] text-ch-muted px-1 leading-relaxed">
              Each nine is worth this much. The overall is the rest of the pot. Leave it empty for equal thirds.
            </p>
          </Show>
        </div>

        {/* SCORING TYPE (Gross | Net) */}
        <div class="space-y-2">
          <div class="text-[11px] font-black uppercase tracking-widest text-ch-muted px-1">
            SCORING TYPE
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            {(['gross', 'net'] as const).map((mode) => (
              <button
                type="button"
                onClick={() => setScoringMode(mode)}
                class={`ch-btn-3d py-3 rounded-full font-display font-extrabold text-sm border-[1.5px] transition-all cursor-pointer capitalize ${
                  scoringMode() === mode
                    ? 'bg-ch-turf text-ch-turf-ink border-ch-turf-deep'
                    : 'bg-ch-surface text-ch-ink border-ch-turf/40 hover:border-ch-turf'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Stackable Side Games */}
        <div class="space-y-2">
          <div class="text-[11px] font-black uppercase tracking-widest text-ch-muted px-1">
            OPTIONAL SIDE GAMES
          </div>
          <div class="flex flex-wrap gap-2">
            <Chip size="sm" tone="turf" active={enableJunk()} onClick={() => setEnableJunk(!enableJunk())}>
              🎯 Junk / Dots
            </Chip>
            <Chip size="sm" tone="coral" active={enableSnake()} onClick={() => setEnableSnake(!enableSnake())}>
              🐍 Snake
            </Chip>
            <Chip size="sm" tone="gold" active={enableRabbit()} onClick={() => setEnableRabbit(!enableRabbit())}>
              🐇 Rabbit
            </Chip>
          </div>

          <Show when={enableJunk()}>
            <Card padding="sm" class="rounded-2xl space-y-3">
              <div class="grid grid-cols-3 gap-2 text-xs">
                <div class="space-y-1">
                  <label class="block text-[10px] font-bold uppercase text-ch-muted">
                    Base ({stakeSymbol()}/dot)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.25"
                    value={junkStake()}
                    onInput={(e) => setJunkStake(Math.max(0.25, Number(e.currentTarget.value) || 1))}
                    class="w-full bg-ch-inset border-[1.5px] border-ch-border rounded-xl px-2 py-1.5 font-score text-xs font-extrabold text-ch-ink text-center"
                  />
                </div>
                <div class="space-y-1">
                  <label class="block text-[10px] font-bold uppercase text-ch-turf">
                    🐦 Birdie ({stakeSymbol()})
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={junkBirdieStake()}
                    placeholder={String(junkStake())}
                    onInput={(e) => setJunkBirdieStake(e.currentTarget.value)}
                    class="w-full bg-ch-inset border-[1.5px] border-ch-border rounded-xl px-2 py-1.5 font-score text-xs font-extrabold text-ch-ink text-center"
                  />
                </div>
                <div class="space-y-1">
                  <label class="block text-[10px] font-bold uppercase text-ch-gold">
                    🦅 Eagle ({stakeSymbol()})
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={junkEagleStake()}
                    placeholder={String(junkStake() * 2)}
                    onInput={(e) => setJunkEagleStake(e.currentTarget.value)}
                    class="w-full bg-ch-inset border-[1.5px] border-ch-border rounded-xl px-2 py-1.5 font-score text-xs font-extrabold text-ch-ink text-center"
                  />
                </div>
              </div>
              <div class="flex flex-wrap gap-1">
                <For each={JUNK_DEFINITIONS}>
                  {(jd) => (
                    <Chip
                      size="xs"
                      tone="turf"
                      active={junkTypes().includes(jd.type)}
                      onClick={() => toggleJunkType(jd.type)}
                    >
                      {jd.emoji} {jd.label}
                    </Chip>
                  )}
                </For>
              </div>
            </Card>
          </Show>

          <Show when={enableSnake()}>
            <Card padding="sm" class="rounded-2xl flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-1.5">
                <span class="font-bold text-ch-ink">🐍 Snake ({stakeSymbol()})</span>
                <input
                  type="number"
                  min="1"
                  value={snakeStake()}
                  onInput={(e) => setSnakeStake(Math.max(1, Number(e.currentTarget.value) || 5))}
                  class="w-14 bg-ch-inset border border-ch-border rounded-lg px-1.5 py-1 font-score text-xs font-bold text-center"
                />
              </div>
              <div class="flex gap-1">
                {(['flat', 'escalating', 'doubling'] as const).map((m) => (
                  <Chip size="xs" tone="coral" active={snakeMode() === m} onClick={() => setSnakeMode(m)}>
                    {m}
                  </Chip>
                ))}
              </div>
            </Card>
          </Show>

          <Show when={enableRabbit()}>
            <Card padding="sm" class="rounded-2xl flex items-center justify-between text-xs">
              <span class="font-bold text-ch-ink">🐇 Rabbit Stake ({stakeSymbol()}/9)</span>
              <input
                type="number"
                min="1"
                value={rabbitStake()}
                onInput={(e) => setRabbitStake(Math.max(1, Number(e.currentTarget.value) || 5))}
                class="w-16 bg-ch-inset border border-ch-border rounded-lg px-2 py-1 font-score text-xs font-bold text-center"
              />
            </Card>
          </Show>
        </div>

        <Button
          variant="turf"
          size="lg"
          fullWidth
          onClick={() => {
            setGameConfigured(true);
            setError('');
            setView('summary');
          }}
          class="rounded-full py-4 text-base"
        >
          Continue
        </Button>
      </Show>
    </PageShell>
  );
}
