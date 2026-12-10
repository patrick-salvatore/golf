defmodule GolfStatsServerWeb.Endpoint do
  use Phoenix.Endpoint, otp_app: :golf_stats_server

  # The session will be stored in the cookie and signed,
  # this means its contents can be read but not tampered with.
  # Set :encryption_salt if you would also like to encrypt it.
  @session_options [
    store: :cookie,
    key: "_golf_stats_server_key",
    signing_salt: "IK6EJmtK",
    same_site: "Lax"
  ]

  socket("/socket", GolfStatsServerWeb.UserSocket,
    websocket: true,
    longpoll: false
  )

  # Serve at "/" the static files from "priv/static" directory.
  #
  # You should set gzip to true if you are running phx.digest
  # when deploying your static files in production.
  plug(Plug.Static,
    at: "/",
    from: :golf_stats_server,
    gzip: false,
    only: GolfStatsServerWeb.static_paths()
  )

  # Serve published course holes JSON files publicly at /courses/{uuid}/holes.json.
  # Draft files live in priv/data/courses/drafts/ and are NOT served here —
  # they are only accessible through the authenticated API endpoint.
  plug(Plug.Static,
    at: "/courses",
    from: {:golf_stats_server, "priv/data/courses/published"},
    gzip: false
  )

  # Code reloading can be explicitly enabled under the
  # :code_reloader configuration of your endpoint.
  if code_reloading? do
    plug(Phoenix.CodeReloader)
    plug(Phoenix.Ecto.CheckRepoStatus, otp_app: :golf_stats_server)
  end

  plug(Plug.RequestId)
  plug(Plug.Telemetry, event_prefix: [:phoenix, :endpoint])

  plug(Plug.Parsers,
    parsers: [:urlencoded, :multipart, :json],
    pass: ["*/*"],
    json_decoder: Phoenix.json_library()
  )

  plug(Plug.MethodOverride)
  plug(Plug.Head)
  plug(Plug.Session, @session_options)
  plug(CORSPlug)
  plug(GolfStatsServerWeb.Router)
end
