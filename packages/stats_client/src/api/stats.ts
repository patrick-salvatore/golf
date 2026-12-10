import api from './client';

export type TimeRange = 'last5' | 'last10' | 'last20' | 'all';

export interface StatsParams {
  range?: TimeRange;
  perRound?: boolean;
}

export interface ClubStatEntry {
  club_definition_id: number;
  usage_count: number;
}

export interface PerRoundStats {
  id: number;
  date: string;
  course_name: string;
  score: number;
  score_to_par: number;
  total_par: number;
  total_holes: number;
  gir_pct: number;
  gir_hit: number;
  gir_total: number;
  fairway_pct: number;
  fairway_hit: number;
  fairway_total: number;
  total_putts: number;
  avg_putts: number;
  three_putts: number;
  one_putts: number;
  sg_putting: number | null;
  sg_ott: number | null;
  sg_app: number | null;
  sg_arg: number | null;
  scrambling_pct: number;
  up_and_down_pct: number;
  sand_save_pct: number;
  club_stats: ClubStatEntry[];
}

export interface DashboardStats {
  round_count: number;
  total_holes: number;

  avg_score: number;
  avg_score_to_par: number;
  avg_par3: number;
  avg_par4: number;
  avg_par5: number;

  fairways: {
    total: number;
    hit: number;
    pct: number;
    miss_left: number;
    miss_right: number;
  };

  gir: {
    total: number;
    hit: number;
    pct: number;
  };

  approach: {
    proximity: Record<string, number>;
  };

  putting: {
    total_holes: number;
    total_putts: number;
    avg_putts_per_round: number;
    avg_putts_per_hole: number;
    three_putts: number;
    three_putt_pct: number;
    one_putts: number;
    one_putt_pct: number;
    putts_by_prox: Record<string, { putts: number; count: number }>;
  };

  sg_putting: {
    avg_per_round: number | null;
  };

  sg_ott: {
    avg_per_round: number | null;
  };

  sg_app: {
    avg_per_round: number | null;
  };

  sg_arg: {
    avg_per_round: number | null;
  };

  club_stats: ClubStatEntry[];

  scrambling: {
    pct: number;
    attempts: number;
    successes: number;
  };

  up_and_down: {
    pct: number;
    attempts: number;
    successes: number;
  };

  sand_save: {
    pct: number;
    attempts: number;
    successes: number;
  };

  rounds: PerRoundStats[];
}

export interface SingleRoundStats {
  id: number;
  date: string;
  course_name: string;
  score: number;
  score_to_par: number;
  total_par: number;
  total_holes: number;

  gir_pct: number;
  gir_hit: number;
  gir_total: number;

  fairway_pct: number;
  fairway_hit: number;
  fairway_total: number;
  fairway_miss_left: number;
  fairway_miss_right: number;

  total_putts: number;
  avg_putts: number;
  three_putts: number;
  three_putt_pct: number;
  one_putts: number;
  one_putt_pct: number;
  putts_by_prox: Record<string, { putts: number; count: number }>;
  proximity_buckets: Record<string, number>;

  avg_par3: number | null;
  avg_par4: number | null;
  avg_par5: number | null;

  sg_putting: number | null;
  sg_ott: number | null;
  sg_app: number | null;
  sg_arg: number | null;
  scrambling_pct: number;
  up_and_down_pct: number;
  sand_save_pct: number;
  penalty_drops_total: number;
  club_stats: ClubStatEntry[];
}

export async function getRoundStats(serverId: number): Promise<SingleRoundStats> {
  const response = await api.get(`/rounds/${serverId}/stats`);
  return response.data.data;
}

export async function compareRounds(serverIds: number[]): Promise<SingleRoundStats[]> {
  const response = await api.get('/stats/compare', {
    params: { ids: serverIds.join(',') },
  });
  return response.data.data;
}

function rangeToParam(range: TimeRange): Record<string, string> {
  const map: Record<TimeRange, string> = {
    last5:  '5',
    last10: '10',
    last20: '20',
    all:    '',
  };
  const v = map[range];
  return v ? { rounds: v } : {};
}

export async function getStats(params: StatsParams = {}): Promise<DashboardStats> {
  const { range = 'all', perRound = true } = params;
  const query: Record<string, string> = {
    ...rangeToParam(range),
    ...(perRound ? { per_round: 'true' } : {}),
  };
  const response = await api.get('/stats', { params: query });
  return response.data.data;
}
