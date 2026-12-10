defmodule GolfStatsServerWeb.Router do
  use GolfStatsServerWeb, :router

  pipeline :api do
    plug(:accepts, ["json"])
  end

  pipeline :auth do
    plug(GolfStatsServerWeb.Plugs.Auth)
  end

  scope "/api", GolfStatsServerWeb do
    pipe_through(:api)

    post("/users", UserController, :create)
    get("/club_definitions", ClubDefinitionController, :index)
  end

  scope "/api", GolfStatsServerWeb do
    pipe_through([:api, :auth])

    resources("/rounds", RoundController, except: [:new, :edit])
    get("/rounds/:id/stats", RoundController, :stats)
    resources("/courses", CourseController, except: [:new, :edit])
    # Hole-file endpoints — replace the old per-row hole_definitions resource.
    # GET  returns holes JSON (auth-gated for drafts, open for published owners).
    # PUT  replaces the full holes file (owner only).
    get("/courses/:id/holes",  CourseController, :get_holes)
    put("/courses/:id/holes",  CourseController, :update_holes)

    resources("/holes", HoleController, except: [:new, :edit])

    resources("/clubs", ClubController, except: [:new, :edit])
    post("/bag", BagController, :create)
    put("/bag", BagController, :update)
    get("/bag", BagController, :index)

    get("/stats", StatsController, :dashboard)
    get("/stats/compare", StatsController, :compare)

    get("/me", UserController, :me)
    put("/me", UserController, :update_me)
    get("/users/search", UserController, :search)

    # ── Money Games / Bets ──────────────────────────────────────────────────
    get("/bets/matches", BetMatchController, :index)
    post("/bets/matches", BetMatchController, :create)
    get("/bets/matches/code/:code", BetMatchController, :by_code)
    post("/bets/matches/join", BetMatchController, :join)
    get("/bets/matches/:id", BetMatchController, :show)
    put("/bets/matches/:id", BetMatchController, :update)
    delete("/bets/matches/:id", BetMatchController, :delete)
    post("/bets/matches/:id/void", BetMatchController, :void)
    post("/bets/matches/:id/games/:game_id/void", BetMatchController, :void_game)
    put("/bets/matches/:id/link_round", BetMatchController, :link_round)
    post("/bets/matches/:id/games", BetMatchController, :add_game)
    post("/bets/matches/:id/events", BetMatchController, :record_events)
    post("/bets/matches/:id/side_bets", BetMatchController, :create_side_bet)
    put("/bets/matches/:id/side_bets/:side_bet_id", BetMatchController, :update_side_bet)
    post("/bets/matches/:id/extend", BetMatchController, :extend)

    get("/bets/series", BetSeriesController, :index)
    post("/bets/series", BetSeriesController, :create)
  end
end
