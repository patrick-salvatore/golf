defmodule GolfStatsServerWeb.RoundJSON do
  alias GolfStatsServer.Round

  @doc """
  Renders a list of rounds.
  """
  def index(%{rounds: rounds}) do
    %{data: for(round <- rounds, do: data(round))}
  end

  @doc """
  Renders a single round.
  """
  def show(%{round: round}) do
    %{data: data(round)}
  end

  defp data(%Round{} = round) do
    data = %{
      id: round.id,
      course_id: round.course_id,
      course_name: round.course_name,
      date: round.date,
      total_score: round.total_score,
      created_at: round.created_at,
      ended_at: round.ended_at
    }

    if Ecto.assoc_loaded?(round.holes) do
      Map.put(data, :holes, Enum.map(round.holes, &data_hole/1))
    else
      data
    end
  end

  defp data_hole(hole) do
    base = %{
      id: hole.id,
      hole_number: hole.hole_number,
      par: hole.par,
      score: hole.score,
      putts: hole.putts,
      chips: hole.chips,
      penalty_drops: hole.penalty_drops,
      fairway_status: hole.fairway_status,
      gir_status: hole.gir_status,
      fairway_bunker: hole.fairway_bunker,
      greenside_bunker: hole.greenside_bunker,
      proximity_to_hole: hole.proximity_to_hole
    }

    if Ecto.assoc_loaded?(hole.shots) do
      Map.put(base, :shots, Enum.map(hole.shots, &data_shot/1))
    else
      base
    end
  end

  defp data_shot(shot) do
    %{
      id: shot.id,
      shot_number: shot.shot_number,
      club_definition_id: shot.club_definition_id,
      start_distance_yards: shot.start_distance_yards,
      start_lie: shot.start_lie,
      end_distance_yards: shot.end_distance_yards,
      end_distance_feet: shot.end_distance_feet,
      end_lie: shot.end_lie,
      miss_direction: shot.miss_direction
    }
  end
end
