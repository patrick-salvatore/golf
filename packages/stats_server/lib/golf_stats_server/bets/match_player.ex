defmodule GolfStatsServer.Bets.MatchPlayer do
  use Ecto.Schema
  import Ecto.Changeset

  schema "bet_match_players" do
    field(:guest_name, :string)
    field(:display_name, :string)
    field(:handicap, :float, default: 0.0)
    field(:team_id, :string)
    field(:seat_order, :integer, default: 0)

    belongs_to(:match, GolfStatsServer.Bets.Match)
    belongs_to(:user, GolfStatsServer.Accounts.User)
    belongs_to(:linked_round, GolfStatsServer.Round)

    timestamps(type: :utc_datetime)
  end

  def changeset(player, attrs) do
    player
    |> cast(attrs, [
      :match_id,
      :user_id,
      :guest_name,
      :display_name,
      :handicap,
      :team_id,
      :seat_order,
      :linked_round_id
    ])
    |> validate_required([:match_id, :display_name])
    |> foreign_key_constraint(:match_id)
  end
end
