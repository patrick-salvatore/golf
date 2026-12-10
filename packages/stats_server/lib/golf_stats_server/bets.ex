defmodule GolfStatsServer.Bets do
  @moduledoc """
  The Bets context — manages money matches, series, players, stacked games,
  throw-in side bets underneath main bets, and event-sourced match actions.
  """

  import Ecto.Query, warn: false
  alias GolfStatsServer.Repo
  alias GolfStatsServer.Accounts.User
  alias GolfStatsServer.Bets.{Series, Match, MatchPlayer, MatchGame, SideBet, MatchEvent}

  @code_alphabet ~c"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

  # ── Join Codes ──────────────────────────────────────────────────────────────

  def generate_join_code do
    code =
      1..6
      |> Enum.map(fn _ -> Enum.random(@code_alphabet) end)
      |> List.to_string()

    case Repo.get_by(Match, join_code: code) do
      nil -> code
      _ -> generate_join_code()
    end
  end

  # ── Matches ─────────────────────────────────────────────────────────────────

  def list_matches_for_user(%User{id: user_id}, opts \\ []) do
    archived_mode = Keyword.get(opts, :archived, :exclude)

    base =
      Match
      |> join(:left, [m], p in MatchPlayer, on: p.match_id == m.id)
      |> where([m, p], m.created_by_user_id == ^user_id or p.user_id == ^user_id)

    filtered =
      case archived_mode do
        :only -> where(base, [m, _p], not is_nil(m.archived_at) or m.status == "voided")
        :all -> base
        _ -> where(base, [m, _p], is_nil(m.archived_at) and m.status != "voided")
      end

    filtered
    |> distinct(true)
    |> order_by([m], desc: m.inserted_at)
    |> Repo.all()
    |> preload_match()
  end

  def get_match_full(id) do
    case Repo.get(Match, id) do
      nil -> nil
      match -> preload_match(match)
    end
  end

  def get_match_by_join_code(code) do
    normalized = code |> to_string() |> String.trim() |> String.upcase()

    if normalized == "" do
      nil
    else
      Match
      |> where([m], m.join_code == ^normalized and m.status not in ["completed", "voided"] and is_nil(m.archived_at))
      |> Repo.one()
      |> case do
        nil -> nil
        match -> preload_match(match)
      end
    end
  end

  def preload_match(match_or_list) do
    Repo.preload(match_or_list, [
      :series,
      :created_by_user,
      players: from(p in MatchPlayer, order_by: [asc: p.seat_order, asc: p.id], preload: [:user]),
      games: from(g in MatchGame, order_by: [asc: g.is_side_bet, asc: g.id]),
      side_bets: from(s in SideBet, order_by: [asc: s.inserted_at, asc: s.id]),
      events: from(e in MatchEvent, order_by: [asc: e.inserted_at, asc: e.id])
    ])
  end

  def create_match(%User{} = user, attrs) do
    Repo.transaction(fn ->
      join_code = Map.get(attrs, "join_code") || generate_join_code()

      match_attrs = %{
        join_code: join_code,
        name: normalize_blank(Map.get(attrs, "name")),
        course_id: normalize_int(Map.get(attrs, "course_id")),
        course_name: normalize_blank(Map.get(attrs, "course_name")),
        holes_count: Map.get(attrs, "holes_count") || 18,
        status: Map.get(attrs, "status") || "active",
        stake_unit: Map.get(attrs, "stake_unit") || "dollars",
        stake_symbol: Map.get(attrs, "stake_symbol") || "$",
        series_id: normalize_int(Map.get(attrs, "series_id")),
        parent_match_id: normalize_int(Map.get(attrs, "parent_match_id")),
        extension_type: Map.get(attrs, "extension_type"),
        created_by_user_id: user.id,
        hole_meta_json: encode_json(Map.get(attrs, "hole_meta", [])),
        settings_json: encode_json(Map.get(attrs, "settings", %{})),
        started_at: DateTime.utc_now() |> DateTime.truncate(:second)
      }

      case %Match{} |> Match.changeset(match_attrs) |> Repo.insert() do
        {:ok, match} ->
          players_input = Map.get(attrs, "players", [])

          {players, temp_id_map} =
            players_input
            |> Enum.with_index()
            |> Enum.map_reduce(%{}, fn {p, idx}, acc ->
              player_attrs = %{
                match_id: match.id,
                user_id: normalize_int(p["user_id"]),
                guest_name: p["guest_name"],
                display_name: p["display_name"] || p["guest_name"] || "Player #{idx + 1}",
                handicap: parse_float(p["handicap"], 0.0),
                team_id: p["team_id"],
                seat_order: p["seat_order"] || idx,
                linked_round_id: normalize_int(p["linked_round_id"])
              }

              case %MatchPlayer{} |> MatchPlayer.changeset(player_attrs) |> Repo.insert() do
                {:ok, saved_player} ->
                  temp_key = p["temp_id"] || p["id"]
                  acc = if temp_key, do: Map.put(acc, to_string(temp_key), saved_player.id), else: acc
                  {saved_player, acc}

                {:error, changeset} ->
                  Repo.rollback(changeset)
              end
            end)

          games_input = Map.get(attrs, "games", [])
          all_player_ids = Enum.map(players, & &1.id)

          Enum.each(games_input, fn g ->
            raw_pids = g["participant_ids"] || []

            resolved_pids =
              if raw_pids == [] do
                all_player_ids
              else
                Enum.map(raw_pids, fn pid ->
                  Map.get(temp_id_map, to_string(pid), normalize_int(pid))
                end)
                |> Enum.reject(&is_nil/1)
              end

            game_attrs = %{
              match_id: match.id,
              game_type: g["game_type"],
              name: g["name"] || g["game_type"],
              is_side_bet: g["is_side_bet"] == true,
              parent_game_id: normalize_int(g["parent_game_id"]),
              participant_ids_json: encode_json(resolved_pids),
              start_hole: g["start_hole"] || 1,
              end_hole: g["end_hole"] || match.holes_count,
              config_json: encode_json(g["config"] || %{})
            }

            case %MatchGame{} |> MatchGame.changeset(game_attrs) |> Repo.insert() do
              {:ok, _game} -> :ok
              {:error, changeset} -> Repo.rollback(changeset)
            end
          end)

          preload_match(match)

        {:error, changeset} ->
          Repo.rollback(changeset)
      end
    end)
  end

  def update_match(%Match{} = match, attrs) do
    prev_join_code = match.join_code
    next_status = attrs["status"] || match.status

    update_attrs =
      %{}
      |> maybe_put(:name, attrs["name"])
      |> maybe_put(:status, attrs["status"])
      |> maybe_put(:holes_count, attrs["holes_count"])
      |> maybe_put(:series_id, normalize_int(attrs["series_id"]))
      |> maybe_put(:stake_unit, attrs["stake_unit"])
      |> maybe_put(:stake_symbol, attrs["stake_symbol"])
      |> maybe_put(:hole_meta_json, if(Map.has_key?(attrs, "hole_meta"), do: encode_json(attrs["hole_meta"])))
      |> maybe_put(:settings_json, if(Map.has_key?(attrs, "settings"), do: encode_json(attrs["settings"])))
      |> maybe_put(:ended_at, if(attrs["status"] == "completed" && is_nil(match.ended_at), do: DateTime.utc_now() |> DateTime.truncate(:second)))

    # Security: revoke/delete join_code once match is completed; issue a fresh code if re-opened
    update_attrs =
      cond do
        next_status == "completed" ->
          Map.put(update_attrs, :join_code, nil)

        next_status != "completed" and is_nil(match.join_code) ->
          Map.put(update_attrs, :join_code, generate_join_code())

        true ->
          update_attrs
      end

    case match |> Match.changeset(update_attrs) |> Repo.update() do
      {:ok, updated} ->
        full = preload_match(updated)
        broadcast_code = full.join_code || prev_join_code
        broadcast_match(broadcast_code, "match_updated", GolfStatsServerWeb.BetJSON.match_data(full))
        {:ok, full}

      error ->
        error
    end
  end

  def delete_match(%Match{} = match, %User{id: user_id}) do
    cond do
      match.created_by_user_id != user_id ->
        {:error, :forbidden}

      match.status == "completed" ->
        {:error, :match_completed}

      true ->
        Repo.delete(match)
    end
  end

  def delete_match(%Match{} = match) do
    if match.status == "completed" do
      {:error, :match_completed}
    else
      Repo.delete(match)
    end
  end

  @doc """
  Admin-only void/cancel for an in-progress match.
  Completed matches are permanently locked and cannot be voided or archived.
  Clears the slate ($0 for all players), cancels open side bets, revokes join_code,
  and tombstones the match in the Graveyard.
  """
  def void_match(%Match{} = match, %User{id: user_id}, reason \\ nil) do
    cond do
      match.created_by_user_id != user_id ->
        {:error, :forbidden}

      match.status == "completed" ->
        {:error, :match_completed}

      match.status == "voided" ->
        {:ok, preload_match(match)}

      true ->
        prev_code = match.join_code
        now = DateTime.utc_now() |> DateTime.truncate(:second)
        clean_reason = normalize_blank(reason)

        Repo.transaction(fn ->
          # Void all games inside the match
          from(g in MatchGame, where: g.match_id == ^match.id and is_nil(g.voided_at))
          |> Repo.update_all(set: [voided_at: now, void_reason: clean_reason])

          # Cancel all side bets inside the match
          from(s in SideBet, where: s.match_id == ^match.id and s.status != "cancelled")
          |> Repo.update_all(set: [status: "cancelled"])

          case match
               |> Match.changeset(%{
                 status: "voided",
                 archived_at: now,
                 void_reason: clean_reason,
                 join_code: nil
               })
               |> Repo.update() do
            {:ok, updated} ->
              full = preload_match(updated)
              broadcast_match(prev_code, "match_updated", GolfStatsServerWeb.BetJSON.match_data(full))
              full

            {:error, changeset} ->
              Repo.rollback(changeset)
          end
        end)
    end
  end

  @doc """
  Admin-only void/cancel for a single game inside an active match.
  Keeps the rest of the match running while clearing the slate ($0) for that specific bet.
  """
  def void_game(%Match{} = match, game_id, %User{id: user_id}, reason \\ nil) do
    cond do
      match.created_by_user_id != user_id ->
        {:error, :forbidden}

      match.status in ["completed", "voided"] ->
        {:error, :match_completed}

      true ->
        case Repo.get_by(MatchGame, id: game_id, match_id: match.id) do
          nil ->
            {:error, :not_found}

          game ->
            now = DateTime.utc_now() |> DateTime.truncate(:second)
            clean_reason = normalize_blank(reason)

            case game
                 |> MatchGame.changeset(%{voided_at: now, void_reason: clean_reason})
                 |> Repo.update() do
              {:ok, _updated_game} ->
                full = get_match_full(match.id)
                broadcast_match(full.join_code, "match_updated", GolfStatsServerWeb.BetJSON.match_data(full))
                {:ok, full}

              err ->
                err
            end
        end
    end
  end

  def join_match(%User{} = user, join_code, opts \\ %{}) do
    case get_match_by_join_code(join_code) do
      nil ->
        {:error, :not_found}

      match ->
        existing = Enum.find(match.players, fn p -> p.user_id == user.id end)

        cond do
          existing != nil ->
            {:ok, match}

          opts["claim_player_id"] != nil ->
            claim_id = normalize_int(opts["claim_player_id"])
            case Enum.find(match.players, fn p -> p.id == claim_id and is_nil(p.user_id) end) do
              nil ->
                {:error, :seat_unavailable}

              guest_player ->
                {:ok, _} =
                  guest_player
                  |> MatchPlayer.changeset(%{
                    user_id: user.id,
                    display_name: user.display_name || user.username,
                    handicap: user.handicap_index || guest_player.handicap
                  })
                  |> Repo.update()

                full = get_match_full(match.id)
                broadcast_match(full.join_code, "match_updated", GolfStatsServerWeb.BetJSON.match_data(full))
                {:ok, full}
            end

          true ->
            seat_order = length(match.players)

            {:ok, new_player} =
              %MatchPlayer{}
              |> MatchPlayer.changeset(%{
                match_id: match.id,
                user_id: user.id,
                display_name: user.display_name || user.username,
                handicap: parse_float(opts["handicap"], user.handicap_index || 0.0),
                team_id: opts["team_id"],
                seat_order: seat_order
              })
              |> Repo.insert()

            # Add new player to non-side-bet games automatically if match is still in setup
            if match.status == "setup" do
              Enum.each(match.games, fn g ->
                unless g.is_side_bet do
                  pids = decode_json(g.participant_ids_json, []) ++ [new_player.id]
                  g |> MatchGame.changeset(%{participant_ids_json: encode_json(Enum.uniq(pids))}) |> Repo.update()
                end
              end)
            end

            full = get_match_full(match.id)
            broadcast_match(full.join_code, "match_updated", GolfStatsServerWeb.BetJSON.match_data(full))
            {:ok, full}
        end
    end
  end

  def link_player_round(%Match{} = match, %User{} = user, round_id) do
    case Enum.find(match.players, fn p -> p.user_id == user.id end) do
      nil ->
        {:error, :not_in_match}

      player ->
        case player |> MatchPlayer.changeset(%{linked_round_id: normalize_int(round_id)}) |> Repo.update() do
          {:ok, _} ->
            full = get_match_full(match.id)
            {:ok, full}

          err ->
            err
        end
    end
  end

  # ── Games (including Underlying Side Matches) ──────────────────────────────

  def add_game(%Match{} = match, attrs) do
    all_pids = Enum.map(match.players, & &1.id)
    pids = case attrs["participant_ids"] do
      list when is_list(list) and length(list) > 0 -> list
      _ -> all_pids
    end

    game_attrs = %{
      match_id: match.id,
      game_type: attrs["game_type"],
      name: attrs["name"] || attrs["game_type"],
      is_side_bet: attrs["is_side_bet"] == true,
      parent_game_id: normalize_int(attrs["parent_game_id"]),
      participant_ids_json: encode_json(pids),
      start_hole: attrs["start_hole"] || 1,
      end_hole: attrs["end_hole"] || match.holes_count,
      config_json: encode_json(attrs["config"] || %{})
    }

    case %MatchGame{} |> MatchGame.changeset(game_attrs) |> Repo.insert() do
      {:ok, game} ->
        full = get_match_full(match.id)
        broadcast_match(full.join_code, "match_updated", GolfStatsServerWeb.BetJSON.match_data(full))
        {:ok, game, full}

      error ->
        error
    end
  end

  # ── Side Bets Underneath Main Bet ───────────────────────────────────────────

  def create_side_bet(%Match{} = match, attrs) do
    sb_attrs = %{
      match_id: match.id,
      parent_game_id: normalize_int(attrs["parent_game_id"]),
      hole_number: normalize_int(attrs["hole_number"]),
      start_hole: normalize_int(attrs["start_hole"]),
      end_hole: normalize_int(attrs["end_hole"]),
      kind: attrs["kind"] || "prop",
      title: attrs["title"] || "Side Bet",
      proposer_player_id: normalize_int(attrs["proposer_player_id"]),
      takers_json: encode_json(attrs["takers"] || []),
      stake: parse_float(attrs["stake"], 1.0),
      odds_num: normalize_int(attrs["odds_num"]) || 1,
      odds_den: normalize_int(attrs["odds_den"]) || 1,
      multiplier: normalize_int(attrs["multiplier"]) || 1,
      auto_resolve_rule: attrs["auto_resolve_rule"],
      status: attrs["status"] || "active",
      winner_player_ids_json: encode_json(attrs["winner_player_ids"] || []),
      notes: attrs["notes"]
    }

    case %SideBet{} |> SideBet.changeset(sb_attrs) |> Repo.insert() do
      {:ok, side_bet} ->
        broadcast_match(match.join_code, "side_bet_created", GolfStatsServerWeb.BetJSON.side_bet_data(side_bet))
        {:ok, side_bet}

      error ->
        error
    end
  end

  def update_side_bet(%Match{} = match, side_bet_id, attrs) do
    case Repo.get_by(SideBet, id: side_bet_id, match_id: match.id) do
      nil ->
        {:error, :not_found}

      sb ->
        update_attrs =
          %{}
          |> maybe_put(:title, attrs["title"])
          |> maybe_put(:status, attrs["status"])
          |> maybe_put(:stake, if(Map.has_key?(attrs, "stake"), do: parse_float(attrs["stake"], sb.stake)))
          |> maybe_put(:odds_num, normalize_int(attrs["odds_num"]))
          |> maybe_put(:odds_den, normalize_int(attrs["odds_den"]))
          |> maybe_put(:multiplier, normalize_int(attrs["multiplier"]))
          |> maybe_put(:notes, attrs["notes"])
          |> maybe_put(:takers_json, if(Map.has_key?(attrs, "takers"), do: encode_json(attrs["takers"])))
          |> maybe_put(:winner_player_ids_json, if(Map.has_key?(attrs, "winner_player_ids"), do: encode_json(attrs["winner_player_ids"])))

        case sb |> SideBet.changeset(update_attrs) |> Repo.update() do
          {:ok, updated} ->
            broadcast_match(match.join_code, "side_bet_updated", GolfStatsServerWeb.BetJSON.side_bet_data(updated))
            {:ok, updated}

          error ->
            error
        end
    end
  end

  # ── Event Log (Scores, Presses, Doubles, Hammers, Wolf, Banker, Junk) ──────

  def record_events(%Match{} = match, events_list) when is_list(events_list) do
    saved =
      Enum.reduce(events_list, [], fn ev, acc ->
        client_id = ev["client_event_id"] || Ecto.UUID.generate()

        attrs = %{
          match_id: match.id,
          client_event_id: client_id,
          hole_number: normalize_int(ev["hole_number"]),
          event_type: ev["event_type"],
          actor_player_id: normalize_int(ev["actor_player_id"]),
          payload_json: encode_json(ev["payload"] || %{})
        }

        case Repo.get_by(MatchEvent, match_id: match.id, client_event_id: client_id) do
          nil ->
            case %MatchEvent{} |> MatchEvent.changeset(attrs) |> Repo.insert() do
              {:ok, inserted} -> [inserted | acc]
              {:error, _} -> acc
            end

          existing ->
            [existing | acc]
        end
      end)
      |> Enum.reverse()

    if saved != [] do
      broadcast_match(
        match.join_code,
        "events_recorded",
        %{events: Enum.map(saved, &GolfStatsServerWeb.BetJSON.event_data/1)}
      )
    end

    {:ok, saved}
  end

  # ── Match Extensions (Bye, Playoff, 9->18, Run It Back / Series) ───────────

  def extend_match(%Match{} = parent_match, %User{} = user, attrs) do
    parent = preload_match(parent_match)
    ext_type = attrs["extension_type"] || "rematch"

    case ext_type do
      "playoff" ->
        # Add extra holes in-place to the current match!
        extra_holes = normalize_int(attrs["extra_holes"]) || 1
        new_count = parent.holes_count + extra_holes
        hole_meta = decode_json(parent.hole_meta_json, [])

        added_meta =
          for h <- (parent.holes_count + 1)..new_count do
            template = Enum.at(hole_meta, rem(h - 1, max(length(hole_meta), 1))) || %{"par" => 4, "handicap" => h}
            %{"holeNumber" => h, "par" => template["par"] || 4, "handicap" => template["handicap"] || h}
          end

        {:ok, updated} =
          update_match(parent, %{
            "holes_count" => new_count,
            "status" => "active",
            "hole_meta" => hole_meta ++ added_meta
          })

        record_events(updated, [
          %{
            "client_event_id" => Ecto.UUID.generate(),
            "hole_number" => parent.holes_count + 1,
            "event_type" => "match_extend",
            "payload" => %{"extension_type" => "playoff", "new_holes_count" => new_count}
          }
        ])

        {:ok, get_match_full(updated.id)}

      "back_nine" ->
        # Upgrade a 9-hole match to 18 holes in-place
        new_count = max(parent.holes_count, 18)
        hole_meta = decode_json(parent.hole_meta_json, [])

        added_meta =
          if length(hole_meta) < 18 do
            for h <- (length(hole_meta) + 1)..18 do
              %{"holeNumber" => h, "par" => 4, "handicap" => h}
            end
          else
            []
          end

        {:ok, updated} =
          update_match(parent, %{
            "holes_count" => new_count,
            "status" => "active",
            "hole_meta" => hole_meta ++ added_meta
          })

        # Optionally add a back-9 side game
        if attrs["add_back_nine_game"] do
          add_game(updated, %{
            "game_type" => attrs["game_type"] || "match_play",
            "name" => attrs["game_name"] || "Back 9 Extension",
            "is_side_bet" => false,
            "start_hole" => 10,
            "end_hole" => 18,
            "config" => attrs["config"] || %{"stake" => 5, "scoringMode" => "net"}
          })
        end

        {:ok, get_match_full(updated.id)}

      "bye" ->
        # Add a Bye Match sub-game covering remaining holes inside the current match
        start_hole = normalize_int(attrs["start_hole"]) || 16
        end_hole = normalize_int(attrs["end_hole"]) || parent.holes_count
        stake = parse_float(attrs["stake"], 5.0)

        {:ok, _game, full} =
          add_game(parent, %{
            "game_type" => "match_play",
            "name" => attrs["name"] || "Bye Match (Holes #{start_hole}–#{end_hole})",
            "is_side_bet" => true,
            "parent_game_id" => attrs["parent_game_id"],
            "participant_ids" => attrs["participant_ids"] || Enum.map(parent.players, & &1.id),
            "start_hole" => start_hole,
            "end_hole" => end_hole,
            "config" => %{
              "stake" => stake,
              "scoringMode" => attrs["scoring_mode"] || "net",
              "teamMode" => attrs["team_mode"] || false,
              "doubleOrNothing" => attrs["double_or_nothing"] == true
            }
          })

        {:ok, full}

      _rematch ->
        # Spawn a brand-new linked follow-up match (optionally creating/linking a Series!)
        series_id =
          cond do
            parent.series_id != nil ->
              parent.series_id

            attrs["create_series"] != false ->
              {:ok, series} =
                create_series(user, %{
                  "name" => attrs["series_name"] || "#{parent.name} Series",
                  "stake_unit" => parent.stake_unit,
                  "stake_symbol" => parent.stake_symbol,
                  "carryover_enabled" => attrs["carryover_enabled"] != false
                })

              # Link parent match into the new series too
              parent |> Match.changeset(%{series_id: series.id}) |> Repo.update()
              series.id

            true ->
              nil
          end

        stake_multiplier = parse_float(attrs["stake_multiplier"], 1.0)

        players_payload =
          Enum.map(parent.players, fn p ->
            %{
              "temp_id" => to_string(p.id),
              "user_id" => p.user_id,
              "guest_name" => p.guest_name,
              "display_name" => p.display_name,
              "handicap" => p.handicap,
              "team_id" => p.team_id,
              "seat_order" => p.seat_order
            }
          end)

        games_payload =
          parent.games
          |> Enum.reject(& &1.is_side_bet)
          |> Enum.map(fn g ->
            cfg = decode_json(g.config_json, %{})
            new_cfg =
              if is_number(cfg["stake"]) and stake_multiplier != 1.0 do
                Map.put(cfg, "stake", Float.round(cfg["stake"] * stake_multiplier, 2))
              else
                cfg
              end

            %{
              "game_type" => g.game_type,
              "name" => g.name,
              "is_side_bet" => false,
              "participant_ids" => decode_json(g.participant_ids_json, []),
              "start_hole" => 1,
              "end_hole" => attrs["holes_count"] || parent.holes_count,
              "config" => new_cfg
            }
          end)

        create_match(user, %{
          "name" => attrs["name"] || "#{parent.name} — Rematch",
          "course_id" => attrs["course_id"] || parent.course_id,
          "course_name" => attrs["course_name"] || parent.course_name,
          "holes_count" => attrs["holes_count"] || parent.holes_count,
          "stake_unit" => parent.stake_unit,
          "stake_symbol" => parent.stake_symbol,
          "series_id" => series_id,
          "parent_match_id" => parent.id,
          "extension_type" => "rematch",
          "hole_meta" => decode_json(parent.hole_meta_json, []),
          "settings" => decode_json(parent.settings_json, %{}),
          "players" => players_payload,
          "games" => games_payload
        })
    end
  end

  # ── Series ──────────────────────────────────────────────────────────────────

  def list_series_for_user(%User{id: user_id}) do
    active_matches_query =
      from(m in Match,
        where: is_nil(m.archived_at) and m.status != "voided",
        order_by: [desc: m.inserted_at],
        preload: [
          players: ^from(p in MatchPlayer, order_by: [asc: p.seat_order, asc: p.id], preload: [:user]),
          games: ^from(g in MatchGame, order_by: [asc: g.is_side_bet, asc: g.id]),
          side_bets: ^from(s in SideBet, order_by: [asc: s.inserted_at, asc: s.id]),
          events: ^from(e in MatchEvent, order_by: [asc: e.inserted_at, asc: e.id])
        ]
      )

    Series
    |> join(:left, [s], m in Match, on: m.series_id == s.id)
    |> join(:left, [s, m], p in MatchPlayer, on: p.match_id == m.id)
    |> where([s, m, p], s.created_by_user_id == ^user_id or p.user_id == ^user_id)
    |> distinct(true)
    |> order_by([s], desc: s.inserted_at)
    |> Repo.all()
    |> Repo.preload(matches: active_matches_query)
  end

  def create_series(%User{} = user, attrs) do
    %Series{}
    |> Series.changeset(%{
      name: attrs["name"] || "Golf Series",
      description: attrs["description"],
      status: attrs["status"] || "active",
      carryover_enabled: attrs["carryover_enabled"] != false,
      stake_unit: attrs["stake_unit"] || "dollars",
      stake_symbol: attrs["stake_symbol"] || "$",
      created_by_user_id: user.id
    })
    |> Repo.insert()
  end

  # ── Helpers ─────────────────────────────────────────────────────────────────

  def broadcast_match(nil, _event, _payload), do: :ok
  def broadcast_match("", _event, _payload), do: :ok

  def broadcast_match(join_code, event, payload) do
    GolfStatsServerWeb.Endpoint.broadcast("match:" <> join_code, event, payload)
  end

  def decode_json(nil, default), do: default
  def decode_json("", default), do: default

  def decode_json(str, default) when is_binary(str) do
    case Jason.decode(str) do
      {:ok, val} -> val
      _ -> default
    end
  end

  def decode_json(val, _default), do: val

  def encode_json(val) when is_binary(val), do: val
  def encode_json(val), do: Jason.encode!(val)

  defp normalize_blank(nil), do: nil

  defp normalize_blank(val) when is_binary(val) do
    case String.trim(val) do
      "" -> nil
      trimmed -> trimmed
    end
  end

  defp normalize_blank(val), do: val

  defp normalize_int(nil), do: nil
  defp normalize_int(""), do: nil
  defp normalize_int(val) when is_integer(val), do: val

  defp normalize_int(val) when is_binary(val) do
    case Integer.parse(val) do
      {int, ""} -> int
      _ -> nil
    end
  end

  defp normalize_int(_), do: nil

  defp parse_float(nil, default), do: default
  defp parse_float(val, _default) when is_float(val), do: val
  defp parse_float(val, _default) when is_integer(val), do: val * 1.0

  defp parse_float(val, default) when is_binary(val) do
    case Float.parse(val) do
      {f, _} -> f
      :error -> default
    end
  end

  defp parse_float(_, default), do: default

  defp maybe_put(map, _key, nil), do: map
  defp maybe_put(map, key, val), do: Map.put(map, key, val)
end
