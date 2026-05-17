#!/bin/bash

# Database Manager - Manage SQLite databases for stats and games Fly.io apps
# Run from monorepo root
#
# Usage: ./db-manager.sh [app] <command>
#
#   app       games (default) | stats
#   command   download | view | upload | backup | list | restore
#
# Examples:
#   ./db-manager.sh download              # games app (backward-compat)
#   ./db-manager.sh games download
#   ./db-manager.sh stats download
#   ./db-manager.sh stats view
#   ./db-manager.sh stats upload

set -e

# ── Colors ────────────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

VIEWER_DIR="packages/sqlite_viewer"

# ── Argument parsing ──────────────────────────────────────────────────────────
# Accept either:  ./db-manager.sh <command>           (app defaults to games)
#                 ./db-manager.sh <app> <command>

APP=""
COMMAND=""

case "${1:-}" in
  games|stats)
    APP="$1"
    COMMAND="${2:-}"
    ;;
  *)
    APP="games"
    COMMAND="${1:-}"
    ;;
esac

# ── App config ────────────────────────────────────────────────────────────────
# All paths below are relative to packages/sqlite_viewer/ so they work cleanly
# when we cd there for go run / upload-to-fly.sh calls.

case "$APP" in
  games)
    APP_NAME="golf-games-server"
    REMOTE_PATH="/data/golf.db"
    # Downloaded remote copy (for viewing and editing before upload)
    LOCAL_PATH="../games_server/golf-remote.db"
    # Source file used by 'upload' (the edited local copy)
    LOCAL_DB_PATH="../games_server/golf.db"
    BACKUP_DIR="../games_server/backups"
    APP_LABEL="Games"
    ;;
  stats)
    APP_NAME="golf-stats-api"
    REMOTE_PATH="/data/golf.db"
    # Download into stats_server dir; edit there, then upload the same file
    LOCAL_PATH="../stats_server/golf-remote.db"
    LOCAL_DB_PATH="../stats_server/golf-remote.db"
    BACKUP_DIR="../stats_server/backups"
    APP_LABEL="Stats"
    ;;
  *)
    echo -e "${RED}Unknown app: $APP${NC}"
    echo "Valid apps: games, stats"
    exit 1
    ;;
esac

# ── Commands ──────────────────────────────────────────────────────────────────

show_help() {
  echo -e "${CYAN}Database Manager${NC}"
  echo ""
  echo "Usage: ./db-manager.sh [app] <command>"
  echo ""
  echo -e "${BLUE}Apps:${NC}"
  echo "  games    Golf Games server  (golf-games-server)"
  echo "  stats    Golf Stats server  (golf-stats-api)    [default: games]"
  echo ""
  echo -e "${BLUE}Commands:${NC}"
  echo "  download   Download production DB from Fly.io"
  echo "  view       Download (if needed) and open in SQLite viewer"
  echo "  upload     Upload local DB to Fly.io (replaces remote DB)"
  echo "  backup     Save a timestamped backup of the remote DB"
  echo "  list       List local backups"
  echo "  restore    Restore from a local backup"
  echo ""
  echo -e "${BLUE}Examples:${NC}"
  echo "  ./db-manager.sh stats download    # pull stats prod DB"
  echo "  ./db-manager.sh stats view        # view it in the browser"
  echo "  ./db-manager.sh stats upload      # push edited DB back"
  echo "  ./db-manager.sh games backup"
}

download_db() {
  echo -e "${BLUE}[$APP_LABEL] Downloading production database...${NC}"
  (cd "$VIEWER_DIR" && fly ssh sftp get "$REMOTE_PATH" "$LOCAL_PATH" -a "$APP_NAME")
  echo -e "${GREEN}✅ Saved to: $VIEWER_DIR/$LOCAL_PATH${NC}"
}

view_db() {
  if [ ! -f "$VIEWER_DIR/$LOCAL_PATH" ]; then
    echo -e "${YELLOW}Local database not found — downloading first...${NC}"
    download_db
  fi
  echo -e "${BLUE}[$APP_LABEL] Starting SQLite Viewer at http://localhost:8081${NC}"
  (cd "$VIEWER_DIR" && go run ./main.go "$LOCAL_PATH")
}

upload_db() {
  echo -e "${BLUE}[$APP_LABEL] Uploading to production...${NC}"
  (cd "$VIEWER_DIR" && ./upload-to-fly.sh "$LOCAL_DB_PATH" "$APP_NAME" "$BACKUP_DIR")
}

backup_db() {
  echo -e "${BLUE}[$APP_LABEL] Creating backup...${NC}"
  mkdir -p "$VIEWER_DIR/$BACKUP_DIR"
  BACKUP_FILE="$VIEWER_DIR/$BACKUP_DIR/golf-backup-$(date +%Y%m%d-%H%M%S).db"
  (cd "$VIEWER_DIR" && fly ssh sftp get "$REMOTE_PATH" "${BACKUP_FILE#$VIEWER_DIR/}" -a "$APP_NAME")
  BACKUP_SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
  echo -e "${GREEN}✅ Backup saved: $BACKUP_FILE ($BACKUP_SIZE)${NC}"
}

list_backups() {
  FULL_BACKUP_DIR="$VIEWER_DIR/$BACKUP_DIR"
  if [ ! -d "$FULL_BACKUP_DIR" ] || [ -z "$(ls "$FULL_BACKUP_DIR"/*.db 2>/dev/null)" ]; then
    echo "No backups found for $APP_LABEL app."
    return
  fi
  echo -e "${BLUE}[$APP_LABEL] Local backups:${NC}"
  echo ""
  ls -lh "$FULL_BACKUP_DIR"/*.db 2>/dev/null | awk '{print $NF, "("$(NF-4)")"}'
}

restore_backup() {
  FULL_BACKUP_DIR="$VIEWER_DIR/$BACKUP_DIR"
  if [ ! -d "$FULL_BACKUP_DIR" ] || [ -z "$(ls "$FULL_BACKUP_DIR"/*.db 2>/dev/null)" ]; then
    echo "No backups found for $APP_LABEL app."
    exit 1
  fi

  echo -e "${BLUE}[$APP_LABEL] Available backups:${NC}"
  select backup in "$FULL_BACKUP_DIR"/*.db; do
    if [ -n "$backup" ]; then
      echo ""
      echo -e "${YELLOW}Restoring from: $backup${NC}"
      cp "$backup" "$VIEWER_DIR/$LOCAL_PATH"
      echo -e "${GREEN}✅ Restored to: $VIEWER_DIR/$LOCAL_PATH${NC}"
      echo ""
      read -p "$(echo -e "${YELLOW}Upload to Fly.io? [y/N]: ${NC}")" -n 1 -r
      echo
      if [[ $REPLY =~ ^[Yy]$ ]]; then
        upload_db
      fi
      break
    fi
  done
}

# ── Dispatch ──────────────────────────────────────────────────────────────────
case "$COMMAND" in
  download) download_db ;;
  view)     view_db     ;;
  upload)   upload_db   ;;
  backup)   backup_db   ;;
  list)     list_backups ;;
  restore)  restore_backup ;;
  *)        show_help ;;
esac
