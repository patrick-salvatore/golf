defmodule GolfStatsServer.Round do
  use Ecto.Schema
  import Ecto.Changeset

  schema "rounds" do
    field(:date, :date)
    field(:course_name, :string)
    field(:total_score, :integer)
    field(:created_at, :utc_datetime)
    field(:ended_at, :utc_datetime)
    belongs_to(:course, GolfStatsServer.Courses.Course)
    belongs_to(:user, GolfStatsServer.Accounts.User)
    has_many(:holes, GolfStatsServer.Hole)

    timestamps(type: :utc_datetime)
  end

  @doc """
  Changeset for creating a round. Includes cast_assoc(:holes) so holes
  can be inserted together with a new round.
  """
  def changeset(round, attrs) do
    attrs = normalize_course_id(attrs)

    round
    |> cast(attrs, [
      :course_name,
      :date,
      :total_score,
      :created_at,
      :ended_at,
      :course_id,
      :user_id
    ])
    |> validate_required([:course_name, :date, :total_score, :user_id])
    |> cast_assoc(:holes, with: &GolfStatsServer.Hole.changeset/2)
  end

  @doc """
  Changeset for updating a round's scalar fields only — holes are intentionally
  excluded. When updating, holes are deleted and re-inserted separately to avoid
  the on_replace: :raise conflict (existing holes have server IDs; incoming hole
  params from the client do not).
  """
  def update_changeset(round, attrs) do
    attrs = normalize_course_id(attrs)

    round
    |> cast(attrs, [:course_name, :date, :total_score, :created_at, :ended_at, :course_id])
    |> validate_required([:course_name, :date, :total_score])
  end

  defp normalize_course_id(attrs) do
    case attrs do
      %{"course_id" => ""} -> Map.put(attrs, "course_id", nil)
      %{course_id: ""} -> Map.put(attrs, :course_id, nil)
      _ -> attrs
    end
  end
end
