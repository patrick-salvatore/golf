#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy-stats.sh — Deploy Golf Stats (API + Web) to Fly.io
#
# Usage:
#   ./deploy-stats.sh              # setup (if needed) + deploy both
#   ./deploy-stats.sh --server     # deploy API only
#   ./deploy-stats.sh --client     # deploy Web only
#   ./deploy-stats.sh --setup      # setup only (create apps/volumes/secrets)
#   ./deploy-stats.sh --no-cache   # force fresh Docker build
#
# First run: creates Fly apps, volumes, and prompts for SECRET_KEY_BASE.
# Subsequent runs: skips setup and re-deploys.
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

# ── Config ────────────────────────────────────────────────────────────────────
SERVER_APP="golf-stats-api"
CLIENT_APP="golf-stats-web"
REGION="iad"
VOLUME_NAME="golf_stats_data"
VOLUME_SIZE_GB=1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/packages/stats_server"
CLIENT_DIR="$SCRIPT_DIR/packages/stats_client"

# ── Colours ───────────────────────────────────────────────────────────────────
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m'

ok()   { echo -e "${GREEN}  ✓ $*${NC}"; }
info() { echo -e "${BLUE}  → $*${NC}"; }
warn() { echo -e "${YELLOW}  ! $*${NC}"; }
fail() { echo -e "${RED}  ✗ $*${NC}"; exit 1; }
header() {
  echo ""
  echo -e "${BOLD}${BLUE}━━━  $*  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
}

# ── Flags ─────────────────────────────────────────────────────────────────────
DEPLOY_SERVER=true
DEPLOY_CLIENT=true
SETUP_ONLY=false
NO_CACHE=""

for arg in "$@"; do
  case $arg in
    --server)    DEPLOY_CLIENT=false ;;
    --client)    DEPLOY_SERVER=false ;;
    --setup)     SETUP_ONLY=true ;;
    --no-cache)  NO_CACHE="--no-cache" ;;
    --help|-h)
      sed -n '/^# Usage/,/^# ─/p' "$0" | grep -v "^# ─" | sed 's/^# //'
      exit 0
      ;;
  esac
done

# ── Helpers ───────────────────────────────────────────────────────────────────

app_exists() {
  fly apps list 2>/dev/null | awk '{print $1}' | grep -qx "$1"
}

volume_exists() {
  fly volumes list --app "$1" 2>/dev/null | grep -q "$2"
}

secret_set() {
  fly secrets list --app "$1" 2>/dev/null | grep -q "^$2"
}

# ── 0. Auth check ─────────────────────────────────────────────────────────────
header "Checking Fly.io auth"

FLY_USER=$(fly auth whoami 2>/dev/null) || fail "Not logged in. Run: fly auth login"
ok "Logged in as $FLY_USER"

# ── 1. Create apps (idempotent) ───────────────────────────────────────────────
header "Apps"

if app_exists "$SERVER_APP"; then
  ok "Server app '$SERVER_APP' already exists"
else
  info "Creating server app '$SERVER_APP' in $REGION..."
  fly apps create "$SERVER_APP" --region "$REGION"
  ok "Created '$SERVER_APP'"
fi

if app_exists "$CLIENT_APP"; then
  ok "Client app '$CLIENT_APP' already exists"
else
  info "Creating client app '$CLIENT_APP' in $REGION..."
  fly apps create "$CLIENT_APP" --region "$REGION"
  ok "Created '$CLIENT_APP'"
fi

# ── 2. SQLite volume (idempotent) ─────────────────────────────────────────────
header "Volume"

if volume_exists "$SERVER_APP" "$VOLUME_NAME"; then
  ok "Volume '$VOLUME_NAME' already exists on '$SERVER_APP'"
else
  info "Creating ${VOLUME_SIZE_GB}GB volume '$VOLUME_NAME' on '$SERVER_APP' in $REGION..."
  fly volumes create "$VOLUME_NAME" \
    --app "$SERVER_APP" \
    --region "$REGION" \
    --size "$VOLUME_SIZE_GB" \
    --yes
  ok "Volume created"
fi

# ── 3. Secrets (idempotent) ───────────────────────────────────────────────────
header "Secrets"

if secret_set "$SERVER_APP" "SECRET_KEY_BASE"; then
  ok "SECRET_KEY_BASE already set on '$SERVER_APP'"
else
  warn "SECRET_KEY_BASE is not set on '$SERVER_APP'"
  echo ""
  echo -e "  ${YELLOW}Enter a SECRET_KEY_BASE for the Phoenix app.${NC}"
  echo -e "  ${YELLOW}Press Enter to auto-generate one using openssl.${NC}"
  echo ""
  read -r -p "  SECRET_KEY_BASE: " SKB

  if [[ -z "$SKB" ]]; then
    info "Generating SECRET_KEY_BASE with openssl..."
    SKB=$(openssl rand -base64 64 | tr -d '\n/')
    info "Generated: ${SKB:0:20}..."
  fi

  fly secrets set "SECRET_KEY_BASE=$SKB" --app "$SERVER_APP"
  ok "SECRET_KEY_BASE set"
fi

# ── Setup-only exit ───────────────────────────────────────────────────────────
if [[ "$SETUP_ONLY" == "true" ]]; then
  echo ""
  ok "Setup complete. Run without --setup to deploy."
  echo ""
  echo -e "  Server: ${BLUE}https://$SERVER_APP.fly.dev${NC}"
  echo -e "  Client: ${BLUE}https://$CLIENT_APP.fly.dev${NC}"
  echo ""
  exit 0
fi

# ── 4. Deploy server ──────────────────────────────────────────────────────────
if [[ "$DEPLOY_SERVER" == "true" ]]; then
  header "Deploying API — $SERVER_APP"
  info "Building and deploying (this takes ~2-3 min on first run)..."

  (
    cd "$SERVER_DIR"
    # shellcheck disable=SC2086
    fly deploy -a "$SERVER_APP" $NO_CACHE
  )

  ok "Server deployed"
fi

# ── 5. Deploy client ──────────────────────────────────────────────────────────
if [[ "$DEPLOY_CLIENT" == "true" ]]; then
  header "Deploying Web — $CLIENT_APP"
  info "Building and deploying..."

  (
    cd "$CLIENT_DIR"
    # shellcheck disable=SC2086
    fly deploy -a "$CLIENT_APP" $NO_CACHE
  )

  ok "Client deployed"
fi

# ── 6. Health check ───────────────────────────────────────────────────────────
header "Health check"

info "Waiting 5s for machines to start..."
sleep 5

CLIENT_URL="https://$CLIENT_APP.fly.dev"
SERVER_HEALTH="https://$SERVER_APP.fly.dev/api/club_definitions"

if [[ "$DEPLOY_CLIENT" == "true" ]]; then
  HTTP=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$CLIENT_URL" || echo "000")
  if [[ "$HTTP" == "200" ]]; then
    ok "Web frontend responding (HTTP $HTTP)"
  else
    warn "Web frontend returned HTTP $HTTP — may still be starting"
  fi
fi

if [[ "$DEPLOY_SERVER" == "true" ]]; then
  HTTP=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$SERVER_HEALTH" || echo "000")
  if [[ "$HTTP" == "200" || "$HTTP" == "401" ]]; then
    ok "API responding (HTTP $HTTP)"
  else
    warn "API returned HTTP $HTTP — may still be starting, check: fly logs -a $SERVER_APP"
  fi
fi

# ── Done ──────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${GREEN}━━━  Done  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo -e "  Web:  ${BLUE}${BOLD}https://$CLIENT_APP.fly.dev${NC}"
echo -e "  API:  ${BLUE}${BOLD}https://$SERVER_APP.fly.dev${NC}"
echo ""
echo -e "  Logs:  fly logs -a $SERVER_APP"
echo -e "         fly logs -a $CLIENT_APP"
echo -e "  SSH:   fly ssh console -a $SERVER_APP"
echo -e "  DB:    fly ssh console -a $SERVER_APP -C \"bin/golf_stats_server remote\""
echo ""
