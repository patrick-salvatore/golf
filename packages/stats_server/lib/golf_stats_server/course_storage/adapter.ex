defmodule GolfStatsServer.CourseStorage.Adapter do
  @moduledoc """
  Behaviour for course hole-definition file storage.

  Implementations:
    - GolfStatsServer.CourseStorage.Local  — local filesystem (dev / single-server)
    - (future) GolfStatsServer.CourseStorage.S3 / R2

  The `path` argument to all callbacks is the relative storage key returned by
  `save_holes/3`, e.g. "drafts/{uuid}/holes.json" or "published/{uuid}/holes.json".
  The implementation is responsible for mapping this key to its actual storage
  location (filesystem path, S3 key, etc.).
  """

  @doc """
  Write the holes JSON for a course.

  Returns `{:ok, path}` where `path` is the storage key that should be saved
  on the `courses.hole_definitions_path` column.
  """
  @callback save_holes(uuid :: String.t(), status :: String.t(), data :: map()) ::
              {:ok, path :: String.t()} | {:error, term()}

  @doc """
  Read the holes JSON for a course by its storage key.
  Returns the parsed map.
  """
  @callback get_holes(path :: String.t()) ::
              {:ok, map()} | {:error, term()}

  @doc """
  Delete the holes file for a course.
  """
  @callback delete_holes(path :: String.t()) :: :ok | {:error, term()}

  @doc """
  Move a course's holes file from drafts/ to published/ (or vice-versa).
  Returns `{:ok, new_path}`.
  """
  @callback move_holes(old_path :: String.t(), new_status :: String.t()) ::
              {:ok, new_path :: String.t()} | {:error, term()}

  @doc """
  Return the public URL for a file, or `nil` if the file is not publicly
  accessible (e.g. draft status or the adapter gates access through the API).
  """
  @callback public_url(path :: String.t()) :: String.t() | nil
end
