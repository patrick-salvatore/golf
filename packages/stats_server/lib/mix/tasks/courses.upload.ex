defmodule Mix.Tasks.Courses.Upload do
  @shortdoc "Upload a course holes JSON file and create or update the course in the DB"

  @moduledoc """
  Upload a course holes JSON file to storage and create or update
  the corresponding `courses` DB record.

  ## Usage

      # Create a new published course from a self-describing JSON file
      mix courses.upload --file path/to/holes.json

      # Create with explicit metadata (overrides anything in the file)
      mix courses.upload --file holes.json --name "Augusta National" \\
        --city Augusta --state GA --lat 33.5002 --lng -82.0213 --status published

      # Update holes for an existing course by DB id
      mix courses.upload --file holes.json --id 42

      # Update holes for an existing course by UUID
      mix courses.upload --file holes.json --uuid "abc-123-..."

  ## JSON file format

  The file must have a top-level `"holes"` array.  Course metadata fields
  (`name`, `city`, `state`, `lat`, `lng`, `status`) are optional — they are
  used when no existing course is targeted and the corresponding CLI flag is
  absent.

      {
        "name": "Pebble Beach Golf Links",
        "city": "Pebble Beach",
        "state": "CA",
        "lat": 36.5683,
        "lng": -121.9502,
        "status": "published",
        "holes": [
          {
            "hole_number": 1,
            "par": 4,
            "handicap": 8,
            "tee_boxes": [{ "name": "Blue", "color": "blue", "yardage": 381 }]
          }
        ]
      }

  ## Options

      --file PATH        Path to the holes JSON file (required)
      --id ID            DB id of an existing course to update
      --uuid UUID        UUID of an existing course to update
      --name NAME        Course name (required when creating)
      --city CITY        City
      --state STATE      State / region
      --lat FLOAT        Latitude of course centre
      --lng FLOAT        Longitude of course centre
      --status STATUS    "draft" or "published" (default: published)
      --user-id ID       user_id to assign on create (default: 1)
      --dry-run          Parse and validate the file without writing anything
  """

  use Mix.Task

  

  alias GolfStatsServer.{Repo, Courses}
  alias GolfStatsServer.Courses.Course

  @switches [
    file:     :string,
    id:       :integer,
    uuid:     :string,
    name:     :string,
    city:     :string,
    state:    :string,
    lat:      :float,
    lng:      :float,
    status:   :string,
    user_id:  :integer,
    dry_run:  :boolean,
  ]

  @doc false
  def run(argv) do
    {opts, _args, _invalid} = OptionParser.parse(argv, strict: @switches)

    file_path = Keyword.get(opts, :file) ||
      Mix.raise("--file is required. Run `mix help courses.upload` for usage.")

    unless File.exists?(file_path) do
      Mix.raise("File not found: #{file_path}")
    end

    raw = File.read!(file_path)

    data =
      case Jason.decode(raw) do
        {:ok, d} -> d
        {:error, err} -> Mix.raise("Invalid JSON in #{file_path}: #{inspect(err)}")
      end

    holes = Map.get(data, "holes") || Mix.raise("JSON file must have a top-level \"holes\" array.")
    Mix.shell().info("  Parsed #{length(holes)} hole(s) from #{file_path}")

    status   = Keyword.get(opts, :status)   || Map.get(data, "status")   || "published"
    name     = Keyword.get(opts, :name)     || Map.get(data, "name")
    city     = Keyword.get(opts, :city)     || Map.get(data, "city")     || ""
    state    = Keyword.get(opts, :state)    || Map.get(data, "state")    || ""
    lat      = Keyword.get(opts, :lat)      || parse_float(Map.get(data, "lat"))
    lng      = Keyword.get(opts, :lng)      || parse_float(Map.get(data, "lng"))
    user_id  = Keyword.get(opts, :user_id)  || 1
    dry_run  = Keyword.get(opts, :dry_run,  false)

    validate_status!(status)

    if dry_run do
      Mix.shell().info("\n  [dry-run] File is valid — #{length(holes)} hole(s), status=#{status}")
      Mix.shell().info("  No changes written.")
      :ok
    else
      Application.ensure_all_started(:golf_stats_server)

      case resolve_course(opts) do
        {:existing, course} ->
          update_existing(course, holes, status, opts)

        :new ->
          unless name, do: Mix.raise("--name is required when creating a new course.")
          create_new(name, city, state, lat, lng, status, user_id, holes)
      end
    end
  end

  # ── Resolve target course ──────────────────────────────────────────────────

  defp resolve_course(opts) do
    cond do
      id = Keyword.get(opts, :id) ->
        course = Repo.get!(Course, id)
        Mix.shell().info("  Found course by id #{id}: \"#{course.name}\"")
        {:existing, course}

      uuid = Keyword.get(opts, :uuid) ->
        import Ecto.Query
        course = Repo.one!(from c in Course, where: c.uuid == ^uuid)
        Mix.shell().info("  Found course by uuid #{uuid}: \"#{course.name}\"")
        {:existing, course}

      true ->
        :new
    end
  end

  # ── Create ─────────────────────────────────────────────────────────────────

  defp create_new(name, city, state, lat, lng, status, user_id, holes) do
    Mix.shell().info("\n  Creating new course: \"#{name}\" (#{status})")

    attrs = %{
      "name"    => name,
      "city"    => city,
      "state"   => state,
      "lat"     => lat,
      "lng"     => lng,
      "status"  => status,
      "user_id" => user_id,
    }

    case Courses.create_course(attrs) do
      {:ok, course} ->
        Mix.shell().info("  Created course id=#{course.id}  uuid=#{course.uuid}")
        write_holes(course, holes)

      {:error, changeset} ->
        Mix.raise("Failed to create course:\n#{format_errors(changeset)}")
    end
  end

  # ── Update existing ────────────────────────────────────────────────────────

  defp update_existing(course, holes, status, opts) do
    # Optionally update scalar fields if flags were passed
    scalar_changes =
      [:name, :city, :state, :lat, :lng]
      |> Enum.reduce(%{}, fn key, acc ->
        if val = Keyword.get(opts, key), do: Map.put(acc, to_string(key), val), else: acc
      end)
      |> then(fn m -> Map.put(m, "status", status) end)

    course =
      if map_size(scalar_changes) > 1 do
        case Courses.update_course(course, scalar_changes) do
          {:ok, updated} ->
            Mix.shell().info("  Updated course metadata.")
            updated
          {:error, cs} ->
            Mix.raise("Failed to update course:\n#{format_errors(cs)}")
        end
      else
        course
      end

    write_holes(course, holes)
  end

  # ── Write holes file ───────────────────────────────────────────────────────

  defp write_holes(course, holes) do
    Mix.shell().info("  Writing #{length(holes)} hole(s) to storage...")

    case Courses.save_course_holes(course, holes) do
      {:ok, updated} ->
        Mix.shell().info("""

        Done!
          id                    #{updated.id}
          uuid                  #{updated.uuid}
          name                  #{updated.name}
          status                #{updated.status}
          hole_definitions_path #{updated.hole_definitions_path}
          holes                 #{length(holes)}
        """)

      {:error, reason} ->
        Mix.raise("Failed to write holes file: #{inspect(reason)}")
    end
  end

  # ── Helpers ────────────────────────────────────────────────────────────────

  defp validate_status!(s) when s in ["draft", "published"], do: :ok
  defp validate_status!(s), do: Mix.raise("--status must be \"draft\" or \"published\", got: #{s}")

  defp parse_float(nil), do: nil
  defp parse_float(f) when is_float(f), do: f
  defp parse_float(i) when is_integer(i), do: i / 1.0
  defp parse_float(s) when is_binary(s) do
    case Float.parse(s) do
      {f, _} -> f
      :error -> nil
    end
  end

  defp format_errors(changeset) do
    Ecto.Changeset.traverse_errors(changeset, fn {msg, opts} ->
      Enum.reduce(opts, msg, fn {key, value}, acc ->
        String.replace(acc, "%{#{key}}", to_string(value))
      end)
    end)
    |> Enum.map_join("\n", fn {field, msgs} -> "  #{field}: #{Enum.join(msgs, ", ")}" end)
  end
end
