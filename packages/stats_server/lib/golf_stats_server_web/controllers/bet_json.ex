defmodule GolfStatsServerWeb.BetJSON do
  alias GolfStatsServer.Bets
  alias GolfStatsServer.Bets.{Series, Match, MatchPlayer, MatchGame, SideBet, MatchEvent}

  def matches(%{matches: matches}) do
    %{data: Enum.map(matches, &match_data/1)}
  end

  def match(%{match: match}) do
    %{data: match_data(match)}
  end

  def side_bet(%{side_bet: sb}) do
    %{data: side_bet_data(sb)}
  end

  def events(%{events: events}) do
    %{data: Enum.map(events, &event_data/1)}
  end

  def series_list(%{series: list}) do
    %{data: Enum.map(list, &series_data/1)}
  end

  def series(%{series: s}) do
    %{data: series_data(s)}
  end

  def match_data(%Match{} = m) do
    %{
      id: m.id,
      join_code: m.join_code,
      name: m.name,
      course_id: m.course_id,
      course_name: m.course_name,
      holes_count: m.holes_count,
      status: m.status,
      stake_unit: m.stake_unit,
      stake_symbol: m.stake_symbol,
      series_id: m.series_id,
      series_name:
        if(Ecto.assoc_loaded?(m.series) && m.series,
          do: m.series.name,
          else: nil
        ),
      parent_match_id: m.parent_match_id,
      extension_type: m.extension_type,
      created_by_user_id: m.created_by_user_id,
      created_by_username:
        if(Ecto.assoc_loaded?(m.created_by_user) && m.created_by_user,
          do: m.created_by_user.username,
          else: nil
        ),
      created_by_display_name:
        if(Ecto.assoc_loaded?(m.created_by_user) && m.created_by_user,
          do: m.created_by_user.display_name || m.created_by_user.username,
          else: nil
        ),
      hole_meta: Bets.decode_json(m.hole_meta_json, []),
      settings: Bets.decode_json(m.settings_json, %{}),
      started_at: m.started_at,
      ended_at: m.ended_at,
      archived_at: m.archived_at,
      void_reason: m.void_reason,
      inserted_at: m.inserted_at,
      players: if(Ecto.assoc_loaded?(m.players), do: Enum.map(m.players, &player_data/1), else: []),
      games: if(Ecto.assoc_loaded?(m.games), do: Enum.map(m.games, &game_data/1), else: []),
      side_bets: if(Ecto.assoc_loaded?(m.side_bets), do: Enum.map(m.side_bets, &side_bet_data/1), else: []),
      events: if(Ecto.assoc_loaded?(m.events), do: Enum.map(m.events, &event_data/1), else: [])
    }
  end

  def player_data(%MatchPlayer{} = p) do
    %{
      id: p.id,
      match_id: p.match_id,
      user_id: p.user_id,
      username: if(Ecto.assoc_loaded?(p.user) && p.user, do: p.user.username, else: nil),
      guest_name: p.guest_name,
      display_name: p.display_name,
      handicap: p.handicap,
      team_id: p.team_id,
      seat_order: p.seat_order,
      linked_round_id: p.linked_round_id
    }
  end

  def game_data(%MatchGame{} = g) do
    %{
      id: g.id,
      match_id: g.match_id,
      game_type: g.game_type,
      name: g.name,
      is_side_bet: g.is_side_bet,
      parent_game_id: g.parent_game_id,
      participant_ids: Bets.decode_json(g.participant_ids_json, []),
      start_hole: g.start_hole,
      end_hole: g.end_hole,
      config: Bets.decode_json(g.config_json, %{}),
      voided_at: g.voided_at,
      void_reason: g.void_reason
    }
  end

  def side_bet_data(%SideBet{} = sb) do
    %{
      id: sb.id,
      match_id: sb.match_id,
      parent_game_id: sb.parent_game_id,
      hole_number: sb.hole_number,
      start_hole: sb.start_hole,
      end_hole: sb.end_hole,
      kind: sb.kind,
      title: sb.title,
      proposer_player_id: sb.proposer_player_id,
      takers: Bets.decode_json(sb.takers_json, []),
      stake: sb.stake,
      odds_num: sb.odds_num,
      odds_den: sb.odds_den,
      multiplier: sb.multiplier,
      auto_resolve_rule: sb.auto_resolve_rule,
      status: sb.status,
      winner_player_ids: Bets.decode_json(sb.winner_player_ids_json, []),
      notes: sb.notes,
      inserted_at: sb.inserted_at
    }
  end

  def event_data(%MatchEvent{} = e) do
    %{
      id: e.id,
      match_id: e.match_id,
      client_event_id: e.client_event_id,
      hole_number: e.hole_number,
      event_type: e.event_type,
      actor_player_id: e.actor_player_id,
      payload: Bets.decode_json(e.payload_json, %{}),
      inserted_at: e.inserted_at
    }
  end

  def series_data(%Series{} = s) do
    %{
      id: s.id,
      name: s.name,
      description: s.description,
      status: s.status,
      carryover_enabled: s.carryover_enabled,
      stake_unit: s.stake_unit,
      stake_symbol: s.stake_symbol,
      created_by_user_id: s.created_by_user_id,
      inserted_at: s.inserted_at,
      matches: if(Ecto.assoc_loaded?(s.matches), do: Enum.map(s.matches, &match_data/1), else: [])
    }
  end
end
