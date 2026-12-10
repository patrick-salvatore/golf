defmodule GolfStatsServer.Repo.Migrations.AddVoidFieldsToBets do
  use Ecto.Migration

  def change do
    alter table(:bet_matches) do
      add(:void_reason, :string)
    end

    alter table(:bet_match_games) do
      add(:voided_at, :utc_datetime)
      add(:void_reason, :string)
    end
  end
end
