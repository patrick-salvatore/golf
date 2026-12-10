defmodule GolfStatsServerWeb.UserJSON do
  alias GolfStatsServer.Accounts.User

  def index(%{users: users}) do
    %{data: Enum.map(users, &data/1)}
  end

  def show(%{user: user}) do
    %{data: data(user)}
  end

  defp data(%User{} = user) do
    %{
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      handicap_index: user.handicap_index
    }
  end
end
