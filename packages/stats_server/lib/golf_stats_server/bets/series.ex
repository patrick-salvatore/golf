defmodule GolfStatsServer.Bets.Series do
  use Ecto.Schema
  import Ecto.Changeset

  schema "bet_series" do
    field(:name, :string)
    field(:description, :string)
    field(:status, :string, default: "active")
    field(:carryover_enabled, :boolean, default: true)
    field(:stake_unit, :string, default: "dollars")
    field(:stake_symbol, :string, default: "$")

    belongs_to(:created_by_user, GolfStatsServer.Accounts.User)
    has_many(:matches, GolfStatsServer.Bets.Match, foreign_key: :series_id)

    timestamps(type: :utc_datetime)
  end

  def changeset(series, attrs) do
    series
    |> cast(attrs, [
      :name,
      :description,
      :status,
      :carryover_enabled,
      :stake_unit,
      :stake_symbol,
      :created_by_user_id
    ])
    |> validate_required([:name])
    |> validate_inclusion(:status, ["active", "completed"])
  end
end
