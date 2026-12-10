defmodule GolfStatsServerWeb.MatchChannel do
  use Phoenix.Channel

  alias GolfStatsServer.Bets
  alias GolfStatsServerWeb.BetJSON

  @impl true
  def join("match:" <> join_code, _payload, socket) do
    case Bets.get_match_by_join_code(join_code) do
      nil ->
        {:error, %{reason: "match_not_found"}}

      match ->
        socket =
          socket
          |> assign(:match_id, match.id)
          |> assign(:join_code, match.join_code)

        {:ok, BetJSON.match_data(match), socket}
    end
  end

  @impl true
  def handle_in("record_events", %{"events" => events}, socket) do
    case Bets.get_match_full(socket.assigns.match_id) do
      nil ->
        {:reply, {:error, %{reason: "not_found"}}, socket}

      match ->
        {:ok, saved} = Bets.record_events(match, events)
        {:reply, {:ok, %{events: Enum.map(saved, &BetJSON.event_data/1)}}, socket}
    end
  end

  @impl true
  def handle_in("create_side_bet", params, socket) do
    case Bets.get_match_full(socket.assigns.match_id) do
      nil ->
        {:reply, {:error, %{reason: "not_found"}}, socket}

      match ->
        case Bets.create_side_bet(match, params) do
          {:ok, sb} -> {:reply, {:ok, BetJSON.side_bet_data(sb)}, socket}
          {:error, _} -> {:reply, {:error, %{reason: "invalid"}}, socket}
        end
    end
  end

  @impl true
  def handle_in("update_side_bet", %{"id" => sb_id} = params, socket) do
    case Bets.get_match_full(socket.assigns.match_id) do
      nil ->
        {:reply, {:error, %{reason: "not_found"}}, socket}

      match ->
        case Bets.update_side_bet(match, sb_id, params) do
          {:ok, sb} -> {:reply, {:ok, BetJSON.side_bet_data(sb)}, socket}
          {:error, _} -> {:reply, {:error, %{reason: "invalid"}}, socket}
        end
    end
  end
end
