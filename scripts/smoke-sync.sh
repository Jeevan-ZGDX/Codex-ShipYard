#!/usr/bin/env bash
set -euo pipefail

api_url="${1:?Usage: scripts/smoke-sync.sh https://api.example.com demo-token}"
token="${2:?Usage: scripts/smoke-sync.sh https://api.example.com demo-token}"
api_url="${api_url%/}"

health="$(curl --fail --silent --show-error "$api_url/health")"
case "$health" in
  *'"status":"ok"'*) ;;
  *) echo "Health check failed: $health" >&2; exit 1 ;;
esac

login="$(curl --fail --silent --show-error -X POST "$api_url/api/v1/auth/demo-login")"
case "$login" in
  *'"access_token"'*) ;;
  *) echo "Demo login failed: $login" >&2; exit 1 ;;
esac

customer_id="$(python3 -c 'import uuid; print(uuid.uuid4())')"
event_id="$(python3 -c 'import uuid; print(uuid.uuid4())')"
payload="$(cat <<JSON
{"customers":[{"id":"$customer_id","store_id":"11111111-1111-4111-8111-111111111111","name":"Render smoke customer","phone":"+919999999999"}],"customer_archives":[],"events":[{"id":"$event_id","store_id":"11111111-1111-4111-8111-111111111111","customer_id":"$customer_id","type":"CREDIT","amount_minor":12500,"note":"sync smoke test","occurred_at":"$(date -u +%Y-%m-%dT%H:%M:%SZ)","device_id":"55555555-5555-4555-8555-555555555555"}]}
JSON
)"

push="$(curl --fail --silent --show-error -X POST "$api_url/api/v1/sync/push" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data "$payload")"
case "$push" in
  *"$customer_id"*'"accepted"'*"$event_id"*'"accepted"'*) ;;
  *) echo "Push did not accept both records: $push" >&2; exit 1 ;;
esac

pull="$(curl --fail --silent --show-error "$api_url/api/v1/sync/pull?after_seq=0" -H "Authorization: Bearer $token")"
case "$pull" in
  *"$event_id"*) ;;
  *) echo "Pull did not return the event: $pull" >&2; exit 1 ;;
esac

echo "Render sync smoke test passed for customer $customer_id and event $event_id"
