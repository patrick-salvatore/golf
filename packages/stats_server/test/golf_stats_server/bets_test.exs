defmodule GolfStatsServer.BetsTest do
  use GolfStatsServer.DataCase

  alias GolfStatsServer.Accounts
  alias GolfStatsServer.Bets

  defp create_test_user(username) do
    {:ok, user} = Accounts.create_user(%{username: username, display_name: String.capitalize(username), handicap_index: 10.5})
    user
  end

  test "creates a match with players and games, joins by code, records events, creates side bets, and extends" do
    u1 = create_test_user("pat_golfer")
    u2 = create_test_user("mike_golfer")

    {:ok, match} =
      Bets.create_match(u1, %{
        "name" => "Saturday Nassau",
        "course_name" => "Pebble Beach",
        "holes_count" => 18,
        "stake_unit" => "dollars",
        "stake_symbol" => "$",
        "players" => [
          %{"temp_id" => "p1", "user_id" => u1.id, "display_name" => "Pat", "handicap" => 10.0, "team_id" => "A"},
          %{"temp_id" => "p2", "guest_name" => "Guest Mike", "display_name" => "Guest Mike", "handicap" => 14.0, "team_id" => "B"}
        ],
        "games" => [
          %{
            "game_type" => "nassau",
            "name" => "Nassau",
            "participant_ids" => ["p1", "p2"],
            "config" => %{"stake" => 5, "scoringMode" => "net"}
          }
        ]
      })

    assert String.length(match.join_code) == 6
    assert length(match.players) == 2
    assert length(match.games) == 1

    # Join by claiming the guest seat
    guest = Enum.find(match.players, &is_nil(&1.user_id))
    {:ok, joined} = Bets.join_match(u2, match.join_code, %{"claim_player_id" => guest.id})
    assert Enum.any?(joined.players, &(&1.user_id == u2.id))

    # Idempotent event recording
    {:ok, events} =
      Bets.record_events(joined, [
        %{
          "client_event_id" => "ev-1",
          "hole_number" => 1,
          "event_type" => "hole_score",
          "payload" => %{"scores" => %{to_string(hd(joined.players).id) => %{"gross" => 4, "putts" => 2}}}
        }
      ])

    assert length(events) == 1

    # Duplicate client_event_id does not duplicate
    {:ok, _} =
      Bets.record_events(joined, [
        %{"client_event_id" => "ev-1", "hole_number" => 1, "event_type" => "hole_score", "payload" => %{}}
      ])

    reloaded = Bets.get_match_full(joined.id)
    assert length(reloaded.events) == 1

    # Side bet underneath main bet
    {:ok, sb} =
      Bets.create_side_bet(reloaded, %{
        "parent_game_id" => hd(reloaded.games).id,
        "hole_number" => 3,
        "kind" => "prop",
        "title" => "Sink 15-footer",
        "proposer_player_id" => hd(reloaded.players).id,
        "stake" => 5,
        "odds_num" => 2,
        "odds_den" => 1
      })

    assert sb.odds_num == 2
    assert sb.status == "active"

    # Extend to playoff (extra hole)
    {:ok, playoff} = Bets.extend_match(reloaded, u1, %{"extension_type" => "playoff", "extra_holes" => 1})
    assert playoff.holes_count == 19

    # Extend to new rematch + series
    {:ok, rematch} = Bets.extend_match(playoff, u1, %{"extension_type" => "rematch", "stake_multiplier" => 2})
    assert rematch.parent_match_id == playoff.id
    assert rematch.series_id != nil
    assert hd(rematch.games) |> then(fn g -> Bets.decode_json(g.config_json, %{})["stake"] end) == 10.0

    # Verify SQLite-compatible listing for both creator and joined player
    u1_matches = Bets.list_matches_for_user(u1)
    u2_matches = Bets.list_matches_for_user(u2)
    assert length(u1_matches) == 2
    assert length(u2_matches) == 2

    u1_series = Bets.list_series_for_user(u1)
    u2_series = Bets.list_series_for_user(u2)
    assert length(u1_series) == 1
    assert length(u2_series) == 1
  end

  test "requires match title (name) and allows course_name to be optional" do
    u1 = create_test_user("pat_optional_course")

    assert {:error, changeset} =
             Bets.create_match(u1, %{
               "name" => "   ",
               "course_name" => "Bethpage Black"
             })

    assert %{name: ["can't be blank"]} = errors_on(changeset)

    assert {:ok, match} =
             Bets.create_match(u1, %{
               "name" => "Sunday Skins",
               "holes_count" => 18,
               "players" => [
                 %{"temp_id" => "p1", "user_id" => u1.id, "display_name" => "Pat", "handicap" => 8.0},
                 %{"temp_id" => "p2", "guest_name" => "Sam", "display_name" => "Sam", "handicap" => 12.0}
               ],
               "games" => [
                 %{
                   "game_type" => "skins",
                   "name" => "Skins",
                   "participant_ids" => ["p1", "p2"],
                   "config" => %{"stake" => 5, "scoringMode" => "net"}
                 }
               ]
             })

    assert match.name == "Sunday Skins"
    assert is_nil(match.course_name)
  end

  test "revokes join_code when match is completed and rotates on playoff reopen" do
    u1 = create_test_user("sec_creator")
    u2 = create_test_user("sec_joiner")

    {:ok, match} =
      Bets.create_match(u1, %{
        "name" => "Security Code Test",
        "players" => [%{"temp_id" => "p1", "user_id" => u1.id, "display_name" => "Pat"}]
      })

    old_code = match.join_code
    assert is_binary(old_code) and String.length(old_code) == 6
    assert Bets.get_match_by_join_code(old_code) != nil

    # Completing the match deletes/revokes its join_code
    {:ok, completed} = Bets.update_match(match, %{"status" => "completed"})
    assert completed.status == "completed"
    assert is_nil(completed.join_code)

    # Old code can no longer look up or join the match
    assert is_nil(Bets.get_match_by_join_code(old_code))
    assert {:error, :not_found} == Bets.join_match(u2, old_code)

    # Re-opening via playoff issues a brand-new join_code
    {:ok, playoff} = Bets.extend_match(completed, u1, %{"extension_type" => "playoff", "extra_holes" => 1})
    assert playoff.status == "active"
    assert is_binary(playoff.join_code)
    assert playoff.join_code != old_code
    assert is_nil(Bets.get_match_by_join_code(old_code))
    assert Bets.get_match_by_join_code(playoff.join_code).id == playoff.id
  end

  test "only creator (admin) can void active matches or single games; completed matches are permanently locked" do
    creator = create_test_user("admin_host")
    other = create_test_user("guest_buddy")

    {:ok, match} =
      Bets.create_match(creator, %{
        "name" => "Void Policy Match",
        "players" => [
          %{"temp_id" => "p1", "user_id" => creator.id, "display_name" => "Host"},
          %{"temp_id" => "p2", "user_id" => other.id, "display_name" => "Buddy"}
        ],
        "games" => [
          %{"game_type" => "nassau", "name" => "Nassau", "participant_ids" => ["p1", "p2"], "config" => %{"stake" => 10}},
          %{"game_type" => "skins", "name" => "Skins", "participant_ids" => ["p1", "p2"], "config" => %{"stake" => 2}}
        ]
      })

    code = match.join_code
    skins_game = Enum.find(match.games, &(&1.game_type == "skins"))

    # Non-creator cannot void a game or match
    assert {:error, :forbidden} == Bets.void_game(match, skins_game.id, other, "Mistake")
    assert {:error, :forbidden} == Bets.void_match(match, other, "Rainout")

    # Creator can void a single game mid-round while keeping match active
    {:ok, after_game_void} = Bets.void_game(match, skins_game.id, creator, "Wrong stakes")
    assert after_game_void.status == "active"
    voided_skins = Enum.find(after_game_void.games, &(&1.id == skins_game.id))
    assert not is_nil(voided_skins.voided_at)
    assert voided_skins.void_reason == "Wrong stakes"

    # Creator can void an active match -> moves to Graveyard, clears join code
    {:ok, voided} = Bets.void_match(after_game_void, creator, "Rainout on hole 4")
    assert voided.status == "voided"
    assert not is_nil(voided.archived_at)
    assert voided.void_reason == "Rainout on hole 4"
    assert is_nil(voided.join_code)
    assert is_nil(Bets.get_match_by_join_code(code))
    assert Bets.list_matches_for_user(creator) == []
    assert length(Bets.list_matches_for_user(creator, archived: :only)) == 1

    # Completed matches are PERMANENTLY locked (cannot be voided or deleted!)
    {:ok, finished_match} =
      Bets.create_match(creator, %{
        "name" => "Locked Finished Match",
        "players" => [
          %{"temp_id" => "p1", "user_id" => creator.id, "display_name" => "Host"},
          %{"temp_id" => "p2", "user_id" => other.id, "display_name" => "Buddy"}
        ]
      })

    {:ok, completed} = Bets.update_match(finished_match, %{"status" => "completed"})
    assert {:error, :match_completed} == Bets.void_match(completed, creator, "Trying to erase a loss")
    assert {:error, :match_completed} == Bets.delete_match(completed, creator)
  end

  test "links new match to an existing series via series_id foreign key" do
    u1 = create_test_user("series_host")
    {:ok, series} = Bets.create_series(u1, %{"name" => "Scottsdale 2026"})

    {:ok, match} =
      Bets.create_match(u1, %{
        "name" => "Day 1 Nassau",
        "series_id" => series.id,
        "players" => [%{"temp_id" => "p1", "user_id" => u1.id, "display_name" => "Pat"}]
      })

    assert match.series_id == series.id
    assert match.series.name == "Scottsdale 2026"

    [loaded_series] = Bets.list_series_for_user(u1)
    assert loaded_series.id == series.id
    assert Enum.map(loaded_series.matches, & &1.id) == [match.id]
  end
end
