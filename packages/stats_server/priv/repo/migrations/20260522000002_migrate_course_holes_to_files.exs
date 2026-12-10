defmodule GolfStatsServer.Repo.Migrations.MigrateCourseHolesToFiles do
  use Ecto.Migration

  alias GolfStatsServer.Repo

  @doc """
  Data migration: for every existing course, read its hole_definitions +
  tee_boxes rows and write a JSON file via the configured storage adapter.
  Updates courses.uuid and courses.hole_definitions_path on each row.

  This migration runs BEFORE the tables are dropped in the next migration.
  """
  def up do
    # Resolve the configured data directory. Falls back to Application.app_dir
    # for release environments where :course_data_dir is not explicitly set.
    base =
      Application.get_env(:golf_stats_server, :course_data_dir) ||
        Application.app_dir(:golf_stats_server, "priv/data/courses")

    File.mkdir_p!(Path.join(base, "published"))
    File.mkdir_p!(Path.join(base, "drafts"))

    courses = Repo.query!("SELECT id, status FROM courses").rows

    for [course_id, status] <- courses do
      uuid = Ecto.UUID.generate()
      holes = build_holes_for_course(course_id)

      data = Jason.encode!(%{"version" => 1, "holes" => holes})

      sub_dir = if status == "published", do: "published", else: "drafts"
      relative_path = "#{sub_dir}/#{uuid}/holes.json"
      abs_path = Path.join(base, relative_path)

      File.mkdir_p!(Path.dirname(abs_path))
      File.write!(abs_path, data)

      Repo.query!(
        "UPDATE courses SET uuid = $1, hole_definitions_path = $2 WHERE id = $3",
        [uuid, relative_path, course_id]
      )
    end

    :ok
  end

  def down do
    # Irreversible — we cannot restore DB rows from files during a rollback.
    # The previous migration (20260522000003) would need to be rolled back
    # first to restore the tables, then a custom restore script would be needed.
    :ok
  end

  # ── Helpers ────────────────────────────────────────────────────────────────

  defp build_holes_for_course(course_id) do
    holes_result = Repo.query!(
      """
      SELECT id, hole_number, par, handicap,
             lat, lng, front_lat, front_lng, back_lat, back_lng,
             hazards, geo_features, trajectory
      FROM hole_definitions
      WHERE course_id = $1
      ORDER BY hole_number
      """,
      [course_id]
    )

    Enum.map(holes_result.rows, fn [
      hole_id, hole_number, par, handicap,
      lat, lng, front_lat, front_lng, back_lat, back_lng,
      hazards, geo_features, trajectory
    ] ->
      tee_boxes = build_tee_boxes(hole_id)

      %{
        "hole_number"  => hole_number,
        "par"          => par,
        "handicap"     => handicap,
        "lat"          => lat,
        "lng"          => lng,
        "front_lat"    => front_lat,
        "front_lng"    => front_lng,
        "back_lat"     => back_lat,
        "back_lng"     => back_lng,
        "trajectory"   => trajectory,
        "geo_features" => geo_features,
        "hazards"      => hazards,
        "tee_boxes"    => tee_boxes,
      }
    end)
  end

  defp build_tee_boxes(hole_definition_id) do
    result = Repo.query!(
      "SELECT name, color, yardage, lat, lng FROM tee_boxes WHERE hole_definition_id = $1",
      [hole_definition_id]
    )

    Enum.map(result.rows, fn [name, color, yardage, lat, lng] ->
      %{"name" => name, "color" => color, "yardage" => yardage, "lat" => lat, "lng" => lng}
    end)
  end
end
