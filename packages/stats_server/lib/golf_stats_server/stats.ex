defmodule GolfStatsServer.Stats do
  @moduledoc """
  Stats context — rounds CRUD + dashboard stats computation.
  """

  import Ecto.Query, warn: false
  alias GolfStatsServer.Repo
  alias GolfStatsServer.Round
  alias GolfStatsServer.Hole

  # ── CRUD ──────────────────────────────────────────────────────────────────

  def list_rounds(user) do
    holes_query = from(h in Hole, order_by: h.hole_number)

    from(r in Round, where: r.user_id == ^user.id, order_by: [desc: r.date])
    |> Repo.all()
    |> Repo.preload(holes: holes_query)
  end

  def get_round!(id) do
    holes_query = from(h in Hole, order_by: h.hole_number)
    Round |> Repo.get!(id) |> Repo.preload(holes: holes_query)
  end

  def create_round(user, attrs \\ %{}) do
    %Round{} |> Round.changeset(Map.put(attrs, "user_id", user.id)) |> Repo.insert()
  end

  # @spec update_round(%GolfStatsServer.Round{optional(any()) => any()}, any()) :: any()
  def update_round(%Round{} = round, attrs) do
    Repo.transaction(fn ->
      # 1. Update scalar round fields only.
      updated =
        round
        |> Round.update_changeset(attrs)
        |> Repo.update!()

      # 2. Upsert holes by hole_number — preserves server-side hole IDs.
      #    Incoming params don't carry server IDs, so we match on
      #    (round_id, hole_number) and update in-place or insert fresh.
      attrs
      |> Map.get("holes", [])
      |> Enum.each(fn hole_attrs ->
        hole_number = hole_attrs["hole_number"]

        case Repo.get_by(Hole, round_id: round.id, hole_number: hole_number) do
          nil ->
            # New hole — insert
            %Hole{}
            |> Hole.changeset(Map.put(hole_attrs, "round_id", round.id))
            |> Repo.insert!()

          existing ->
            # Existing hole — update in place, preserving its id
            existing
            |> Hole.changeset(hole_attrs)
            |> Repo.update!()
        end
      end)

      # 3. Return round with freshly preloaded holes.
      get_round!(updated.id)
    end)
  end

  def delete_round(%Round{} = round) do
    Repo.transaction(fn ->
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

  # ── SG:Putting baseline ───────────────────────────────────────────────────
  #
  # Expected putts to hole-out from a given distance (feet).
  # Derived from PGA Tour / Mark Broadie "Every Shot Counts" research.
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

  defp expected_putts(dist_ft) when dist_ft <= 1, do: 1.003
  defp expected_putts(dist_ft) when dist_ft >= 120, do: 2.20
  defp expected_putts(dist_ft) do
    # Find surrounding entries and linearly interpolate
    {lo, hi} =
      Enum.reduce_while(@sg_putting_table, {List.first(@sg_putting_table), nil}, fn
        {d, _v} = entry, {prev, _} ->
          if d >= dist_ft, do: {:halt, {prev, entry}}, else: {:cont, {entry, nil}}
      end)

    case hi do
      nil ->
        elem(lo, 1)

      _ ->
        {d1, v1} = lo
        {d2, v2} = hi
        t = (dist_ft - d1) / (d2 - d1)
        v1 + t * (v2 - v1)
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
    holes_query = from(h in Hole, order_by: h.hole_number)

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
      |> Repo.preload(holes: holes_query)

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

    holes_query = from(h in Hole, order_by: h.hole_number)

    rounds_query =
      from(r in Round,
        where: r.user_id == ^user.id and not is_nil(r.ended_at),
        order_by: [desc: r.date]
      )

    rounds_query = if limit, do: limit(rounds_query, ^limit), else: rounds_query

    rounds =
      rounds_query
      |> Repo.all()
      |> Repo.preload(holes: holes_query)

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

    # Fairways — par 3s are excluded (no fairway shot required)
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

    # Par averages — nil when no holes of that par were played
    avg_par3 = avg_score_for_par_or_nil(holes, 3)
    avg_par4 = avg_score_for_par_or_nil(holes, 4)
    avg_par5 = avg_score_for_par_or_nil(holes, 5)

    # SG:Putting — only holes with proximity data
    sg_putting = compute_sg_putting(holes)

    # Scrambling: missed GIR but made par or better
    missed_gir = Enum.filter(holes, fn h -> h.gir_status && h.gir_status != "hit" end)
    scrambled = Enum.count(missed_gir, &(&1.score <= &1.par))
    scrambling_pct = pct(scrambled, length(missed_gir))

    # Up & Down: missed GIR, had a chip (chips > 0), made par or better
    up_down_attempts = Enum.filter(missed_gir, fn h -> (h.chips || 0) > 0 end)
    up_down_success = Enum.count(up_down_attempts, &(&1.score <= &1.par))
    up_down_pct = pct(up_down_success, length(up_down_attempts))

    # Sand save: greenside bunker → par or better
    bunker_holes = Enum.filter(holes, & &1.greenside_bunker)
    sand_saves = Enum.count(bunker_holes, &(&1.score <= &1.par))
    sand_save_pct = pct(sand_saves, length(bunker_holes))

    # Penalties
    penalty_drops_total = Enum.sum(Enum.map(holes, fn h -> h.penalty_drops || 0 end))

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
      scrambling_pct: scrambling_pct,
      up_and_down_pct: up_down_pct,
      sand_save_pct: sand_save_pct,
      penalty_drops_total: penalty_drops_total
    }
  end

  defp compute_sg_putting(holes) do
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

  # ── Lifetime summary ──────────────────────────────────────────────────────

  defp compute_summary(rounds, holes) do
    round_count = length(rounds)
    total_holes = length(holes)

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

    # Fairways — par 3s are excluded (no fairway shot required)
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

    # SG:Putting (avg per round, across all rounds with data)
    sg_putting_per_round =
      rounds
      |> Enum.map(fn r -> compute_sg_putting(r.holes) end)
      |> Enum.filter(& &1)

    avg_sg_putting =
      if Enum.empty?(sg_putting_per_round),
        do: nil,
        else: round_float(Enum.sum(sg_putting_per_round) / length(sg_putting_per_round), 2)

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
      sg_putting: %{
        avg_per_round: avg_sg_putting
      },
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

  # ── Club stats ────────────────────────────────────────────────────────────

  defp compute_club_stats(holes, user) do
    all_clubs = GolfStatsServer.Bag.list_clubs(user)
    club_map = Enum.into(all_clubs, %{}, fn c -> {c.id, c} end)

    holes
    |> Enum.flat_map(fn h ->
      ids = h.club_ids || []
      valid = Enum.filter(ids, &Map.has_key?(club_map, &1))

      usage = Enum.map(valid, fn id -> %{club_id: id, type: :usage} end)

      tee_shot =
        if h.par > 3 && length(valid) > 0 do
          %{club_id: List.first(valid), type: :tee, result: h.fairway_status}
        end

      ([tee_shot] ++ usage) |> Enum.reject(&is_nil/1)
    end)
    |> Enum.group_by(& &1.club_id)
    |> Enum.map(fn {club_id, events} ->
      club = Map.get(club_map, club_id)
      total_uses = Enum.count(events, &(&1.type == :usage))
      tee_events = Enum.filter(events, &(&1.type == :tee && &1.result))
      tee_att = length(tee_events)
      tee_hits = Enum.count(tee_events, &(&1.result == "hit"))

      if total_uses > 0 && club do
        %{
          id: club_id,
          name: club.name,
          type: club.type || "unknown",
          usage_count: total_uses,
          fairway_data:
            if(tee_att > 0,
              do: %{attempts: tee_att, hits: tee_hits, pct: pct(tee_hits, tee_att)},
              else: nil
            )
        }
      end
    end)
    |> Enum.reject(&is_nil/1)
    |> Enum.sort_by(& &1.usage_count, :desc)
  end

  # ── Helpers ───────────────────────────────────────────────────────────────

  defp pct(_num, 0), do: 0.0
  defp pct(num, den), do: round_float(num / den * 100, 1)

  defp round_float(val, precision), do: Float.round(val * 1.0, precision)

  defp avg_score_for_par(holes, par) do
    filtered = Enum.filter(holes, &(&1.par == par))
    if Enum.empty?(filtered), do: 0.0,
    else: round_float(Enum.sum(Enum.map(filtered, & &1.score)) / length(filtered), 2)
  end

  # Returns nil when no holes of that par were played (used in per-round stats
  # so the client can skip rendering cards for absent par types).
  defp avg_score_for_par_or_nil(holes, par) do
    filtered = Enum.filter(holes, &(&1.par == par))
    if Enum.empty?(filtered), do: nil,
    else: round_float(Enum.sum(Enum.map(filtered, & &1.score)) / length(filtered), 2)
  end
end
