#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy-stats.sh — Deploy Golf Stats (API + Web) to Fly.io
#
# Usage:
#   ./deploy-stats.sh              # deploy both
#   ./deploy-stats.sh --server     # deploy API only
#   ./deploy-stats.sh --client     # deploy Web only
#   ./deploy-stats.sh --setup      # create apps / volume / secrets only
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

SERVER_APP="golf-stats-api"
CLIENT_APP="golf-stats-web"
REGION="iad"
VOLUME_NAME="golf_stats_data"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/packages/stats_server"
CLIENT_DIR="$SCRIPT_DIR/packages/stats_client"

GREEN='\033[0;32m'; BLUE='\033[0;34m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; BOLD='\033[1m'; NC='\033[0m'
ok()     { echo -e "${GREEN}  ✓ $*${NC}"; }
info()   { echo -e "${BLUE}  → $*${NC}"; }
warn()   { echo -e "${YELLOW}  ! $*${NC}"; }
header() { echo -e "\n${BOLD}${BLUE}━━━  $*  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"; }

DEPLOY_SERVER=true; DEPLOY_CLIENT=true; SETUP_ONLY=false
for arg in "$@"; do
  case $arg in
    --server) DEPLOY_CLIENT=false ;;
    --client) DEPLOY_SERVER=false ;;
    --setup)  SETUP_ONLY=true ;;
  esac
done

# ── Auth ──────────────────────────────────────────────────────────────────────
header "Fly.io auth"
FLY_USER=$(fly auth whoami 2>/dev/null) || { echo -e "${RED}Not logged in. Run: fly auth login${NC}"; exit 1; }
ok "Logged in as $FLY_USER"

# ── Apps (idempotent) ─────────────────────────────────────────────────────────
header "Apps"
fly apps list 2>/dev/null | awk '{print $1}' | grep -qx "$SERVER_APP" \
  && ok "'$SERVER_APP' exists" \
  || { info "Creating '$SERVER_APP'..."; fly apps create "$SERVER_APP"; ok "Created"; }

fly apps list 2>/dev/null | awk '{print $1}' | grep -qx "$CLIENT_APP" \
  && ok "'$CLIENT_APP' exists" \
  || { info "Creating '$CLIENT_APP'..."; fly apps create "$CLIENT_APP"; ok "Created"; }

# ── Volume (idempotent) ───────────────────────────────────────────────────────
header "Volume"
fly volumes list --app "$SERVER_APP" 2>/dev/null | grep -q "$VOLUME_NAME" \
  && ok "Volume '$VOLUME_NAME' exists" \
  || { info "Creating volume..."; fly volumes create "$VOLUME_NAME" --app "$SERVER_APP" --region "$REGION" --size 1 --yes; ok "Created"; }

# ── Secrets (idempotent) ──────────────────────────────────────────────────────
header "Secrets"
if fly secrets list --app "$SERVER_APP" 2>/dev/null | grep -q "^SECRET_KEY_BASE"; then
  ok "SECRET_KEY_BASE already set"
else
  warn "SECRET_KEY_BASE not set — enter one or press Enter to auto-generate:"
  read -r -p "  SECRET_KEY_BASE: " SKB
  [[ -z "$SKB" ]] && SKB=$(openssl rand -base64 64 | tr -d '\n/')
  fly secrets set "SECRET_KEY_BASE=$SKB" --app "$SERVER_APP"
  ok "SECRET_KEY_BASE set"
fi

[[ "$SETUP_ONLY" == "true" ]] && { ok "Setup complete."; exit 0; }

# ── Deploy server ─────────────────────────────────────────────────────────────
if [[ "$DEPLOY_SERVER" == "true" ]]; then
  header "Deploying API — $SERVER_APP"
  # --no-cache is mandatory: Fly's remote builder caches the Alpine base layer
  # aggressively; reusing it causes OpenSSL version mismatches and crypto NIF
  # failures at runtime (EVP_MD_CTX_get_size_ex symbol not found).
  (cd "$SERVER_DIR" && fly deploy -a "$SERVER_APP" --no-cache)
  ok "Server deployed"
fi

# ── Deploy client ─────────────────────────────────────────────────────────────
if [[ "$DEPLOY_CLIENT" == "true" ]]; then
  header "Deploying Web — $CLIENT_APP"
  (cd "$CLIENT_DIR" && fly deploy -a "$CLIENT_APP")
  ok "Client deployed"
fi

# ── Health check ──────────────────────────────────────────────────────────────
header "Health check"
sleep 5
API_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "https://$SERVER_APP.fly.dev/api/club_definitions" || echo "000")
WEB_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "https://$CLIENT_APP.fly.dev/" || echo "000")
[[ "$API_CODE" == "200" || "$API_CODE" == "401" ]] && ok "API responding (HTTP $API_CODE)" || warn "API returned $API_CODE"
[[ "$WEB_CODE" == "200" ]] && ok "Web responding (HTTP $WEB_CODE)" || warn "Web returned $WEB_CODE"

echo -e "\n${BOLD}${GREEN}━━━  Done  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "  Web: ${BLUE}${BOLD}https://$CLIENT_APP.fly.dev${NC}"
echo -e "  API: ${BLUE}${BOLD}https://$SERVER_APP.fly.dev${NC}\n"
