defmodule GolfStatsServer.Repo.Migrations.AddArchivedAtToBetMatches do
  use Ecto.Migration

  def change do
    alter table(:bet_matches) do
      add(:archived_at, :utc_datetime)
    end

    create(index(:bet_matches, [:archived_at]))
  end
end
