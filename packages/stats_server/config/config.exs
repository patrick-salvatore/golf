# This file is responsible for configuring your application
# and its dependencies with the aid of the Config module.
#
# This configuration file is loaded before any dependency and
# is restricted to this project.

# General application configuration
import Config

config :golf_stats_server,
  ecto_repos: [GolfStatsServer.Repo],
  generators: [timestamp_type: :utc_datetime]

# Course hole-definition file storage adapter.
# Default: local filesystem (priv/data/courses/).
# Override in runtime.exs for production blob storage (S3, R2, etc.).
config :golf_stats_server, :course_storage_adapter,
  GolfStatsServer.CourseStorage.Local

# Absolute path to the local course data directory.
# In dev/test this points to the source priv/ so Mix tasks and the server
# both read/write the same directory.
# In a production release override this in runtime.exs or set via env var.
config :golf_stats_server, :course_data_dir,
  Path.expand("../priv/data/courses", __DIR__)

# Configures the endpoint
config :golf_stats_server, GolfStatsServerWeb.Endpoint,
  url: [host: "localhost"],
  adapter: Bandit.PhoenixAdapter,
  render_errors: [
    formats: [json: GolfStatsServerWeb.ErrorJSON],
    layout: false
  ],
  pubsub_server: GolfStatsServer.PubSub,
  live_view: [signing_salt: "C2B4l7q6"]

# Configures Elixir's Logger
config :logger, :console,
  format: "$time $metadata[$level] $message\n",
  metadata: [:request_id]

# Use Jason for JSON parsing in Phoenix
config :phoenix, :json_library, Jason

# Import environment specific config. This must remain at the bottom
# of this file so it overrides the configuration defined above.
import_config "#{config_env()}.exs"
