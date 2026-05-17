defmodule GolfStatsServerWeb.StatsController do
  use GolfStatsServerWeb, :controller

  alias GolfStatsServer.Stats

  action_fallback(GolfStatsServerWeb.FallbackController)

  @doc """
  GET /api/stats

  Query params:
    - rounds=N        — limit to last N completed rounds (e.g. 5, 10, 20)
    - per_round=true  — include per-round breakdown array in response
  """
  # GET /api/stats/compare?ids=1,2,3
  # Returns per-round stats for the requested IDs (max 4, user-owned only).
  def compare(conn, params) do
    user = conn.assigns.current_user

    ids =
      params
      |> Map.get("ids", "")
      |> String.split(",", trim: true)

    results = Stats.compare_rounds(user, ids)
    json(conn, %{data: results})
  end

  def dashboard(conn, params) do
    user = conn.assigns.current_user

    limit =
      case Map.get(params, "rounds") do
        nil ->
          nil

        v ->
          case Integer.parse(v) do
            {n, _} when n > 0 -> n
            _ -> nil
          end
      end

    per_round = Map.get(params, "per_round") in ["true", "1", true]

    opts = [limit_rounds: limit, per_round: per_round]

    stats = Stats.get_dashboard_stats(user, opts)
    json(conn, %{data: stats})
  end
end
