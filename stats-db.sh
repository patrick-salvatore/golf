#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# stats-db.sh — Production database management for golf-stats-api
#
# Usage:
#   ./stats-db.sh seed       Seed club definitions (idempotent, safe to re-run)
#   ./stats-db.sh migrate    Run pending Ecto migrations
#   ./stats-db.sh download   Download production DB to packages/stats_server/prod.db
#   ./stats-db.sh console    Open a remote IEx console
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

APP="golf-stats-api"
REMOTE_DB="/data/golf.db"
LOCAL_DB="packages/stats_server/prod.db"

GREEN='\033[0;32m'; BLUE='\033[0;34m'; RED='\033[0;31m'; NC='\033[0m'
ok()   { echo -e "${GREEN}✓ $*${NC}"; }
info() { echo -e "${BLUE}→ $*${NC}"; }
fail() { echo -e "${RED}✗ $*${NC}"; exit 1; }

fly auth whoami &>/dev/null || fail "Not logged in. Run: fly auth login"

CMD="${1:-help}"

case "$CMD" in

  seed)
    info "Seeding club definitions on $APP..."
    fly ssh console -a "$APP" -C \
      "bin/golf_stats_server eval 'GolfStatsServer.Release.seed_club_definitions()'"
    ok "Seed complete"
    ;;

  migrate)
    info "Running migrations on $APP..."
    fly ssh console -a "$APP" -C \
      "bin/golf_stats_server eval 'GolfStatsServer.Release.migrate()'"
    ok "Migrations complete"
    ;;

  download)
    info "Downloading $REMOTE_DB from $APP..."
    fly ssh sftp get "$REMOTE_DB" "$LOCAL_DB" -a "$APP"
    ok "Saved to $LOCAL_DB"
    ;;

  console)
    info "Opening remote IEx console on $APP..."
    fly ssh console -a "$APP" -C "bin/golf_stats_server remote"
    ;;

  help|*)
    echo "Usage: ./stats-db.sh [seed|migrate|download|console]"
    echo ""
    echo "  seed       Insert club definitions (skips existing rows — safe to re-run)"
    echo "  migrate    Run pending Ecto migrations"
    echo "  download   Download production DB to $LOCAL_DB"
    echo "  console    Open a remote IEx console"
    ;;

esac
