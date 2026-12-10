defmodule GolfStatsServer.Bets.SideBet do
  use Ecto.Schema
  import Ecto.Changeset

  schema "bet_side_bets" do
    field(:hole_number, :integer)
    field(:start_hole, :integer)
    field(:end_hole, :integer)
    field(:kind, :string, default: "prop")
    field(:title, :string)
    field(:takers_json, :string, default: "[]")
    field(:stake, :float, default: 1.0)
    field(:odds_num, :integer, default: 1)
    field(:odds_den, :integer, default: 1)
    field(:multiplier, :integer, default: 1)
    field(:auto_resolve_rule, :string)
    field(:status, :string, default: "active")
    field(:winner_player_ids_json, :string, default: "[]")
    field(:notes, :string)

    belongs_to(:match, GolfStatsServer.Bets.Match)
    belongs_to(:parent_game, GolfStatsServer.Bets.MatchGame)
    belongs_to(:proposer_player, GolfStatsServer.Bets.MatchPlayer)

    timestamps(type: :utc_datetime)
  end

  def changeset(side_bet, attrs) do
    side_bet
    |> cast(attrs, [
      :match_id,
      :parent_game_id,
      :hole_number,
      :start_hole,
      :end_hole,
      :kind,
      :title,
      :proposer_player_id,
      :takers_json,
      :stake,
      :odds_num,
      :odds_den,
      :multiplier,
      :auto_resolve_rule,
      :status,
      :winner_player_ids_json,
      :notes
    ])
    |> validate_required([:match_id, :title, :kind])
    |> validate_inclusion(:status, ["proposed", "active", "resolved", "pushed", "cancelled"])
    |> foreign_key_constraint(:match_id)
  end
end
