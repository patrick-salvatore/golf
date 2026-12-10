defmodule GolfStatsServer.Shot do
  use Ecto.Schema
  import Ecto.Changeset

  @valid_start_lies ~w(tee fairway rough bunker penalty green recovery)
  @valid_end_lies ~w(fairway rough bunker penalty green holed recovery)
  @valid_miss_directions ~w(left right)

  schema "shots" do
    field(:shot_number, :integer)

    # Starting position
    field(:start_distance_yards, :integer)
    field(:start_lie, :string)

    # Ending position
    field(:end_distance_yards, :integer)
    field(:end_distance_feet, :integer)
    field(:end_lie, :string)

    # Optional miss direction for tee / approach misses
    field(:miss_direction, :string)

    # Club used (soft ref — no FK so definitions can change freely)
    field(:club_definition_id, :integer)

    belongs_to(:hole, GolfStatsServer.Hole)
    belongs_to(:round, GolfStatsServer.Round)
    belongs_to(:user, GolfStatsServer.Accounts.User)

    timestamps(type: :utc_datetime)
  end

  @doc false
  def changeset(shot, attrs) do
    shot
    |> cast(attrs, [
      :shot_number,
      :start_distance_yards,
      :start_lie,
      :end_distance_yards,
      :end_distance_feet,
      :end_lie,
      :miss_direction,
      :club_definition_id,
      :hole_id,
      :round_id,
      :user_id
    ])
    |> validate_required([:shot_number, :start_distance_yards, :start_lie, :end_lie, :hole_id])
    |> validate_inclusion(:start_lie, @valid_start_lies)
    |> validate_inclusion(:end_lie, @valid_end_lies)
    |> validate_inclusion(:miss_direction, @valid_miss_directions, message: "must be left or right")
    |> validate_number(:shot_number, greater_than: 0)
    |> validate_number(:start_distance_yards, greater_than_or_equal_to: 0)
    |> foreign_key_constraint(:hole_id)
    |> foreign_key_constraint(:round_id)
    |> foreign_key_constraint(:user_id)
  end
end
