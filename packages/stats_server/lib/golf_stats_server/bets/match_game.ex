defmodule GolfStatsServer.Bets.MatchGame do
  use Ecto.Schema
  import Ecto.Changeset

  schema "bet_match_games" do
    field(:game_type, :string)
    field(:name, :string)
    field(:is_side_bet, :boolean, default: false)
    field(:participant_ids_json, :string, default: "[]")
    field(:start_hole, :integer, default: 1)
    field(:end_hole, :integer, default: 18)
    field(:config_json, :string, default: "{}")
    field(:voided_at, :utc_datetime)
    field(:void_reason, :string)

    belongs_to(:match, GolfStatsServer.Bets.Match)
    belongs_to(:parent_game, GolfStatsServer.Bets.MatchGame)

    timestamps(type: :utc_datetime)
  end

  def changeset(game, attrs) do
    game
    |> cast(attrs, [
      :match_id,
      :game_type,
      :name,
      :is_side_bet,
      :parent_game_id,
      :participant_ids_json,
      :start_hole,
      :end_hole,
      :config_json,
      :voided_at,
      :void_reason
    ])
    |> validate_required([:match_id, :game_type, :name])
    |> foreign_key_constraint(:match_id)
  end
end
