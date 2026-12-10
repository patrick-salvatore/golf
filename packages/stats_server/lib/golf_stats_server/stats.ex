defmodule GolfStatsServer.Stats do
  @moduledoc """
  Stats context — rounds CRUD + dashboard stats computation.
  """

  import Ecto.Query, warn: false
  alias GolfStatsServer.Repo
  alias GolfStatsServer.Round
  alias GolfStatsServer.Hole
  alias GolfStatsServer.Shot

  # ── CRUD ──────────────────────────────────────────────────────────────────

  defp shots_query, do: from(s in Shot, order_by: s.shot_number)
  defp holes_query, do: from(h in Hole, order_by: h.hole_number, preload: [shots: ^shots_query()])

  def list_rounds(user) do
    from(r in Round, where: r.user_id == ^user.id, order_by: [desc: r.date])
    |> Repo.all()
    |> Repo.preload(holes: holes_query())
  end

  def get_round!(id) do
    Round |> Repo.get!(id) |> Repo.preload(holes: holes_query())
  end

  def create_round(user, attrs \\ %{}) do
    %Round{} |> Round.changeset(Map.put(attrs, "user_id", user.id)) |> Repo.insert()
  end

  def update_round(%Round{} = round, attrs) do
    Repo.transaction(fn ->
      # 1. Update scalar round fields only.
      updated =
        round
        |> Round.update_changeset(attrs)
        |> Repo.update!()

      # 2. Upsert holes by hole_number; also upsert shots for each hole.
      attrs
      |> Map.get("holes", [])
      |> Enum.each(fn hole_attrs ->
        hole_number = hole_attrs["hole_number"]
        shots_attrs = Map.get(hole_attrs, "shots")

        # If shots are provided, compute derived aggregate fields from them
        hole_attrs_merged =
          if shots_attrs && shots_attrs != [] do
            par = hole_attrs["par"] || 4
            derived = derive_hole_fields_from_shots(shots_attrs, par)
            Map.merge(hole_attrs, derived)
          else
            hole_attrs
          end

        hole =
          case Repo.get_by(Hole, round_id: round.id, hole_number: hole_number) do
            nil ->
              %Hole{}
              |> Hole.changeset(Map.put(hole_attrs_merged, "round_id", round.id))
              |> Repo.insert!()

            existing ->
              existing
              |> Hole.changeset(hole_attrs_merged)
              |> Repo.update!()
          end

        # Upsert shots if provided (nil means no shot data sent = leave existing shots)
        if shots_attrs != nil do
          from(s in Shot, where: s.hole_id == ^hole.id) |> Repo.delete_all()

          Enum.each(shots_attrs, fn shot_attrs ->
            %Shot{}
            |> Shot.changeset(
              Map.merge(shot_attrs, %{
                "hole_id" => hole.id,
                "round_id" => round.id,
                "user_id" => round.user_id
              })
            )
            |> Repo.insert!()
          end)
        end
      end)

      # 3. Return round with freshly preloaded holes + shots.
      get_round!(updated.id)
    end)
  end

  def delete_round(%Round{} = round) do
    Repo.transaction(fn ->
      from(s in Shot, where: s.round_id == ^round.id) |> Repo.delete_all()
      from(h in Hole, where: h.round_id == ^round.id) |> Repo.delete_all()
      Repo.delete!(round)
    end)
  end

  def change_round(%Round{} = round, attrs \\ %{}), do: Round.changeset(round, attrs)

  def list_holes, do: Repo.all(Hole)
  def get_hole!(id), do: Repo.get!(Hole, id)

  def create_hole(attrs \\ %{}) do
    %Hole{} |> Hole.changeset(attrs) |> Repo.insert()
  end

  def update_hole(%Hole{} = hole, attrs) do
    hole |> Hole.changeset(attrs) |> Repo.update()
  end

  def delete_hole(%Hole{} = hole), do: Repo.delete(hole)
  def change_hole(%Hole{} = hole, attrs \\ %{}), do: Hole.changeset(hole, attrs)

  # ── Derive aggregate hole fields from shots ───────────────────────────────

  defp get_field(map, key) when is_map(map) do
    Map.get(map, key) || Map.get(map, String.to_atom(to_string(key)))
  end

  defp derive_hole_fields_from_shots(shots_attrs, par) do
    shots = Enum.sort_by(shots_attrs, fn s -> get_field(s, "shot_number") || 0 end)

    putts = Enum.count(shots, fn s -> get_field(s, "start_lie") == "green" end)

    chips =
      Enum.count(shots, fn s ->
        lie = get_field(s, "start_lie")
        dist = get_field(s, "start_distance_yards") || 0
        lie in ["fairway", "rough", "bunker", "recovery"] && dist <= 50
      end)

    fairway_status =
      if par > 3 do
        shot1 = Enum.find(shots, fn s -> get_field(s, "shot_number") == 1 end)

        case shot1 do
          nil ->
            nil

          s ->
            case get_field(s, "end_lie") do
              "fairway" ->
                "hit"

              _ ->
                case get_field(s, "miss_direction") do
                  "left" -> "left"
                  "right" -> "right"
                  _ -> nil
                end
            end
        end
      end

    green_shots = Enum.filter(shots, fn s -> get_field(s, "end_lie") == "green" end)

    first_green =
      Enum.min_by(green_shots, fn s -> get_field(s, "shot_number") || 999 end, fn -> nil end)

    {gir_status, proximity_to_hole} =
      case first_green do
        nil ->
          {nil, nil}

        s ->
          shot_num = get_field(s, "shot_number") || 1
          regulation = par - 2
          gir = if shot_num <= regulation, do: "hit", else: nil
          proximity = get_field(s, "end_distance_feet")
          {gir, proximity}
      end

    fairway_bunker =
      Enum.any?(shots, fn s ->
        get_field(s, "start_lie") == "bunker" &&
          (get_field(s, "start_distance_yards") || 0) > 50
      end)

    greenside_bunker =
      Enum.any?(shots, fn s ->
        get_field(s, "start_lie") == "bunker" &&
          (get_field(s, "start_distance_yards") || 0) <= 50
      end)

    %{
      "putts" => putts,
      "chips" => chips,
      "fairway_status" => fairway_status,
      "gir_status" => gir_status,
      "proximity_to_hole" => proximity_to_hole,
      "fairway_bunker" => fairway_bunker,
      "greenside_bunker" => greenside_bunker
    }
  end

  # ── SG: Putting baseline (distance in feet → expected putts) ─────────────
  #
  # Source: Mark Broadie, "Every Shot Counts" (2014), PGA Tour ShotLink data.
  # Negative SG:Putting = worse than tour average (expected for amateurs).
  @sg_putting_table [
    {1, 1.003},
    {2, 1.010},
    {3, 1.027},
    {4, 1.068},
    {5, 1.118},
    {6, 1.178},
    {7, 1.232},
    {8, 1.284},
    {9, 1.330},
    {10, 1.373},
    {11, 1.411},
    {12, 1.447},
    {13, 1.479},
    {14, 1.509},
    {15, 1.537},
    {17, 1.572},
    {20, 1.644},
    {25, 1.727},
    {30, 1.793},
    {35, 1.846},
    {40, 1.891},
    {45, 1.929},
    {50, 1.961},
    {60, 2.014},
    {70, 2.058},
    {80, 2.095},
    {100, 2.152},
    {120, 2.185}
  ]

  # ── SG approach: fairway (distance in yards → expected strokes) ───────────
  #
  # Source: Broadie (2012) "Assessing Golfer Performance Using Golfmetrics",
  # Journal of the Royal Statistical Society.
  @sg_fairway_table [
    {10, 2.15},
    {20, 2.25},
    {30, 2.30},
    {50, 2.40},
    {75, 2.54},
    {100, 2.60},
    {125, 2.70},
    {150, 2.79},
    {175, 2.88},
    {200, 2.97},
    {225, 3.07},
    {250, 3.17},
    {275, 3.23},
    {300, 3.30},
    {350, 3.42},
    {400, 3.55},
    {450, 3.67},
    {500, 3.80},
    {550, 3.92},
    {600, 4.05}
  ]

  # ── SG approach: rough (distance in yards → expected strokes) ────────────
  @sg_rough_table [
    {10, 2.25},
    {20, 2.36},
    {30, 2.43},
    {50, 2.54},
    {75, 2.67},
    {100, 2.75},
    {125, 2.85},
    {150, 2.94},
    {175, 3.03},
    {200, 3.12},
    {225, 3.22},
    {250, 3.32},
    {275, 3.38},
    {300, 3.46},
    {350, 3.58},
    {400, 3.71},
    {450, 3.83},
    {500, 3.96},
    {550, 4.08},
    {600, 4.21}
  ]

  # ── SG around-the-green (distance in yards → expected strokes) ───────────
  @sg_arg_table [
    {1, 2.03},
    {3, 2.04},
    {5, 2.05},
    {10, 2.12},
    {15, 2.19},
    {20, 2.25},
    {25, 2.31},
    {30, 2.36},
    {40, 2.45},
    {50, 2.50}
  ]

  # ── SG greenside bunker (distance in yards → expected strokes) ───────────
  @sg_bunker_table [
    {3, 2.35},
    {5, 2.35},
    {10, 2.42},
    {15, 2.50},
    {20, 2.57},
    {25, 2.63},
    {30, 2.65},
    {40, 2.73},
    {50, 2.80}
  ]

  # ── SG fairway bunker (distance in yards → expected strokes) ─────────────
  @sg_fairway_bunker_table [
    {50, 2.80},
    {75, 2.90},
    {100, 2.98},
    {125, 3.08},
    {150, 3.17},
    {175, 3.26},
    {200, 3.34},
    {250, 3.50},
    {300, 3.63},
    {350, 3.75},
    {400, 3.87},
    {450, 3.99},
    {500, 4.10}
  ]

  # ── Interpolation helpers ─────────────────────────────────────────────────

  defp interpolate(table, dist) when dist <= 0 do
    elem(List.first(table), 1)
  end

  defp interpolate(table, dist) do
    entries_before = Enum.filter(table, fn {d, _} -> d <= dist end)
    entries_after = Enum.filter(table, fn {d, _} -> d >= dist end)

    case {List.last(entries_before), List.first(entries_after)} do
      {nil, nil} ->
        elem(List.last(table), 1)

      {nil, {_, v}} ->
        v

      {{_, v}, nil} ->
        v

      {{d1, v1}, {d2, _v2}} when d1 == d2 ->
        v1

      {{d1, v1}, {d2, v2}} ->
        t = (dist - d1) / (d2 - d1)
        v1 + t * (v2 - v1)
    end
  end

  defp expected_putts(dist_ft) when dist_ft <= 1, do: 1.003
  defp expected_putts(dist_ft) when dist_ft >= 120, do: 2.20

  defp expected_putts(dist_ft) do
    entries_before = Enum.filter(@sg_putting_table, fn {d, _} -> d <= dist_ft end)
    entries_after = Enum.filter(@sg_putting_table, fn {d, _} -> d >= dist_ft end)

    case {List.last(entries_before), List.first(entries_after)} do
      {nil, {_, v}} -> v
      {{_, v}, nil} -> v
      {{d1, v1}, {d2, _v2}} when d1 == d2 -> v1
      {{d1, v1}, {d2, v2}} ->
        t = (dist_ft - d1) / (d2 - d1)
        v1 + t * (v2 - v1)
    end
  end

  # Expected strokes to hole from a given position/lie.
  # Distances <= 50 yards from fairway/rough use the around-green table
  # (Broadie's ARG baseline) for more accurate SG computation.
  defp strokes_remaining(_dist, "holed"), do: 0.0

  defp strokes_remaining(dist_feet, "green") do
    expected_putts(dist_feet || 20)
  end

  defp strokes_remaining(dist_yards, lie) do
    d = dist_yards || 50

    cond do
      lie in ["tee", "fairway"] && d <= 50 ->
        interpolate(@sg_arg_table, d)

      lie in ["tee", "fairway"] ->
        interpolate(@sg_fairway_table, d)

      lie == "rough" && d <= 50 ->
        # Rough around green: slightly harder than ARG baseline
        interpolate(@sg_arg_table, d) + 0.08

      lie == "rough" ->
        interpolate(@sg_rough_table, d)

      lie == "bunker" && d <= 55 ->
        interpolate(@sg_bunker_table, d)

      lie == "bunker" ->
        interpolate(@sg_fairway_bunker_table, d)

      lie in ["recovery", "penalty"] ->
        # Recovery/penalty: use rough + 0.5 strokes
        interpolate(@sg_rough_table, d) + 0.5

      true ->
        interpolate(@sg_fairway_table, d)
    end
  end

  # SG for a single shot
  defp sg_for_shot(shot) do
    start_sr = strokes_remaining(shot.start_distance_yards, shot.start_lie)

    end_sr =
      case shot.end_lie do
        "holed" -> 0.0
        "green" -> strokes_remaining(shot.end_distance_feet || 20, "green")
        lie -> strokes_remaining(shot.end_distance_yards || 50, lie)
      end

    start_sr - 1 - end_sr
  end

  # Categorize shot for SG bucketing
  defp shot_sg_category(shot, par) do
    cond do
      shot.start_lie == "penalty" -> :penalty
      shot.start_lie == "green" -> :putting
      shot.start_lie == "tee" && par > 3 -> :ott
      shot.start_lie == "tee" && par <= 3 -> :approach
      shot.start_distance_yards > 50 -> :approach
      true -> :around_green
    end
  end

  # ── Compare rounds ────────────────────────────────────────────────────────

  @doc """
  Fetch and compute stats for a specific set of round IDs.
  Only returns rounds owned by the requesting user with ended_at set.
  Silently omits IDs not found or not owned. Caps at 4 rounds.
  Preserves the requested order.
  """
  def compare_rounds(user, ids) when is_list(ids) do
    parsed_ids =
      ids
      |> Enum.map(fn id ->
        case Integer.parse(to_string(id)) do
          {n, _} when n > 0 -> n
          _ -> nil
        end
      end)
      |> Enum.reject(&is_nil/1)
      |> Enum.take(4)

    rounds =
      from(r in Round,
        where: r.id in ^parsed_ids and r.user_id == ^user.id and not is_nil(r.ended_at)
      )
      |> Repo.all()
      |> Repo.preload(holes: holes_query())

    round_map = Map.new(rounds, &{&1.id, &1})

    parsed_ids
    |> Enum.map(&Map.get(round_map, &1))
    |> Enum.reject(&is_nil/1)
    |> Enum.map(&compute_round_stats/1)
  end

  # ── Dashboard stats ───────────────────────────────────────────────────────

  @doc """
  Compute dashboard stats for a user.

  Options:
    - `:limit_rounds` — integer, only use the N most recent rounds (nil = all)
    - `:per_round`    — boolean, include per-round breakdown in result
  """
  def get_dashboard_stats(user, opts \\ []) do
    limit = Keyword.get(opts, :limit_rounds, nil)
    per_round_flag = Keyword.get(opts, :per_round, false)

    rounds_query =
      from(r in Round,
        where: r.user_id == ^user.id and not is_nil(r.ended_at),
        order_by: [desc: r.date]
      )

    rounds_query = if limit, do: limit(rounds_query, ^limit), else: rounds_query

    rounds =
      rounds_query
      |> Repo.all()
      |> Repo.preload(holes: holes_query())

    holes = Enum.flat_map(rounds, & &1.holes)

    summary = compute_summary(rounds, holes)

    result =
      if per_round_flag do
        per_round = Enum.map(rounds, &compute_round_stats/1)
        Map.put(summary, :rounds, per_round)
      else
        Map.put(summary, :rounds, [])
      end

    result
  end

  # ── Per-round stats ───────────────────────────────────────────────────────

  def compute_round_stats(round) do
    holes = round.holes
    total_holes = length(holes)
    all_shots = Enum.flat_map(holes, fn h -> h.shots || [] end)

    # Score to par
    total_par = Enum.sum(Enum.map(holes, & &1.par))
    score_to_par = round.total_score - total_par

    # GIR
    gir_holes = Enum.filter(holes, & &1.gir_status)
    gir_hit = Enum.count(gir_holes, &(&1.gir_status == "hit"))
    gir_pct = pct(gir_hit, length(gir_holes))

    # Proximity buckets (GIR hits with proximity data)
    gir_with_prox = Enum.filter(gir_holes, &(&1.gir_status == "hit" && &1.proximity_to_hole))

    proximity_buckets =
      Enum.reduce(
        gir_with_prox,
        %{"0-10" => 0, "10-15" => 0, "15-30" => 0, "30-45" => 0, "45+" => 0},
        fn h, acc ->
          bucket =
            cond do
              h.proximity_to_hole <= 10 -> "0-10"
              h.proximity_to_hole <= 15 -> "10-15"
              h.proximity_to_hole <= 30 -> "15-30"
              h.proximity_to_hole <= 45 -> "30-45"
              true -> "45+"
            end

          Map.update!(acc, bucket, &(&1 + 1))
        end
      )

    # Fairways — par 3s excluded
    fw_holes = Enum.filter(holes, &(&1.fairway_status && &1.par > 3))
    fw_hit = Enum.count(fw_holes, &(&1.fairway_status == "hit"))
    fw_left = Enum.count(fw_holes, &(&1.fairway_status == "left"))
    fw_right = Enum.count(fw_holes, &(&1.fairway_status == "right"))
    fw_pct = pct(fw_hit, length(fw_holes))

    # Putts
    total_putts = Enum.sum(Enum.map(holes, fn h -> h.putts || 0 end))
    avg_putts = if total_holes > 0, do: round_float(total_putts / total_holes, 2), else: 0.0
    three_putts = Enum.count(holes, &((h = &1) && h.putts >= 3))
    one_putts = Enum.count(holes, &((h = &1) && h.putts == 1))
    three_putt_pct = pct(three_putts, total_holes)
    one_putt_pct = pct(one_putts, total_holes)

    putts_by_prox =
      Enum.reduce(
        gir_with_prox,
        %{"0-15" => {0, 0}, "15-30" => {0, 0}, "30-45" => {0, 0}, "45+" => {0, 0}},
        fn h, acc ->
          bucket =
            cond do
              h.proximity_to_hole < 15 -> "0-15"
              h.proximity_to_hole < 30 -> "15-30"
              h.proximity_to_hole < 45 -> "30-45"
              true -> "45+"
            end

          {p, c} = Map.get(acc, bucket)
          Map.put(acc, bucket, {p + (h.putts || 0), c + 1})
        end
      )

    formatted_putts_by_prox =
      Enum.into(putts_by_prox, %{}, fn {k, {p, c}} -> {k, %{putts: p, count: c}} end)

    # Par averages
    avg_par3 = avg_score_for_par_or_nil(holes, 3)
    avg_par4 = avg_score_for_par_or_nil(holes, 4)
    avg_par5 = avg_score_for_par_or_nil(holes, 5)

    # Scrambling: missed GIR but made par or better
    missed_gir = Enum.filter(holes, fn h -> h.gir_status && h.gir_status != "hit" end)
    scrambled = Enum.count(missed_gir, &(&1.score <= &1.par))
    scrambling_pct = pct(scrambled, length(missed_gir))

    # Up & Down: missed GIR, had a chip, made par or better
    up_down_attempts = Enum.filter(missed_gir, fn h -> (h.chips || 0) > 0 end)
    up_down_success = Enum.count(up_down_attempts, &(&1.score <= &1.par))
    up_down_pct = pct(up_down_success, length(up_down_attempts))

    # Sand save: greenside bunker → par or better
    bunker_holes = Enum.filter(holes, & &1.greenside_bunker)
    sand_saves = Enum.count(bunker_holes, &(&1.score <= &1.par))
    sand_save_pct = pct(sand_saves, length(bunker_holes))

    # Penalties
    penalty_drops_total = Enum.sum(Enum.map(holes, fn h -> h.penalty_drops || 0 end))

    # ── Strokes Gained ──────────────────────────────────────────────────────
    {sg_ott, sg_app, sg_arg, sg_putting} = compute_sg_all(holes, all_shots)

    # ── Club Stats (from shots) ─────────────────────────────────────────────
    club_stats = compute_club_stats_from_shots(all_shots)

    %{
      id: round.id,
      date: Date.to_string(round.date),
      course_name: round.course_name,
      score: round.total_score,
      score_to_par: score_to_par,
      total_par: total_par,
      total_holes: total_holes,
      gir_pct: gir_pct,
      gir_hit: gir_hit,
      gir_total: length(gir_holes),
      fairway_pct: fw_pct,
      fairway_hit: fw_hit,
      fairway_total: length(fw_holes),
      fairway_miss_left: fw_left,
      fairway_miss_right: fw_right,
      total_putts: total_putts,
      avg_putts: avg_putts,
      three_putts: three_putts,
      three_putt_pct: three_putt_pct,
      one_putts: one_putts,
      one_putt_pct: one_putt_pct,
      putts_by_prox: formatted_putts_by_prox,
      proximity_buckets: proximity_buckets,
      avg_par3: avg_par3,
      avg_par4: avg_par4,
      avg_par5: avg_par5,
      sg_putting: sg_putting,
      sg_ott: sg_ott,
      sg_app: sg_app,
      sg_arg: sg_arg,
      scrambling_pct: scrambling_pct,
      up_and_down_pct: up_down_pct,
      sand_save_pct: sand_save_pct,
      penalty_drops_total: penalty_drops_total,
      club_stats: club_stats
    }
  end

  # ── Strokes Gained computation ────────────────────────────────────────────

  # Compute all 4 SG categories. Returns {sg_ott, sg_app, sg_arg, sg_putting}.
  # Uses shot-level data when available; falls back to hole-level proximity for SG:Putting.
  defp compute_sg_all(holes, all_shots) do
    has_shots = all_shots != []

    if has_shots do
      # Build a map of hole_id → par for category assignment
      par_map = Map.new(holes, &{&1.id, &1.par})

      shots_with_par =
        Enum.map(all_shots, fn s -> {s, Map.get(par_map, s.hole_id, 4)} end)

      categorized =
        Enum.group_by(shots_with_par, fn {shot, par} ->
          shot_sg_category(shot, par)
        end)

      sg_ott = sum_sg_category(Map.get(categorized, :ott, []))
      sg_app = sum_sg_category(Map.get(categorized, :approach, []))
      sg_arg = sum_sg_category(Map.get(categorized, :around_green, []))
      sg_putting = sum_sg_category(Map.get(categorized, :putting, []))

      {
        if(sg_ott != 0.0 || Map.has_key?(categorized, :ott), do: round_float(sg_ott, 2), else: nil),
        if(sg_app != 0.0 || Map.has_key?(categorized, :approach), do: round_float(sg_app, 2), else: nil),
        if(sg_arg != 0.0 || Map.has_key?(categorized, :around_green), do: round_float(sg_arg, 2), else: nil),
        if(sg_putting != 0.0 || Map.has_key?(categorized, :putting), do: round_float(sg_putting, 2), else: nil)
      }
    else
      # No shots — fall back to hole-level SG:Putting only
      {nil, nil, nil, compute_sg_putting_from_holes(holes)}
    end
  end

  defp sum_sg_category(shot_par_pairs) do
    Enum.reduce(shot_par_pairs, 0.0, fn {shot, _par}, acc ->
      acc + sg_for_shot(shot)
    end)
  end

  # Fallback SG:Putting from hole-level proximity data (legacy)
  defp compute_sg_putting_from_holes(holes) do
    holes_with_prox =
      Enum.filter(holes, fn h ->
        h.gir_status == "hit" && h.proximity_to_hole && h.proximity_to_hole > 0
      end)

    if Enum.empty?(holes_with_prox) do
      nil
    else
      sg_total =
        Enum.sum(
          Enum.map(holes_with_prox, fn h ->
            expected = expected_putts(h.proximity_to_hole)
            expected - (h.putts || 2)
          end)
        )

      round_float(sg_total, 2)
    end
  end

  # ── Club stats from shots ─────────────────────────────────────────────────

  defp compute_club_stats_from_shots([]), do: []

  defp compute_club_stats_from_shots(shots) do
    shots
    |> Enum.filter(& &1.club_definition_id)
    |> Enum.group_by(& &1.club_definition_id)
    |> Enum.map(fn {def_id, club_shots} ->
      %{
        club_definition_id: def_id,
        usage_count: length(club_shots)
      }
    end)
    |> Enum.sort_by(& &1.usage_count, :desc)
  end

  # ── Lifetime summary ──────────────────────────────────────────────────────

  defp compute_summary(rounds, holes) do
    round_count = length(rounds)
    total_holes = length(holes)
    all_shots = Enum.flat_map(holes, fn h -> h.shots || [] end)

    # Scoring
    avg_score =
      if round_count == 0,
        do: 0.0,
        else: round_float(Enum.sum(Enum.map(rounds, & &1.total_score)) / round_count, 1)

    total_par_all = Enum.sum(Enum.map(holes, & &1.par))
    total_score_all = Enum.sum(Enum.map(rounds, & &1.total_score))

    avg_score_to_par =
      if round_count == 0,
        do: 0.0,
        else: round_float((total_score_all - total_par_all) / round_count, 1)

    avg_par3 = avg_score_for_par(holes, 3)
    avg_par4 = avg_score_for_par(holes, 4)
    avg_par5 = avg_score_for_par(holes, 5)

    # Fairways — par 3s excluded
    fw_holes = Enum.filter(holes, &(&1.fairway_status && &1.par > 3))
    fw_total = length(fw_holes)
    fw_hit = Enum.count(fw_holes, &(&1.fairway_status == "hit"))
    fw_left = Enum.count(fw_holes, &(&1.fairway_status == "left"))
    fw_right = Enum.count(fw_holes, &(&1.fairway_status == "right"))

    # GIR
    gir_holes = Enum.filter(holes, & &1.gir_status)
    gir_total = length(gir_holes)
    gir_hit = Enum.count(gir_holes, &(&1.gir_status == "hit"))

    # Proximity buckets (only GIR hits with proximity data)
    gir_with_prox = Enum.filter(gir_holes, &(&1.gir_status == "hit" && &1.proximity_to_hole))

    prox_buckets =
      Enum.reduce(
        gir_with_prox,
        %{"0-10" => 0, "10-15" => 0, "15-30" => 0, "30-45" => 0, "45+" => 0},
        fn h, acc ->
          bucket =
            cond do
              h.proximity_to_hole <= 10 -> "0-10"
              h.proximity_to_hole <= 15 -> "10-15"
              h.proximity_to_hole <= 30 -> "15-30"
              h.proximity_to_hole <= 45 -> "30-45"
              true -> "45+"
            end

          Map.update!(acc, bucket, &(&1 + 1))
        end
      )

    # Putting
    total_putts = Enum.sum(Enum.map(holes, fn h -> h.putts || 0 end))

    avg_putts_per_round =
      if round_count == 0,
        do: 0.0,
        else: round_float(total_putts / round_count, 1)

    avg_putts_per_hole =
      if total_holes == 0,
        do: 0.0,
        else: round_float(total_putts / total_holes, 2)

    three_putts = Enum.count(holes, &((h = &1) && h.putts >= 3))
    one_putts = Enum.count(holes, &((h = &1) && h.putts == 1))
    three_putt_pct = pct(three_putts, total_holes)
    one_putt_pct = pct(one_putts, total_holes)

    putts_by_prox =
      Enum.reduce(
        gir_with_prox,
        %{"0-15" => {0, 0}, "15-30" => {0, 0}, "30-45" => {0, 0}, "45+" => {0, 0}},
        fn h, acc ->
          bucket =
            cond do
              h.proximity_to_hole < 15 -> "0-15"
              h.proximity_to_hole < 30 -> "15-30"
              h.proximity_to_hole < 45 -> "30-45"
              true -> "45+"
            end

          {p, c} = Map.get(acc, bucket)
          Map.put(acc, bucket, {p + (h.putts || 0), c + 1})
        end
      )

    formatted_putts_by_prox =
      Enum.into(putts_by_prox, %{}, fn {k, {p, c}} -> {k, %{putts: p, count: c}} end)

    # ── Strokes Gained (averaged per round) ──────────────────────────────
    sg_per_round = Enum.map(rounds, fn r ->
      shots = Enum.flat_map(r.holes, fn h -> h.shots || [] end)
      {ott, app, arg, putting} = compute_sg_all(r.holes, shots)
      %{ott: ott, app: app, arg: arg, putting: putting}
    end)

    avg_sg = fn key ->
      values = sg_per_round |> Enum.map(&Map.get(&1, key)) |> Enum.filter(& &1)
      if Enum.empty?(values), do: nil,
      else: round_float(Enum.sum(values) / length(values), 2)
    end

    avg_sg_ott = avg_sg.(:ott)
    avg_sg_app = avg_sg.(:app)
    avg_sg_arg = avg_sg.(:arg)
    avg_sg_putting = avg_sg.(:putting)

    # ── Club Stats (from all shots) ──────────────────────────────────────
    club_stats = compute_club_stats_from_shots(all_shots)

    # Scrambling (lifetime)
    missed_gir = Enum.filter(holes, fn h -> h.gir_status && h.gir_status != "hit" end)
    scrambled = Enum.count(missed_gir, &(&1.score <= &1.par))
    scrambling_pct = pct(scrambled, length(missed_gir))

    # Up & Down
    up_down_att = Enum.filter(missed_gir, fn h -> (h.chips || 0) > 0 end)
    up_down_suc = Enum.count(up_down_att, &(&1.score <= &1.par))
    up_down_pct = pct(up_down_suc, length(up_down_att))

    # Sand save
    bunker_holes = Enum.filter(holes, & &1.greenside_bunker)
    sand_saves = Enum.count(bunker_holes, &(&1.score <= &1.par))
    sand_save_pct = pct(sand_saves, length(bunker_holes))

    %{
      round_count: round_count,
      total_holes: total_holes,
      avg_score: avg_score,
      avg_score_to_par: avg_score_to_par,
      avg_par3: avg_par3,
      avg_par4: avg_par4,
      avg_par5: avg_par5,
      fairways: %{
        total: fw_total,
        hit: fw_hit,
        pct: pct(fw_hit, fw_total),
        miss_left: fw_left,
        miss_right: fw_right
      },
      gir: %{
        total: gir_total,
        hit: gir_hit,
        pct: pct(gir_hit, gir_total)
      },
      approach: %{
        proximity: prox_buckets
      },
      putting: %{
        total_holes: total_holes,
        total_putts: total_putts,
        avg_putts_per_round: avg_putts_per_round,
        avg_putts_per_hole: avg_putts_per_hole,
        three_putts: three_putts,
        three_putt_pct: three_putt_pct,
        one_putts: one_putts,
        one_putt_pct: one_putt_pct,
        putts_by_prox: formatted_putts_by_prox
      },
      sg_putting: %{avg_per_round: avg_sg_putting},
      sg_ott: %{avg_per_round: avg_sg_ott},
      sg_app: %{avg_per_round: avg_sg_app},
      sg_arg: %{avg_per_round: avg_sg_arg},
      club_stats: club_stats,
      scrambling: %{
        pct: scrambling_pct,
        attempts: length(missed_gir),
        successes: scrambled
      },
      up_and_down: %{
        pct: up_down_pct,
        attempts: length(up_down_att),
        successes: up_down_suc
      },
      sand_save: %{
        pct: sand_save_pct,
        attempts: length(bunker_holes),
        successes: sand_saves
      }
    }
  end

  # ── Helpers ───────────────────────────────────────────────────────────────

  defp pct(_num, 0), do: 0.0
  defp pct(num, den), do: round_float(num / den * 100, 1)

  defp round_float(val, precision), do: Float.round(val * 1.0, precision)

  defp avg_score_for_par(holes, par) do
    filtered = Enum.filter(holes, &(&1.par == par))

    if Enum.empty?(filtered),
      do: 0.0,
      else: round_float(Enum.sum(Enum.map(filtered, & &1.score)) / length(filtered), 2)
  end

  defp avg_score_for_par_or_nil(holes, par) do
    filtered = Enum.filter(holes, &(&1.par == par))

    if Enum.empty?(filtered),
      do: nil,
      else: round_float(Enum.sum(Enum.map(filtered, & &1.score)) / length(filtered), 2)
  end
end
