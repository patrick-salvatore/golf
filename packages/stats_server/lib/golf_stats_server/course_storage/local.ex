defmodule GolfStatsServer.CourseStorage.Local do
  @moduledoc """
  Local filesystem adapter for course hole-definition files.

  File layout under `priv/data/courses/`:
    published/{uuid}/holes.json  — served publicly via Plug.Static at /courses/…
    drafts/{uuid}/holes.json     — NOT served statically; only via the auth API

  The `path` storage key is always the path RELATIVE to the base dir, e.g.:
    "published/{uuid}/holes.json"
    "drafts/{uuid}/holes.json"
  """

  @behaviour GolfStatsServer.CourseStorage.Adapter

  defp base_dir do
    # Prefer the explicitly-configured path (set in config/config.exs for dev,
    # override in runtime.exs for production releases).
    # Falls back to Application.app_dir which is correct in a compiled release.
    Application.get_env(:golf_stats_server, :course_data_dir) ||
      Application.app_dir(:golf_stats_server, "priv/data/courses")
  end

  defp full_path(relative_path) do
    Path.join(base_dir(), relative_path)
  end

  @impl true
  def save_holes(uuid, status, data) do
    relative = relative_path(uuid, status)
    abs = full_path(relative)

    :ok = File.mkdir_p!(Path.dirname(abs))

    case Jason.encode(data) do
      {:ok, json} ->
        case File.write(abs, json) do
          :ok -> {:ok, relative}
          {:error, reason} -> {:error, reason}
        end

      {:error, reason} ->
        {:error, reason}
    end
  end

  @impl true
  def get_holes(path) do
    abs = full_path(path)

    case File.read(abs) do
      {:ok, contents} ->
        case Jason.decode(contents) do
          {:ok, data} -> {:ok, data}
          {:error, reason} -> {:error, {:decode_error, reason}}
        end

      {:error, reason} ->
        {:error, {:file_error, reason}}
    end
  end

  @impl true
  def delete_holes(path) do
    abs = full_path(path)

    case File.rm(abs) do
      :ok -> :ok
      {:error, :enoent} -> :ok
      {:error, reason} -> {:error, reason}
    end
  end

  @impl true
  def move_holes(old_path, new_status) do
    uuid = extract_uuid(old_path)
    new_relative = relative_path(uuid, new_status)
    new_abs = full_path(new_relative)
    old_abs = full_path(old_path)

    :ok = File.mkdir_p!(Path.dirname(new_abs))

    case File.rename(old_abs, new_abs) do
      :ok -> {:ok, new_relative}
      {:error, reason} -> {:error, reason}
    end
  end

  @impl true
  def public_url(path) do
    if String.starts_with?(path, "published/") do
      # Strip "published/" prefix — Plug.Static serves from that directory
      relative = String.replace_prefix(path, "published/", "")
      "/courses/#{relative}"
    else
      nil
    end
  end

  # ── Helpers ────────────────────────────────────────────────────────────────

  defp relative_path(uuid, "published"), do: "published/#{uuid}/holes.json"
  defp relative_path(uuid, _draft), do: "drafts/#{uuid}/holes.json"

  defp extract_uuid(path) do
    path |> String.split("/") |> Enum.at(-2, "unknown")
  end
end
