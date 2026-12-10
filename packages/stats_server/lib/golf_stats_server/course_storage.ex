defmodule GolfStatsServer.CourseStorage do
  @moduledoc """
  Dispatcher for course hole-definition file storage.

  Routes all calls to the configured adapter (default: Local).
  Swap in a different adapter at runtime via application config:

      config :golf_stats_server, :course_storage_adapter,
        GolfStatsServer.CourseStorage.S3  # or R2, etc.
  """

  @default_adapter GolfStatsServer.CourseStorage.Local

  defp adapter do
    Application.get_env(:golf_stats_server, :course_storage_adapter, @default_adapter)
  end

  @doc "Save holes data for a course. Returns `{:ok, path}` on success."
  def save_holes(uuid, status, data), do: adapter().save_holes(uuid, status, data)

  @doc "Read holes data from a stored path. Returns `{:ok, map}` on success."
  def get_holes(path), do: adapter().get_holes(path)

  @doc "Delete a holes file by its stored path."
  def delete_holes(path), do: adapter().delete_holes(path)

  @doc "Move a holes file to a new status directory. Returns `{:ok, new_path}`."
  def move_holes(old_path, new_status), do: adapter().move_holes(old_path, new_status)

  @doc "Return the public URL for a path, or nil if auth-gated."
  def public_url(path), do: adapter().public_url(path)
end
