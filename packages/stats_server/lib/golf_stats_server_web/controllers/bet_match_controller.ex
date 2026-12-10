defmodule GolfStatsServerWeb.BetMatchController do
  use GolfStatsServerWeb, :controller

  alias GolfStatsServer.Bets

  action_fallback(GolfStatsServerWeb.FallbackController)

  def index(conn, params) do
    user = conn.assigns.current_user

    archived_opt =
      case Map.get(params, "archived") do
        "only" -> :only
        "all" -> :all
        _ -> :exclude
      end

    matches = Bets.list_matches_for_user(user, archived: archived_opt)
    conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:matches, matches: matches)
  end

  def show(conn, %{"id" => id}) do
    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:match, match: match)
    end
  end

  def by_code(conn, %{"code" => code}) do
    case Bets.get_match_by_join_code(code) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:match, match: match)
    end
  end

  def create(conn, params) do
    user = conn.assigns.current_user

    case Bets.create_match(user, params) do
      {:ok, match} ->
        conn
        |> put_status(:created)
        |> put_view(GolfStatsServerWeb.BetJSON)
        |> render(:match, match: match)

      {:error, changeset} ->
        conn
        |> put_status(:unprocessable_entity)
        |> put_view(GolfStatsServerWeb.ChangesetJSON)
        |> render("error.json", changeset: changeset)
    end
  end

  def update(conn, %{"id" => id} = params) do
    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.update_match(match, params) do
          {:ok, updated} ->
            conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:match, match: updated)

          {:error, changeset} ->
            conn
            |> put_status(:unprocessable_entity)
            |> put_view(GolfStatsServerWeb.ChangesetJSON)
            |> render("error.json", changeset: changeset)
        end
    end
  end

  def delete(conn, %{"id" => id}) do
    user = conn.assigns.current_user

    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.delete_match(match, user) do
          {:ok, _} ->
            send_resp(conn, :no_content, "")

          {:error, :forbidden} ->
            conn |> put_status(:forbidden) |> json(%{error: "Only the match creator can delete this match"})

          {:error, :match_completed} ->
            conn |> put_status(:unprocessable_entity) |> json(%{error: "Completed matches are permanently locked and cannot be deleted"})
        end
    end
  end

  def void(conn, %{"id" => id} = params) do
    user = conn.assigns.current_user
    reason = Map.get(params, "reason")

    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.void_match(match, user, reason) do
          {:ok, updated} ->
            conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:match, match: updated)

          {:error, :forbidden} ->
            conn |> put_status(:forbidden) |> json(%{error: "Only the match creator (admin) can void this match"})

          {:error, :match_completed} ->
            conn |> put_status(:unprocessable_entity) |> json(%{error: "Completed matches are permanently locked and cannot be voided or archived"})
        end
    end
  end

  def void_game(conn, %{"id" => id, "game_id" => game_id} = params) do
    user = conn.assigns.current_user
    reason = Map.get(params, "reason")

    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.void_game(match, game_id, user, reason) do
          {:ok, updated} ->
            conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:match, match: updated)

          {:error, :not_found} ->
            conn |> put_status(:not_found) |> json(%{error: "Game not found"})

          {:error, :forbidden} ->
            conn |> put_status(:forbidden) |> json(%{error: "Only the match creator (admin) can void a bet"})

          {:error, :match_completed} ->
            conn |> put_status(:unprocessable_entity) |> json(%{error: "Completed matches are permanently locked"})
        end
    end
  end

  def join(conn, %{"join_code" => code} = params) do
    user = conn.assigns.current_user

    case Bets.join_match(user, code, params) do
      {:ok, match} ->
        conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:match, match: match)

      {:error, :not_found} ->
        conn |> put_status(:not_found) |> json(%{error: "No match found for code #{code}"})

      {:error, :seat_unavailable} ->
        conn |> put_status(:conflict) |> json(%{error: "Seat is already claimed"})
    end
  end

  def link_round(conn, %{"id" => id, "round_id" => round_id}) do
    user = conn.assigns.current_user

    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.link_player_round(match, user, round_id) do
          {:ok, updated} ->
            conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:match, match: updated)

          {:error, :not_in_match} ->
            conn |> put_status(:forbidden) |> json(%{error: "You are not a player in this match"})
        end
    end
  end

  def add_game(conn, %{"id" => id} = params) do
    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.add_game(match, params) do
          {:ok, _game, updated} ->
            conn
            |> put_status(:created)
            |> put_view(GolfStatsServerWeb.BetJSON)
            |> render(:match, match: updated)

          {:error, changeset} ->
            conn
            |> put_status(:unprocessable_entity)
            |> put_view(GolfStatsServerWeb.ChangesetJSON)
            |> render("error.json", changeset: changeset)
        end
    end
  end

  def record_events(conn, %{"id" => id, "events" => events}) when is_list(events) do
    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        {:ok, saved} = Bets.record_events(match, events)
        conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:events, events: saved)
    end
  end

  def create_side_bet(conn, %{"id" => id} = params) do
    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.create_side_bet(match, params) do
          {:ok, sb} ->
            conn
            |> put_status(:created)
            |> put_view(GolfStatsServerWeb.BetJSON)
            |> render(:side_bet, side_bet: sb)

          {:error, changeset} ->
            conn
            |> put_status(:unprocessable_entity)
            |> put_view(GolfStatsServerWeb.ChangesetJSON)
            |> render("error.json", changeset: changeset)
        end
    end
  end

  def update_side_bet(conn, %{"id" => id, "side_bet_id" => sb_id} = params) do
    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.update_side_bet(match, sb_id, params) do
          {:ok, sb} ->
            conn |> put_view(GolfStatsServerWeb.BetJSON) |> render(:side_bet, side_bet: sb)

          {:error, :not_found} ->
            conn |> put_status(:not_found) |> json(%{error: "Side bet not found"})

          {:error, changeset} ->
            conn
            |> put_status(:unprocessable_entity)
            |> put_view(GolfStatsServerWeb.ChangesetJSON)
            |> render("error.json", changeset: changeset)
        end
    end
  end

  def extend(conn, %{"id" => id} = params) do
    user = conn.assigns.current_user

    case Bets.get_match_full(id) do
      nil ->
        conn |> put_status(:not_found) |> json(%{error: "Match not found"})

      match ->
        case Bets.extend_match(match, user, params) do
          {:ok, new_or_updated} ->
            conn
            |> put_status(:created)
            |> put_view(GolfStatsServerWeb.BetJSON)
            |> render(:match, match: new_or_updated)

          {:error, changeset} ->
            conn
            |> put_status(:unprocessable_entity)
            |> put_view(GolfStatsServerWeb.ChangesetJSON)
            |> render("error.json", changeset: changeset)
        end
    end
  end
end
