defmodule GolfStatsServer.Repo.Migrations.CreateRounds do
  use Ecto.Migration

  def change do
    create table(:rounds) do
      add :course_name, :string
      add :date, :date
      add :total_score, :integer
      add :active, :boolean
      add :created_at, :utc_datetime
      add :ended_at, :utc_datetime

      timestamps(type: :utc_datetime)
    end
  end
end
