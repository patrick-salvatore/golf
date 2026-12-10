defmodule GolfStatsServer.Courses do
  @moduledoc """
  The Courses context.

  Course metadata (name, location, status, uuid) lives in the `courses` DB table.
  Course geometry (hole GPS coords, trajectories, features, tee boxes) is stored
  as a JSON file via CourseStorage, referenced by `courses.hole_definitions_path`.

  This separation means:
  - Publishing a new course = upload one JSON file + insert one DB row.
  - No DB migrations required when adding or updating course data.
  - Published files are served publicly (CDN-friendly); draft files are auth-gated.
  """

  import Ecto.Query, warn: false
  alias GolfStatsServer.Repo
  alias GolfStatsServer.Courses.Course
  alias GolfStatsServer.CourseStorage

  # ── Queries ────────────────────────────────────────────────────────────────

  def list_courses do
    from(c in Course, where: c.status == "published")
    |> Repo.all()
  end

  def list_user_drafts(user) do
    from(c in Course, where: c.user_id == ^user.id and c.status == "draft")
    |> Repo.all()
  end

  def list_user_courses(user) do
    from(c in Course, where: c.user_id == ^user.id)
    |> Repo.all()
  end

  def search_courses(query) do
    search = "%#{String.downcase(query)}%"

    from(c in Course,
      where: like(fragment("lower(?)", c.name), ^search) and c.status == "published",
      order_by: c.name
    )
    |> Repo.all()
  end

  def get_course!(id), do: Repo.get!(Course, id)

  @doc """
  Returns the course struct with a virtual `hole_definitions` key populated
  from the stored JSON file.  The list is already ordered by hole_number in
  the file itself, so no additional sorting is performed.
  """
  def get_course_with_holes!(id) do
    course = Repo.get!(Course, id)
    load_holes(course)
  end

  # ── CRUD ───────────────────────────────────────────────────────────────────

  @doc """
  Create a new course.

  Accepts an optional `"hole_definitions"` key in `attrs` (list of hole maps).
  If provided, the hole data is written to file storage immediately.
  """
  def create_course(attrs \\ %{}) do
    {hole_attrs, course_attrs} = Map.pop(attrs, "hole_definitions", [])

    result =
      %Course{}
      |> Course.changeset(course_attrs)
      |> Repo.insert()

    case result do
      {:ok, course} ->
        if hole_attrs != [] do
          case save_course_holes(course, hole_attrs) do
            {:ok, updated} -> {:ok, updated}
            {:error, _} = err -> err
          end
        else
          {:ok, course}
        end

      error ->
        error
    end
  end

  @doc """
  Update scalar course fields (name, city, state, lat, lng, status).

  If `status` is being changed to "published" and the course has a holes file
  in the drafts directory, it is automatically moved to the published directory.
  """
  def update_course(%Course{} = course, attrs) do
    old_status = course.status
    new_status = Map.get(attrs, "status") || Map.get(attrs, :status) || old_status

    result =
      course
      |> Course.changeset(attrs)
      |> Repo.update()

    case result do
      {:ok, updated_course} ->
        if old_status != new_status && course.hole_definitions_path do
          move_holes_on_status_change(updated_course, old_status, new_status)
        else
          {:ok, updated_course}
        end

      error ->
        error
    end
  end

  def delete_course(%Course{} = course) do
    if course.hole_definitions_path do
      CourseStorage.delete_holes(course.hole_definitions_path)
    end

    Repo.delete(course)
  end

  def change_course(%Course{} = course, attrs \\ %{}) do
    Course.changeset(course, attrs)
  end

  # ── Hole file I/O ──────────────────────────────────────────────────────────

  @doc """
  Write (or overwrite) the holes JSON file for a course and update the
  `hole_definitions_path` column on the course record.

  Returns `{:ok, course}` with the updated course struct.
  """
  def save_course_holes(%Course{} = course, holes) do
    uuid = course.uuid || Ecto.UUID.generate()

    data = %{
      "version" => 1,
      "holes" => Enum.map(holes, &normalise_hole/1)
    }

    case CourseStorage.save_holes(uuid, course.status, data) do
      {:ok, path} ->
        course
        |> Course.changeset(%{uuid: uuid, hole_definitions_path: path})
        |> Repo.update()

      {:error, _} = err ->
        err
    end
  end

  @doc """
  Read the holes for a course from file storage.
  Returns `{:ok, list_of_hole_maps}` or `{:error, reason}`.
  """
  def get_course_holes(%Course{hole_definitions_path: nil}), do: {:ok, []}

  def get_course_holes(%Course{hole_definitions_path: path}) do
    case CourseStorage.get_holes(path) do
      {:ok, %{"holes" => holes}} -> {:ok, holes}
      {:ok, _} -> {:ok, []}
      error -> error
    end
  end

  @doc """
  Return the public URL for the holes file, or `nil` if auth-gated (draft).
  """
  def holes_public_url(%Course{hole_definitions_path: nil}), do: nil

  def holes_public_url(%Course{hole_definitions_path: path}) do
    CourseStorage.public_url(path)
  end

  # ── Helpers ────────────────────────────────────────────────────────────────

  # Attach hole definitions to a course struct as a virtual field.
  defp load_holes(%Course{} = course) do
    case get_course_holes(course) do
      {:ok, holes} ->
        Map.put(course, :hole_definitions, holes)

      {:error, reason} ->
        require Logger
        Logger.warning("[Courses] Failed to load holes for course #{course.id}: #{inspect(reason)}")
        Map.put(course, :hole_definitions, [])
    end
  end

  # Move holes file when a course transitions between draft and published.
  defp move_holes_on_status_change(course, _old, new_status) do
    case CourseStorage.move_holes(course.hole_definitions_path, new_status) do
      {:ok, new_path} ->
        course
        |> Course.changeset(%{hole_definitions_path: new_path})
        |> Repo.update()

      {:error, reason} ->
        require Logger
        Logger.warning("[Courses] Failed to move holes file: #{inspect(reason)}")
        {:ok, course}
    end
  end

  # Normalise a hole map (atom or string keys) to a string-keyed map suitable
  # for JSON serialisation.
  defp normalise_hole(hole) when is_map(hole) do
    %{
      "hole_number" => Map.get(hole, "hole_number") || Map.get(hole, :hole_number),
      "par"         => Map.get(hole, "par")         || Map.get(hole, :par),
      "handicap"    => Map.get(hole, "handicap")    || Map.get(hole, :handicap),
      "lat"         => Map.get(hole, "lat")         || Map.get(hole, :lat),
      "lng"         => Map.get(hole, "lng")         || Map.get(hole, :lng),
      "front_lat"   => Map.get(hole, "front_lat")   || Map.get(hole, :front_lat),
      "front_lng"   => Map.get(hole, "front_lng")   || Map.get(hole, :front_lng),
      "back_lat"    => Map.get(hole, "back_lat")    || Map.get(hole, :back_lat),
      "back_lng"    => Map.get(hole, "back_lng")    || Map.get(hole, :back_lng),
      "trajectory"  => Map.get(hole, "trajectory")  || Map.get(hole, :trajectory),
      "geo_features"=> Map.get(hole, "geo_features")|| Map.get(hole, :geo_features),
      "hazards"     => Map.get(hole, "hazards")     || Map.get(hole, :hazards),
      "features"    => Map.get(hole, "features")    || Map.get(hole, :features),
      "notes"       => Map.get(hole, "notes")       || Map.get(hole, :notes),
      "elevation"   => Map.get(hole, "elevation")   || Map.get(hole, :elevation),
      "tee_boxes"   => normalise_tee_boxes(
                         Map.get(hole, "tee_boxes") || Map.get(hole, :tee_boxes) || []
                       ),
    }
  end

  defp normalise_tee_boxes(boxes) when is_list(boxes) do
    Enum.map(boxes, fn tb ->
      %{
        "name"    => Map.get(tb, "name")    || Map.get(tb, :name),
        "color"   => Map.get(tb, "color")   || Map.get(tb, :color),
        "yardage" => Map.get(tb, "yardage") || Map.get(tb, :yardage),
        "lat"     => Map.get(tb, "lat")     || Map.get(tb, :lat),
        "lng"     => Map.get(tb, "lng")     || Map.get(tb, :lng),
      }
    end)
  end

  defp normalise_tee_boxes(_), do: []
end
