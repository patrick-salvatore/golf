defmodule GolfStatsServer.Courses.Course do
  use Ecto.Schema
  import Ecto.Changeset

  schema "courses" do
    field(:name, :string)
    field(:state, :string)
    field(:city, :string)
    field(:lat, :float)
    field(:lng, :float)
    field(:status, :string, default: "draft")

    # Unique identifier used as the file storage key.
    # Generated automatically on insert; never changes after creation.
    field(:uuid, :string)

    # Relative storage path for the holes JSON file, e.g.:
    #   "drafts/{uuid}/holes.json"
    #   "published/{uuid}/holes.json"
    # Nil until the first save_course_holes/2 call.
    field(:hole_definitions_path, :string)

    belongs_to(:user, GolfStatsServer.Accounts.User)

    timestamps(type: :utc_datetime)
  end

  @doc false
  def changeset(course, attrs) do
    course
    |> cast(attrs, [:name, :city, :state, :lat, :lng, :status, :user_id,
                    :uuid, :hole_definitions_path])
    |> validate_required([:name])
    |> validate_inclusion(:status, ["draft", "published"])
    |> put_uuid_if_missing()
  end

  # Auto-generate a UUID on insert when one hasn't been supplied.
  defp put_uuid_if_missing(changeset) do
    case get_field(changeset, :uuid) do
      nil -> put_change(changeset, :uuid, Ecto.UUID.generate())
      _   -> changeset
    end
  end
end
