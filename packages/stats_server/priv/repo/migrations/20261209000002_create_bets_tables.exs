defmodule GolfStatsServer.Repo.Migrations.CreateBetsTables do
  use Ecto.Migration

  def change do
    create table(:bet_series) do
      add(:name, :string, null: false)
      add(:description, :string)
      add(:status, :string, null: false, default: "active")
      add(:carryover_enabled, :boolean, null: false, default: true)
      add(:stake_unit, :string, null: false, default: "dollars")
      add(:stake_symbol, :string, null: false, default: "$")
      add(:created_by_user_id, references(:users, on_delete: :nilify_all))

      timestamps(type: :utc_datetime)
    end

    create(index(:bet_series, [:created_by_user_id]))

    create table(:bet_matches) do
      add(:join_code, :string)
      add(:name, :string, null: false)
      add(:course_id, references(:courses, on_delete: :nilify_all))
      add(:course_name, :string)
      add(:holes_count, :integer, null: false, default: 18)
      add(:status, :string, null: false, default: "active")
      add(:stake_unit, :string, null: false, default: "dollars")
      add(:stake_symbol, :string, null: false, default: "$")
      add(:series_id, references(:bet_series, on_delete: :nilify_all))
      add(:parent_match_id, references(:bet_matches, on_delete: :nilify_all))
      add(:extension_type, :string)
      add(:created_by_user_id, references(:users, on_delete: :nilify_all))
      add(:hole_meta_json, :text, null: false, default: "[]")
      add(:settings_json, :text, null: false, default: "{}")
      add(:started_at, :utc_datetime)
      add(:ended_at, :utc_datetime)

      timestamps(type: :utc_datetime)
    end

    create(unique_index(:bet_matches, [:join_code]))
    create(index(:bet_matches, [:created_by_user_id]))
    create(index(:bet_matches, [:series_id]))
    create(index(:bet_matches, [:parent_match_id]))

    create table(:bet_match_players) do
      add(:match_id, references(:bet_matches, on_delete: :delete_all), null: false)
      add(:user_id, references(:users, on_delete: :nilify_all))
      add(:guest_name, :string)
      add(:display_name, :string, null: false)
      add(:handicap, :float, null: false, default: 0.0)
      add(:team_id, :string)
      add(:seat_order, :integer, null: false, default: 0)
      add(:linked_round_id, references(:rounds, on_delete: :nilify_all))

      timestamps(type: :utc_datetime)
    end

    create(index(:bet_match_players, [:match_id]))
    create(index(:bet_match_players, [:user_id]))

    create table(:bet_match_games) do
      add(:match_id, references(:bet_matches, on_delete: :delete_all), null: false)
      add(:game_type, :string, null: false)
      add(:name, :string, null: false)
      add(:is_side_bet, :boolean, null: false, default: false)
      add(:parent_game_id, references(:bet_match_games, on_delete: :nilify_all))
      add(:participant_ids_json, :text, null: false, default: "[]")
      add(:start_hole, :integer, null: false, default: 1)
      add(:end_hole, :integer, null: false, default: 18)
      add(:config_json, :text, null: false, default: "{}")

      timestamps(type: :utc_datetime)
    end

    create(index(:bet_match_games, [:match_id]))

    create table(:bet_side_bets) do
      add(:match_id, references(:bet_matches, on_delete: :delete_all), null: false)
      add(:parent_game_id, references(:bet_match_games, on_delete: :nilify_all))
      add(:hole_number, :integer)
      add(:start_hole, :integer)
      add(:end_hole, :integer)
      add(:kind, :string, null: false, default: "prop")
      add(:title, :string, null: false)
      add(:proposer_player_id, references(:bet_match_players, on_delete: :nilify_all))
      add(:takers_json, :text, null: false, default: "[]")
      add(:stake, :float, null: false, default: 1.0)
      add(:odds_num, :integer, null: false, default: 1)
      add(:odds_den, :integer, null: false, default: 1)
      add(:multiplier, :integer, null: false, default: 1)
      add(:auto_resolve_rule, :string)
      add(:status, :string, null: false, default: "active")
      add(:winner_player_ids_json, :text, null: false, default: "[]")
      add(:notes, :string)

      timestamps(type: :utc_datetime)
    end

    create(index(:bet_side_bets, [:match_id]))

    create table(:bet_match_events) do
      add(:match_id, references(:bet_matches, on_delete: :delete_all), null: false)
      add(:client_event_id, :string, null: false)
      add(:hole_number, :integer)
      add(:event_type, :string, null: false)
      add(:actor_player_id, :integer)
      add(:payload_json, :text, null: false, default: "{}")

      timestamps(type: :utc_datetime)
    end

    create(index(:bet_match_events, [:match_id]))
    create(unique_index(:bet_match_events, [:match_id, :client_event_id]))
  end
end
