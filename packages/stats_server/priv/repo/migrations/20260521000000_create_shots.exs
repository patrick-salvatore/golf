defmodule GolfStatsServer.Repo.Migrations.CreateShots do
  use Ecto.Migration

  def change do
    create table(:shots) do
      add :hole_id, references(:holes, on_delete: :delete_all), null: false
      add :round_id, references(:rounds, on_delete: :delete_all), null: false
      add :user_id, references(:users, on_delete: :delete_all), null: false
      add :shot_number, :integer, null: false

      # Which club was used (soft reference — no FK so definitions can change freely)
      add :club_definition_id, :integer

      # Where the ball started this shot
      add :start_distance_yards, :integer, null: false
      add :start_lie, :string, null: false
      # "tee" | "fairway" | "rough" | "bunker" | "penalty" | "green" | "recovery"

      # Where the ball ended after this shot
      add :end_distance_yards, :integer
      # yards remaining (null when on/near green)
      add :end_distance_feet, :integer
      # feet remaining (used when end_lie = "green")
      add :end_lie, :string, null: false
      # "fairway" | "rough" | "bunker" | "penalty" | "green" | "holed" | "recovery"

      # Optional miss direction for tee shots / approach misses (left | right)
      add :miss_direction, :string

      timestamps(type: :utc_datetime)
    end

    create unique_index(:shots, [:hole_id, :shot_number])
    create index(:shots, [:round_id])
    create index(:shots, [:user_id])
  end
end
