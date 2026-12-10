defmodule GolfStatsServer.Bets.MatchEvent do
  use Ecto.Schema
  import Ecto.Changeset

  schema "bet_match_events" do
    field(:client_event_id, :string)
    field(:hole_number, :integer)
    field(:event_type, :string)
    field(:actor_player_id, :integer)
    field(:payload_json, :string, default: "{}")

    belongs_to(:match, GolfStatsServer.Bets.Match)

    timestamps(type: :utc_datetime)
  end

  def changeset(event, attrs) do
    event
    |> cast(attrs, [
      :match_id,
      :client_event_id,
      :hole_number,
      :event_type,
      :actor_player_id,
      :payload_json
    ])
    |> validate_required([:match_id, :client_event_id, :event_type])
    |> foreign_key_constraint(:match_id)
    |> unique_constraint([:match_id, :client_event_id])
  end
end
