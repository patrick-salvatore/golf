defmodule Mix.Tasks.Courses.List do
  @shortdoc "List all courses with their IDs, UUIDs, status, and hole counts"

  @moduledoc """
  Display a table of all courses in the database.

  ## Usage

      mix courses.list

      # Filter by status
      mix courses.list --status published
      mix courses.list --status draft

      # Show one course in detail (includes hole summary)
      mix courses.list --id 42
      mix courses.list --uuid "abc-123-..."

  ## Options

      --status STATUS   Filter by "draft" or "published"
      --id ID           Show a single course by DB id
      --uuid UUID       Show a single course by UUID
  """

  use Mix.Task

  
  import Ecto.Query

  alias GolfStatsServer.{Repo, Courses, CourseStorage}
  alias GolfStatsServer.Courses.Course

  @switches [
    status: :string,
    id:     :integer,
    uuid:   :string,
  ]

  @col_widths [4, 10, 36, 26, 12, 8, 10, 5]

  @doc false
  def run(argv) do
    {opts, _args, _invalid} = OptionParser.parse(argv, strict: @switches)
    Application.ensure_all_started(:golf_stats_server)

    cond do
      id = Keyword.get(opts, :id) ->
        show_detail(Repo.get!(Course, id))

      uuid = Keyword.get(opts, :uuid) ->
        show_detail(Repo.one!(from c in Course, where: c.uuid == ^uuid))

      true ->
        show_table(opts)
    end
  end

  # ── Single course detail ───────────────────────────────────────────────────

  defp show_detail(course) do
    public_url = CourseStorage.public_url(course.hole_definitions_path || "")

    holes =
      case Courses.get_course_holes(course) do
        {:ok, h} -> h
        _ -> []
      end

    Mix.shell().info("""

    ── Course Detail ─────────────────────────────────────────────
      id                    #{course.id}
      uuid                  #{course.uuid || "(none)"}
      name                  #{course.name}
      city / state          #{course.city}, #{course.state}
      lat / lng             #{course.lat}, #{course.lng}
      status                #{course.status}
      hole_definitions_path #{course.hole_definitions_path || "(none)"}
      public_url            #{public_url || "(auth-gated — draft)"}
      holes                 #{length(holes)}
    """)

    if length(holes) > 0 do
      Mix.shell().info("  Hole  Par  Handicap  Tee boxes")
      Mix.shell().info("  ────  ───  ────────  ─────────")
      Enum.each(holes, fn h ->
        tee_count = length(Map.get(h, "tee_boxes", []))
        Mix.shell().info(
          "  #{pad(to_string(Map.get(h, "hole_number")), 4)}" <>
          "  #{pad(to_string(Map.get(h, "par")), 3)}" <>
          "  #{pad(to_string(Map.get(h, "handicap")), 8)}" <>
          "  #{tee_count}"
        )
      end)
      Mix.shell().info("")
    end
  end

  # ── Table of all courses ───────────────────────────────────────────────────

  defp show_table(opts) do
    query =
      case Keyword.get(opts, :status) do
        nil    -> from(c in Course, order_by: [asc: :status, asc: :name])
        status -> from(c in Course, where: c.status == ^status, order_by: [asc: :name])
      end

    courses = Repo.all(query)

    if courses == [] do
      Mix.shell().info("\n  No courses found.\n")
    else
      separator = String.duplicate("─", Enum.sum(@col_widths) + length(@col_widths) * 3)

      Mix.shell().info("\n  " <> separator)
      Mix.shell().info(
        "  " <>
        row(["ID", "Status", "UUID", "Name", "City", "St.", "Path", "Holes"])
      )
      Mix.shell().info("  " <> separator)

      Enum.each(courses, fn course ->
        hole_count =
          case Courses.get_course_holes(course) do
            {:ok, h} -> length(h)
            _        -> "?"
          end

        Mix.shell().info(
          "  " <>
          row([
            to_string(course.id),
            course.status || "",
            truncate(course.uuid || "(none)", 36),
            truncate(course.name, 26),
            truncate(course.city || "", 12),
            truncate(course.state || "", 8),
            truncate(course.hole_definitions_path || "(none)", 10),
            to_string(hole_count),
          ])
        )
      end)

      Mix.shell().info("  " <> separator)
      Mix.shell().info("  #{length(courses)} course(s)\n")
    end
  end

  # ── Formatting helpers ─────────────────────────────────────────────────────

  defp row(cols) do
    cols
    |> Enum.zip(@col_widths)
    |> Enum.map_join("   ", fn {val, width} -> pad(val, width) end)
  end

  defp pad(str, width) do
    str = truncate(str, width)
    str <> String.duplicate(" ", max(0, width - String.length(str)))
  end

  defp truncate(str, max) when byte_size(str) > max,
    do: String.slice(str, 0, max - 1) <> "…"

  defp truncate(str, _max), do: str
end
