defmodule GolfStatsServer.Bag.Club do
  use Ecto.Schema
  import Ecto.Changeset

  schema "clubs" do
    field(:name, :string)
    field(:type, :string)
    belongs_to(:user, GolfStatsServer.Accounts.User)
    belongs_to(:club_definition, GolfStatsServer.Bag.ClubDefinition)

    timestamps(type: :utc_datetime)
  end

  @doc false
  def changeset(club, attrs) do
    club
    |> cast(attrs, [:name, :type, :user_id, :club_definition_id])
    |> validate_required([:user_id, :club_definition_id])
    |> unique_constraint([:user_id, :club_definition_id])
    |> foreign_key_constraint(:club_definition_id)
  end
end
