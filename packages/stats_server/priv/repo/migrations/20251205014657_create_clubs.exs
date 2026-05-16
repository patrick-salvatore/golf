defmodule GolfStatsServer.Repo.Migrations.CreateClubs do
  use Ecto.Migration

  def change do
    create table(:clubs) do
      add :name, :string
      add :type, :string
      add(:club_definition_id, references(:club_definitions, on_delete: :restrict))

      timestamps(type: :utc_datetime)
    end

    create(index(:clubs, [:club_definition_id]))
  end
end
