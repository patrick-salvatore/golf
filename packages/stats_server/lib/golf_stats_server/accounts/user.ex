defmodule GolfStatsServer.Accounts.User do
  use Ecto.Schema
  import Ecto.Changeset

  schema "users" do
    field(:username, :string)
    field(:display_name, :string)
    field(:handicap_index, :float)
    has_many(:clubs, GolfStatsServer.Bag.Club)
    has_many(:rounds, GolfStatsServer.Round)

    timestamps(type: :utc_datetime)
  end

  @doc false
  def changeset(user, attrs) do
    user
    |> cast(attrs, [:username, :display_name, :handicap_index])
    |> validate_required([:username])
    |> validate_format(:username, ~r/^[a-zA-Z0-9_]+$/,
      message: "can only contain letters, numbers, and underscores"
    )
    |> validate_number(:handicap_index, greater_than_or_equal_to: -10.0, less_than_or_equal_to: 54.0)
    |> unique_constraint(:username)
  end

  def profile_changeset(user, attrs) do
    user
    |> cast(attrs, [:display_name, :handicap_index])
    |> validate_length(:display_name, max: 40)
    |> validate_number(:handicap_index, greater_than_or_equal_to: -10.0, less_than_or_equal_to: 54.0)
  end
end
