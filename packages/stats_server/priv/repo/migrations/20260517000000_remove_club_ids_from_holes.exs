defmodule GolfStatsServer.Repo.Migrations.RemoveClubIdsFromHoles do
  use Ecto.Migration

  def change do
    alter table(:holes) do
      remove(:club_ids)
    end
  end
end
