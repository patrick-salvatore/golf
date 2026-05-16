defmodule GolfStatsServer.Release do
  @app :golf_stats_server

  def migrate do
    load_app()

    for repo <- repos() do
      {:ok, _, _} = Ecto.Migrator.with_repo(repo, &Ecto.Migrator.run(&1, :up, all: true))
    end
  end

  def rollback(repo, version) do
    load_app()
    {:ok, _, _} = Ecto.Migrator.with_repo(repo, &Ecto.Migrator.run(&1, :down, to: version))
  end

  @doc """
  Seed club definitions into the production database.
  Safe to run multiple times — uses insert_or_ignore so existing rows are untouched.
  Does NOT delete any existing users, rounds, or clubs.

  Run via:
    bin/golf_stats_server eval 'GolfStatsServer.Release.seed_club_definitions()'
  """
  def seed_club_definitions do
    load_app()

    alias GolfStatsServer.Bag.ClubDefinition

    definitions = [
      # Woods
      %{category: "Woods",   name: "Driver",      type: "driver", default_selected: true,  sort_order: 1},
      %{category: "Woods",   name: "Mini Driver",  type: "driver", default_selected: false, sort_order: 2},
      %{category: "Woods",   name: "3 Wood",       type: "wood",   default_selected: true,  sort_order: 3},
      %{category: "Woods",   name: "5 Wood",       type: "wood",   default_selected: false, sort_order: 4},
      %{category: "Woods",   name: "7 Wood",       type: "wood",   default_selected: false, sort_order: 5},
      # Hybrids
      %{category: "Hybrids", name: "2 Hybrid",     type: "hybrid", default_selected: false, sort_order: 6},
      %{category: "Hybrids", name: "3 Hybrid",     type: "hybrid", default_selected: false, sort_order: 7},
      %{category: "Hybrids", name: "4 Hybrid",     type: "hybrid", default_selected: false, sort_order: 8},
      %{category: "Hybrids", name: "5 Hybrid",     type: "hybrid", default_selected: false, sort_order: 9},
      # Irons
      %{category: "Irons",   name: "2 Iron",       type: "iron",   default_selected: false, sort_order: 10},
      %{category: "Irons",   name: "3 Iron",       type: "iron",   default_selected: false, sort_order: 11},
      %{category: "Irons",   name: "4 Iron",       type: "iron",   default_selected: true,  sort_order: 12},
      %{category: "Irons",   name: "5 Iron",       type: "iron",   default_selected: true,  sort_order: 13},
      %{category: "Irons",   name: "6 Iron",       type: "iron",   default_selected: true,  sort_order: 14},
      %{category: "Irons",   name: "7 Iron",       type: "iron",   default_selected: true,  sort_order: 15},
      %{category: "Irons",   name: "8 Iron",       type: "iron",   default_selected: true,  sort_order: 16},
      %{category: "Irons",   name: "9 Iron",       type: "iron",   default_selected: true,  sort_order: 17},
      # Wedges
      %{category: "Wedges",  name: "PW",           type: "wedge",  default_selected: true,  sort_order: 18},
      %{category: "Wedges",  name: "GW",           type: "wedge",  default_selected: true,  sort_order: 19},
      %{category: "Wedges",  name: "SW",           type: "wedge",  default_selected: true,  sort_order: 20},
      %{category: "Wedges",  name: "LW",           type: "wedge",  default_selected: true,  sort_order: 21},
      %{category: "Wedges",  name: "50°",          type: "wedge",  default_selected: false, sort_order: 22},
      %{category: "Wedges",  name: "52°",          type: "wedge",  default_selected: false, sort_order: 23},
      %{category: "Wedges",  name: "54°",          type: "wedge",  default_selected: false, sort_order: 24},
      %{category: "Wedges",  name: "56°",          type: "wedge",  default_selected: false, sort_order: 25},
      %{category: "Wedges",  name: "58°",          type: "wedge",  default_selected: false, sort_order: 26},
      %{category: "Wedges",  name: "60°",          type: "wedge",  default_selected: false, sort_order: 27},
      # Putter
      %{category: "Putter",  name: "Putter",       type: "putter", default_selected: true,  sort_order: 28}
    ]

    for repo <- repos() do
      {:ok, _, _} =
        Ecto.Migrator.with_repo(repo, fn repo ->
          inserted =
            Enum.reduce(definitions, 0, fn attrs, count ->
              case repo.get_by(ClubDefinition, name: attrs.name) do
                nil ->
                  %ClubDefinition{}
                  |> ClubDefinition.changeset(attrs)
                  |> repo.insert!()
                  count + 1
                _existing ->
                  count
              end
            end)

          total = repo.aggregate(ClubDefinition, :count)
          IO.puts("Club definitions seeded: #{inserted} inserted, #{total} total.")
        end)
    end
  end

  defp repos do
    Application.fetch_env!(@app, :ecto_repos)
  end

  defp load_app do
    Application.load(@app)
  end
end
