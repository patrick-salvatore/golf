defmodule GolfStatsServerWeb.UserSocket do
  use Phoenix.Socket

  alias GolfStatsServer.Accounts

  channel("match:*", GolfStatsServerWeb.MatchChannel)

  @impl true
  def connect(%{"username" => username}, socket, _connect_info) do
    case Accounts.get_user_by_username(username) do
      nil -> :error
      user -> {:ok, assign(socket, :current_user, user)}
    end
  end

  def connect(_params, _socket, _connect_info), do: :error

  @impl true
  def id(socket), do: "user_socket:#{socket.assigns.current_user.id}"
end
