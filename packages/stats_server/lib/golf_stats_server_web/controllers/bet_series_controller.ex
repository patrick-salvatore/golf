defmodule GolfStatsServerWeb.BetSeriesController do
  use GolfStatsServerWeb, :controller

  alias GolfStatsServer.Bets

  action_fallback(GolfStatsServerWeb.FallbackController)

  def index(conn, _params) do
    user = conn.assigns.current_user
    series = Bets.list_series_for_user(user)
    conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:series_list, series: series)
  end

  def create(conn, params) do
    user = conn.assigns.current_user

    case Bets.create_series(user, params) do
      {:ok, series} ->
        conn
        |> put_status(:created)
        |> put_view(GolfStatsServerWeb.BetJSON)
        |> render(:series, series: series)

      {:error, changeset} ->
        conn
        |> put_status(:unprocessable_entity)
        |> put_view(GolfStatsServerWeb.ChangesetJSON)
        |> render("error.json", changeset: changeset)
    end
  end
end
