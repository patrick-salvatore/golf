defmodule GolfStatsServer.Repo.Migrations.DropHoleDefinitionsAndTeeBoxes do
  use Ecto.Migration

  def up do
    # tee_boxes has a FK to hole_definitions — drop it first.
    drop table(:tee_boxes)
    drop table(:hole_definitions)
  end

  def down do
    # Recreate hole_definitions
    create table(:hole_definitions) do
      add :hole_number, :integer
      add :par, :integer
      add :handicap, :integer
      add :lat, :float
      add :lng, :float
      add :hazards, :map
      add :course_id, references(:courses, on_delete: :delete_all)
      timestamps(type: :utc_datetime)
    end

    create index(:hole_definitions, [:course_id])

    alter table(:hole_definitions) do
      add :geo_features, :map
      add :front_lat, :float
      add :front_lng, :float
      add :back_lat, :float
      add :back_lng, :float
      add :trajectory, :map
    end

    # Recreate tee_boxes
    create table(:tee_boxes) do
      add :name, :string
      add :color, :string
      add :yardage, :integer
      add :lat, :float
      add :lng, :float
      add :hole_definition_id, references(:hole_definitions, on_delete: :delete_all)
      timestamps(type: :utc_datetime)
    end

    create index(:tee_boxes, [:hole_definition_id])
  end
end
