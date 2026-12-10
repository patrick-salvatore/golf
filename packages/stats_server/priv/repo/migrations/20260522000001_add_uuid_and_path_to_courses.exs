defmodule GolfStatsServer.Repo.Migrations.AddUuidAndPathToCourses do
  use Ecto.Migration

  def change do
    alter table(:courses) do
      # UUID used as the file storage key — set by the data migration below.
      add :uuid, :string

      # Relative storage path for the holes JSON file, e.g.
      # "published/{uuid}/holes.json" or "drafts/{uuid}/holes.json"
      add :hole_definitions_path, :string
    end

    create unique_index(:courses, [:uuid], where: "uuid IS NOT NULL")
  end
end
