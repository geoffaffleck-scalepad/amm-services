#!/bin/bash
# Manual test script for the heartbeat endpoint.
# Requires docker compose services to be running.
#
# Usage:
#   ./scripts/test_heartbeat.sh
#
# Prerequisites:
#   docker compose up -d

set -e

API_URL="${API_URL:-http://localhost:8080}"
DB_CONTAINER="${DB_CONTAINER:-agent-api-db}"

echo "=== Step 1: Apply heartbeat migration ==="
docker exec -i $DB_CONTAINER psql -U agent_app -d agent_usage < db/migrations/0009_heartbeats.sql 2>/dev/null || true

echo ""
echo "=== Step 2: Create test enrollment token ==="
docker exec -i $DB_CONTAINER psql -U agent_app -d agent_usage <<EOF
INSERT INTO enrollment_tokens (id, tenant_id, partner_id, token_hash, status)
VALUES ('et_heartbeat_test', 'tenant_hb_test', 'partner_hb_test', 
        encode(sha256('heartbeat_test_enrollment_token'::bytea), 'hex'), 'active')
ON CONFLICT (id) DO NOTHING;
EOF

echo ""
echo "=== Step 3: Register a test device ==="
REGISTER_RESPONSE=$(curl -s -X POST "$API_URL/v1/devices/register" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer heartbeat_test_enrollment_token" \
  -d '{
    "agent_version": "1.0.0",
    "os": "darwin",
    "os_version": "14.0"
  }')

echo "Register response: $REGISTER_RESPONSE"

# Extract device_id and device_token from response
DEVICE_ID=$(echo "$REGISTER_RESPONSE" | python3 -c "import sys, json; print(json.load(sys.stdin)['device_id'])")
DEVICE_TOKEN=$(echo "$REGISTER_RESPONSE" | python3 -c "import sys, json; print(json.load(sys.stdin)['device_token'])")

echo ""
echo "Device ID: $DEVICE_ID"
echo "Device Token: $DEVICE_TOKEN"

echo ""
echo "=== Step 4: Send a heartbeat ==="
HEARTBEAT_RESPONSE=$(curl -s -X POST "$API_URL/v1/heartbeat" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DEVICE_TOKEN" \
  -d "{
    \"generated_at_utc\": \"$(date -u +%Y-%m-%dT%H:%M:%S.000000000Z)\",
    \"device_id\": \"$DEVICE_ID\",
    \"agent_version\": \"1.0.0\",
    \"user_identity\": {
      \"user_key\": \"501\",
      \"username\": \"testuser\",
      \"join_type\": \"mdm_enrolled\"
    }
  }")

echo "Heartbeat response: $HEARTBEAT_RESPONSE"

echo ""
echo "=== Step 5: Verify heartbeat was stored ==="
docker exec -it $DB_CONTAINER psql -U agent_app -d agent_usage \
  -c "SELECT id, device_id, agent_version, username, generated_at_utc, received_at_utc FROM heartbeats ORDER BY id DESC LIMIT 5;"

echo ""
echo "=== Step 6: Verify device last_seen_at_utc was updated ==="
docker exec -it $DB_CONTAINER psql -U agent_app -d agent_usage \
  -c "SELECT id, agent_version, last_seen_at_utc FROM devices WHERE id = '$DEVICE_ID';"

echo ""
echo "=== Done! ==="
