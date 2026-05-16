alias GolfStatsServer.Repo
alias GolfStatsServer.{Round, Hole}
alias GolfStatsServer.Bag.{Club, ClubDefinition}
alias GolfStatsServer.Accounts.User

# Clear existing data
Repo.delete_all(Hole)
Repo.delete_all(Round)
Repo.delete_all(Club)
Repo.delete_all(ClubDefinition)
Repo.delete_all(User)

# Create Club Definitions
definitions = [
  # Woods
  %{category: "Woods", name: "Driver", type: "driver", default_selected: true, sort_order: 1},
  %{category: "Woods", name: "Mini Driver", type: "driver", default_selected: false, sort_order: 2},
  %{category: "Woods", name: "3 Wood", type: "wood", default_selected: true, sort_order: 3},
  %{category: "Woods", name: "5 Wood", type: "wood", default_selected: false, sort_order: 4},
  %{category: "Woods", name: "7 Wood", type: "wood", default_selected: false, sort_order: 5},

  # Hybrids
  %{category: "Hybrids", name: "2 Hybrid", type: "hybrid", default_selected: false, sort_order: 6},
  %{category: "Hybrids", name: "3 Hybrid", type: "hybrid", default_selected: false, sort_order: 7},
  %{category: "Hybrids", name: "4 Hybrid", type: "hybrid", default_selected: false, sort_order: 8},
  %{category: "Hybrids", name: "5 Hybrid", type: "hybrid", default_selected: false, sort_order: 9},

  # Irons
  %{category: "Irons", name: "2 Iron", type: "iron", default_selected: false, sort_order: 10},
  %{category: "Irons", name: "3 Iron", type: "iron", default_selected: false, sort_order: 11},
  %{category: "Irons", name: "4 Iron", type: "iron", default_selected: true, sort_order: 12},
  %{category: "Irons", name: "5 Iron", type: "iron", default_selected: true, sort_order: 13},
  %{category: "Irons", name: "6 Iron", type: "iron", default_selected: true, sort_order: 14},
  %{category: "Irons", name: "7 Iron", type: "iron", default_selected: true, sort_order: 15},
  %{category: "Irons", name: "8 Iron", type: "iron", default_selected: true, sort_order: 16},
  %{category: "Irons", name: "9 Iron", type: "iron", default_selected: true, sort_order: 17},

  # Wedges
  %{category: "Wedges", name: "PW", type: "wedge", default_selected: true, sort_order: 18},
  %{category: "Wedges", name: "GW", type: "wedge", default_selected: true, sort_order: 19},
  %{category: "Wedges", name: "SW", type: "wedge", default_selected: true, sort_order: 20},
  %{category: "Wedges", name: "LW", type: "wedge", default_selected: true, sort_order: 21},
  %{category: "Wedges", name: "50°", type: "wedge", default_selected: false, sort_order: 22},
  %{category: "Wedges", name: "52°", type: "wedge", default_selected: false, sort_order: 23},
  %{category: "Wedges", name: "54°", type: "wedge", default_selected: false, sort_order: 24},
  %{category: "Wedges", name: "56°", type: "wedge", default_selected: false, sort_order: 25},
  %{category: "Wedges", name: "58°", type: "wedge", default_selected: false, sort_order: 26},
  %{category: "Wedges", name: "60°", type: "wedge", default_selected: false, sort_order: 27},

  # Putter
  %{category: "Putter", name: "Putter", type: "putter", default_selected: true, sort_order: 28}
]

Enum.each(definitions, fn attrs ->
  %ClubDefinition{}
  |> ClubDefinition.changeset(attrs)
  |> Repo.insert!()
end)

# Create Clubs (simulating a bag from definitions)
# We can just pick some from definitions
defs = Repo.all(ClubDefinition)
default_clubs = Enum.filter(defs, & &1.default_selected)

IO.puts("Seeded clubs and rounds successfully!")
