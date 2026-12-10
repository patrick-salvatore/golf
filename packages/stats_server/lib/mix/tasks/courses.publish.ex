defmodule Mix.Tasks.Courses.Publish do
  @shortdoc "Publish a draft course (moves its holes file to public storage)"

  @moduledoc """
  Flip a draft course to `published` status and move its holes file from
  `drafts/` to the publicly-served `published/` directory.

  ## Usage

      mix courses.publish --id 42
      mix courses.publish --uuid "abc-123-..."

  ## Options

      --id ID      DB id of the course to publish
      --uuid UUID  UUID of the course to publish
      --unpublish  Revert a published course back to draft status
  """

  use Mix.Task

  
  import Ecto.Query

  alias GolfStatsServer.{Repo, Courses}
  alias GolfStatsServer.Courses.Course

  @switches [
    id:        :integer,
    uuid:      :string,
    unpublish: :boolean,
  ]

  @doc false
  def run(argv) do
    {opts, _args, _invalid} = OptionParser.parse(argv, strict: @switches)
    Application.ensure_all_started(:golf_stats_server)

    course = resolve_course!(opts)
    unpublish = Keyword.get(opts, :unpublish, false)
    new_status = if unpublish, do: "draft", else: "published"

    if course.status == new_status do
      Mix.shell().info("  Course \"#{course.name}\" is already #{new_status}. Nothing to do.")
      :ok
    else
      action = if unpublish, do: "Unpublishing", else: "Publishing"
      Mix.shell().info("  #{action} \"#{course.name}\" (id=#{course.id})...")

      case Courses.update_course(course, %{"status" => new_status}) do
        {:ok, updated} ->
          Mix.shell().info("""

          Done!
            id                    #{updated.id}
            uuid                  #{updated.uuid}
            name                  #{updated.name}
            status                #{updated.status}
            hole_definitions_path #{updated.hole_definitions_path}
          """)

        {:error, changeset} ->
          errors =
            Ecto.Changeset.traverse_errors(changeset, fn {msg, _} -> msg end)
            |> inspect()
          Mix.raise("Failed to update course: #{errors}")
      end
    end
  end

  # ── Helpers ────────────────────────────────────────────────────────────────

  defp resolve_course!(opts) do
    cond do
      id = Keyword.get(opts, :id) ->
        Repo.get!(Course, id)

      uuid = Keyword.get(opts, :uuid) ->
        Repo.one!(from c in Course, where: c.uuid == ^uuid)

      true ->
        Mix.raise("Provide --id or --uuid. Run `mix help courses.publish` for usage.")
    end
  end
end
