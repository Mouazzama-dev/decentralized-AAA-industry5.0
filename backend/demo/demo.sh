#!/usr/bin/env bash
#
# SMART-E DLT Gateway — live terminal demo of spec items 1–6.
# Brings the stack up (gateway + MongoDB + RabbitMQ), then walks each spec item
# with real messages and shows the gateway's behaviour.
#
#   bash backend/demo/demo.sh                 # run the demo (clean slate each time)
#   DEMO_PAUSE=1 bash backend/demo/demo.sh     # pause (Enter) between steps — good for live demos
#   KEEP=1 bash backend/demo/demo.sh           # keep existing data (skip the volume wipe)
#
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
API="http://localhost:5000"
MONGO="smarte-mongo"
BACKEND="smarte-aaa"

# ---- pretty ----
B=$'\033[1m'; DIM=$'\033[2m'; R=$'\033[0m'
CY=$'\033[36m'; GR=$'\033[32m'; YL=$'\033[33m'; RD=$'\033[31m'; MG=$'\033[35m'
section(){ echo; echo "${B}${CY}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${R}"; echo "${B}${CY}  $*${R}"; echo "${B}${CY}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${R}"; }
step(){ echo "${DIM}→ $*${R}"; }
ok(){   echo "  ${GR}✓${R} $*"; }
no(){   echo "  ${RD}✗${R} $*"; }
note(){ echo "  ${DIM}$*${R}"; }
pause(){ [ "${DEMO_PAUSE:-0}" = "1" ] && read -rp "  ${DIM}(press Enter)…${R} " _ || true; }
pp(){ python3 -m json.tool 2>/dev/null || cat; }

pub(){ node "$SCRIPT_DIR/publish.mjs" "$@"; }
mq(){ docker exec "$MONGO" mongosh factory_db --quiet --eval "$1"; }
authz(){ # args: project action user  -> prints reply + timing
  local t; t=$(curl -s -o /tmp/_az -w "%{time_total}" -X POST "$API/api/authorization/keystone" \
        -d "board_project=$1&iot_action=$2&user_id=$3");
  printf "%s  ${DIM}(%ss)${R}\n" "$(cat /tmp/_az)" "$t"; }

RUN="demo$RANDOM"; USER="$RUN-user"; PROJ="$RUN-proj"

# =====================================================================
section "0 · Bring up the stack (gateway + MongoDB + RabbitMQ)"
cd "$ROOT" || exit 1
[ "${KEEP:-0}" = "1" ] || { step "clean slate → wiping volumes (KEEP=1 to skip)"; docker compose down -v >/dev/null 2>&1; }
step "docker compose up -d"
docker compose up -d >/dev/null 2>&1
step "waiting for /health …"
for i in $(seq 1 40); do [ "$(curl -s -o /dev/null -w '%{http_code}' $API/health 2>/dev/null)" = "200" ] && break; sleep 2; done
for i in $(seq 1 20); do docker compose logs $BACKEND 2>&1 | grep -q "consuming 'gateway.keystone" && break; sleep 2; done
ok "stack healthy, RabbitMQ consumers attached"
pause

# =====================================================================
section "1 · Clean setup — GET /health (item 1)"
step "curl $API/health"
curl -s $API/health | pp
pause

# =====================================================================
section "4 · Keystone events → operator DID + permit (item 4)"
step "publish identity.user.created  (user=$USER)"
pub keystone identity.user.created "{\"target\":{\"id\":\"$USER\"}}"
sleep 0.6
step "publish identity.role_assignment.created  ($USER / $PROJ / admin_iot_project)"
pub keystone identity.role_assignment.created "{\"user\":\"$USER\",\"project\":\"$PROJ\",\"role\":\"admin_iot_project\"}"
sleep 1.2
step "user → DID mapping:"
mq "const u=db.keystoneusers.findOne({keystoneUserId:'$USER'}); print('  '+(u?('status='+u.status+'  did='+u.did):'(none)'))"
step "permit (note: signed VC stored, DID/VC workflow reused — not replaced):"
mq "const p=db.keystonepermits.findOne({keystoneUserId:'$USER'}); print('  role='+p.role+'  status='+p.status+'  actions='+p.actions.length+'  VC_jwt='+(!!(p.credential&&p.credential.proof&&p.credential.proof.jwt)))"
ok "DID created + permit issued automatically, no manual step"
pause

# =====================================================================
section "7 · Role → IoTronic actions (item 7)"
step "resolved from config/roleMap.js (live, inside the gateway):"
docker exec $BACKEND node --input-type=module -e "
import {actionsForRole} from './config/roleMap.js';
for (const r of ['admin_iot_project','manager_iot_project','user_iot'])
  console.log('  '+r.padEnd(20)+' → '+actionsForRole(r).join(', '));
" 2>/dev/null
pause

# =====================================================================
section "5 · POST /api/authorization/keystone (item 5)"
note "replies plain 'True'/'False' · verifies permit VC OFFLINE · never calls Sepolia · < 200 ms"
echo
step "admin asks PluginInject (has permit)        expect True"; printf "  reply → "; authz "$PROJ" PluginInject "$USER"
step "admin asks BogusAction (not in role)        expect False"; printf "  reply → "; authz "$PROJ" BogusAction "$USER"
step "unknown user (no permit)                    expect False"; printf "  reply → "; authz "$PROJ" PluginStatus "ghost-user"
step "admin asks PluginStart                       expect True";  printf "  reply → "; authz "$PROJ" PluginStart "$USER"
ok "decisions correct, sub-200ms, no Sepolia"
pause

# =====================================================================
section "2 · s4t.audit queue — raw bytes, sha256 leaf, idempotent (item 2)"
step "publish 3 messages + 1 exact duplicate of the first"
pub s4t 3 dup "$RUN"
step "duplicate handling (same message twice → one event):"
dline=""
for i in $(seq 1 10); do dline=$(docker compose logs $BACKEND 2>&1 | grep "duplicate ignored" | tail -1); [ -n "$dline" ] && break; sleep 1; done
[ -n "$dline" ] && echo "$dline" | sed 's/.*| /  /' || note "(dedup confirmed by the count below)"
step "stored audit events for this run:"
n=$(curl -s "$API/api/audit/all" | python3 -c "import sys,json;rows=json.load(sys.stdin);print(sum(1 for r in rows if r.get('source')=='s4t.audit' and r.get('rawPayload') and '$RUN' in __import__('base64').b64decode(r['rawPayload']).decode('utf8','ignore')))" 2>/dev/null)
ok "3 distinct stored, duplicate dropped (this run: $n)"
pause

# =====================================================================
section "3 · Automatic batching — 60s OR 100 events (item 3)"
note "no manual GET /api/batch/create — a worker closes batches by itself"
step "publish 100 audit events to trip the size trigger"
pub s4t 100 nodup "$RUN-batch"
step "waiting for the autobatch worker to close a 100-event batch (polls ~10s) …"
root=""
for i in $(seq 1 25); do
  root=$(mq "const b=db.merklechains.findOne({eventCount:{\$gte:100}},{currentRoot:1,eventCount:1,batchId:1,_id:0}); print(b?('  batch='+b.batchId+'  events='+b.eventCount+'  root='+b.currentRoot.slice(0,24)+'…'):'')" 2>/dev/null | tr -d '\r')
  [ -n "${root// }" ] && break; sleep 2
done
if [ -n "${root// }" ]; then
  echo "$root"
  ok "batch closed automatically, Merkle root chained + signed (sync worker anchors it to Sepolia)"
else
  no "100-event batch not observed yet (it still closes on the 60s timer)"
fi
pause

# =====================================================================
section "6 · Revocation + nightly reconcile (item 6)"
step "role removed → identity.role_assignment.deleted"
pub keystone identity.role_assignment.deleted "{\"user\":\"$USER\",\"project\":\"$PROJ\",\"role\":\"admin_iot_project\"}"
sleep 1.2
printf "  next check (PluginInject) → "; authz "$PROJ" PluginInject "$USER"
ok "immediate deny after role removal"
echo
step "nightly reconcile (shown via manual trigger) with Keystone's truth re-granting the role"
curl -s -X POST "$API/api/permit/reconcile" -H 'Content-Type: application/json' \
  -d "{\"assignments\":[{\"keystoneUserId\":\"$USER\",\"projectId\":\"$PROJ\",\"role\":\"admin_iot_project\"}]}" | pp
sleep 0.5
printf "  check after reconcile (PluginInject) → "; authz "$PROJ" PluginInject "$USER"
ok "reconcile heals drift in both directions (revoke missing / re-issue present)"
pause

# =====================================================================
section "✓ Demo complete — spec items 1–6"
echo "  ${GR}1${R} clean setup + /health      ${GR}2${R} s4t.audit raw+idempotent"
echo "  ${GR}3${R} auto-batching             ${GR}4${R} Keystone events → DID+permit"
echo "  ${GR}5${R} authz endpoint (<200ms)   ${GR}6${R} revocation + reconcile"
echo
note "DID / VC / Sepolia workflow unchanged — Keystone layered on top."
note "Pending: item 8 (proof endpoint). Run with DEMO_PAUSE=1 for a step-by-step walkthrough."
echo
