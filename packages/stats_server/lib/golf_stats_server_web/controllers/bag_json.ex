defmodule GolfStatsServerWeb.BagJSON do
  alias GolfStatsServer.Bag.Club

  def index(%{clubs: clubs}) do
    %{
      data: for(club <- clubs, do: club_json(club))
    }
  end

  def show(%{club: club}) do
    %{data: club_json(club)}
  end

  defp club_json(%Club{} = club) do
    %{
      id: club.id,
      name: club.name,
      type: club.type,
      club_definition_id: club.club_definition_id
    }
  end
end
