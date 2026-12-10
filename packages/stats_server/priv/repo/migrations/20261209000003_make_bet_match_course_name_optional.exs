defmodule GolfStatsServer.Repo.Migrations.MakeBetMatchCourseNameOptional do
  use Ecto.Migration

  @disable_ddl_transaction true

  def up do
    # Check if course_name still has NOT NULL constraint in SQLite (column notnull == 1)
    %{rows: cols} = repo().query!("PRAGMA table_info(bet_matches)")

    needs_rebuild? =
      Enum.any?(cols, fn
        [_cid, "course_name", _type, 1, _dflt, _pk] -> true
        _ -> false
      end)

    if needs_rebuild? do
      # Execute all rebuild statements on a single checked-out connection
      repo().checkout(fn ->
        repo().query!("PRAGMA foreign_keys = OFF")
        repo().query!("DROP TABLE IF EXISTS bet_matches_new")

        repo().query!("""
        CREATE TABLE bet_matches_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          join_code TEXT NOT NULL,
          name TEXT NOT NULL,
          course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
          course_name TEXT,
          holes_count INTEGER NOT NULL DEFAULT 18,
          status TEXT NOT NULL DEFAULT 'active',
          stake_unit TEXT NOT NULL DEFAULT 'dollars',
          stake_symbol TEXT NOT NULL DEFAULT '$',
          series_id INTEGER REFERENCES bet_series(id) ON DELETE SET NULL,
          parent_match_id INTEGER REFERENCES bet_matches_new(id) ON DELETE SET NULL,
          extension_type TEXT,
          created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          hole_meta_json TEXT NOT NULL DEFAULT '[]',
          settings_json TEXT NOT NULL DEFAULT '{}',
          started_at TEXT,
          ended_at TEXT,
          inserted_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
        """)

        repo().query!("""
        INSERT INTO bet_matches_new (
          id, join_code, name, course_id, course_name, holes_count, status,
          stake_unit, stake_symbol, series_id, parent_match_id, extension_type,
          created_by_user_id, hole_meta_json, settings_json, started_at, ended_at,
          inserted_at, updated_at
        )
        SELECT
          id, join_code, name, course_id, NULLIF(TRIM(course_name), ''), holes_count, status,
          stake_unit, stake_symbol, series_id, parent_match_id, extension_type,
          created_by_user_id, hole_meta_json, settings_json, started_at, ended_at,
          inserted_at, updated_at
        FROM bet_matches
        """)

        repo().query!("DROP TABLE bet_matches")
        repo().query!("ALTER TABLE bet_matches_new RENAME TO bet_matches")
        repo().query!("CREATE UNIQUE INDEX IF NOT EXISTS bet_matches_join_code_index ON bet_matches (join_code)")
        repo().query!("CREATE INDEX IF NOT EXISTS bet_matches_created_by_user_id_index ON bet_matches (created_by_user_id)")
        repo().query!("CREATE INDEX IF NOT EXISTS bet_matches_series_id_index ON bet_matches (series_id)")
        repo().query!("CREATE INDEX IF NOT EXISTS bet_matches_parent_match_id_index ON bet_matches (parent_match_id)")
        repo().query!("PRAGMA foreign_keys = ON")
      end)
    end
  end

  def down do
    :ok
  end
end
