defmodule GolfStatsServer.Repo.Migrations.AddProfileToUsers do
  use Ecto.Migration

  def change do
    alter table(:users) do
      add(:display_name, :string)
      add(:handicap_index, :float)
    end
  end
end
