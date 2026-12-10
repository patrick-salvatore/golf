defmodule GolfStatsServer.Bets.Match do
  use Ecto.Schema
  import Ecto.Changeset

  schema "bet_matches" do
    field(:join_code, :string)
    field(:name, :string)
    field(:course_name, :string)
    field(:holes_count, :integer, default: 18)
    field(:status, :string, default: "active")
    field(:stake_unit, :string, default: "dollars")
    field(:stake_symbol, :string, default: "$")
    field(:extension_type, :string)
    field(:hole_meta_json, :string, default: "[]")
    field(:settings_json, :string, default: "{}")
    field(:started_at, :utc_datetime)
    field(:ended_at, :utc_datetime)
    field(:archived_at, :utc_datetime)
    field(:void_reason, :string)

    belongs_to(:course, GolfStatsServer.Courses.Course)
    belongs_to(:series, GolfStatsServer.Bets.Series)
    belongs_to(:parent_match, GolfStatsServer.Bets.Match)
    belongs_to(:created_by_user, GolfStatsServer.Accounts.User)

    has_many(:players, GolfStatsServer.Bets.MatchPlayer, foreign_key: :match_id)
    has_many(:games, GolfStatsServer.Bets.MatchGame, foreign_key: :match_id)
    has_many(:side_bets, GolfStatsServer.Bets.SideBet, foreign_key: :match_id)
    has_many(:events, GolfStatsServer.Bets.MatchEvent, foreign_key: :match_id)

    timestamps(type: :utc_datetime)
  end

  def changeset(match, attrs) do
    match
    |> cast(attrs, [
      :join_code,
      :name,
      :course_id,
      :course_name,
      :holes_count,
      :status,
      :stake_unit,
      :stake_symbol,
      :series_id,
      :parent_match_id,
      :extension_type,
      :created_by_user_id,
      :hole_meta_json,
      :settings_json,
      :started_at,
      :ended_at,
      :archived_at,
      :void_reason
    ])
    |> validate_required([:name])
    |> validate_join_code_when_active()
    |> validate_inclusion(:status, ["setup", "active", "completed", "voided"])
    |> foreign_key_constraint(:series_id)
    |> foreign_key_constraint(:parent_match_id)
    |> foreign_key_constraint(:course_id)
    |> unique_constraint(:join_code)
  end

  defp validate_join_code_when_active(changeset) do
    status = get_field(changeset, :status)
    archived_at = get_field(changeset, :archived_at)

    if status in ["completed", "voided"] or not is_nil(archived_at) do
      changeset
    else
      validate_required(changeset, [:join_code])
    end
  end
end
