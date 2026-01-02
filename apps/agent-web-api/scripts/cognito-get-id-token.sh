#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage:
  scripts/cognito-get-id-token.sh --username <email> --client-id <app_client_id> [--region us-east-2] [--profile <aws_profile>] [--print-sub]

Notes:
  - Prompts for the user's password (silent).
  - Avoids putting the password on the process command line by using --cli-input-json file://<tmp>.
  - Prints the Cognito IdToken (JWT) to stdout.
USAGE
}

USERNAME=""
CLIENT_ID=""
AWS_REGION="us-east-2"
AWS_PROFILE=""
PRINT_SUB="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --username)
      USERNAME="${2:-}"; shift 2 ;;
    --client-id)
      CLIENT_ID="${2:-}"; shift 2 ;;
    --region)
      AWS_REGION="${2:-}"; shift 2 ;;
    --profile)
      AWS_PROFILE="${2:-}"; shift 2 ;;
    --print-sub)
      PRINT_SUB="true"; shift 1 ;;
    -h|--help)
      usage; exit 0 ;;
    *)
      echo "Unknown arg: $1" >&2
      usage
      exit 2 ;;
  esac
done

if [[ -z "$USERNAME" || -z "$CLIENT_ID" ]]; then
  usage
  exit 2
fi

if [[ -n "$AWS_PROFILE" ]]; then
  export AWS_PROFILE
fi

# If the caller has AWS_PROFILE set to an empty string, AWS CLI treats it as a
# profile name of "" and fails with: "The config profile () could not be found".
if [[ "${AWS_PROFILE-__unset__}" != "__unset__" && -z "${AWS_PROFILE}" ]]; then
  unset AWS_PROFILE
fi
if [[ "${AWS_DEFAULT_PROFILE-__unset__}" != "__unset__" && -z "${AWS_DEFAULT_PROFILE}" ]]; then
  unset AWS_DEFAULT_PROFILE
fi

read -r -s -p "Cognito password for ${USERNAME}: " PASSWORD
echo >&2

tmp="$(mktemp)"
cleanup() {
  rm -f "$tmp"
}
trap cleanup EXIT

chmod 600 "$tmp"

CLIENT_ID="$CLIENT_ID" USERNAME="$USERNAME" PASSWORD="$PASSWORD" python3 - <<'PY' >"$tmp"
import json
import os

print(
  json.dumps(
    {
      "AuthFlow": "USER_PASSWORD_AUTH",
      "ClientId": os.environ["CLIENT_ID"],
      "AuthParameters": {
        "USERNAME": os.environ["USERNAME"],
        "PASSWORD": os.environ["PASSWORD"],
      },
    }
  )
)
PY

aws_err="$(mktemp)"
cleanup_aws_err() { rm -f "$aws_err"; }
trap cleanup_aws_err EXIT

set +e
RESP_JSON="$(
  AWS_PAGER="" aws cognito-idp initiate-auth \
    --no-cli-pager \
    --region "$AWS_REGION" \
    --cli-input-json "file://${tmp}" \
    --output json \
    2>"$aws_err"
)"
aws_status=$?
set -e

if [[ $aws_status -ne 0 ]]; then
  echo "aws cognito-idp initiate-auth failed (exit $aws_status):" >&2
  cat "$aws_err" >&2
  exit "$aws_status"
fi

if [[ -z "${RESP_JSON}" ]]; then
  echo "aws cognito-idp initiate-auth returned empty output; this usually indicates a CLI error." >&2
  if [[ -s "$aws_err" ]]; then
    cat "$aws_err" >&2
  fi
  exit 1
fi

first_non_ws="$(
  python3 - <<'PY'
import sys
s = sys.stdin.read()
for ch in s:
  if not ch.isspace():
    print(ch)
    sys.exit(0)
print("")
PY
  <<<"$RESP_JSON"
)"

if [[ "$first_non_ws" != "{" && "$first_non_ws" != "[" ]]; then
  echo "aws cognito-idp initiate-auth returned non-JSON output on stdout (first char: ${first_non_ws:-<empty>}):" >&2
  printf '%s\n' "$RESP_JSON" >&2
  if [[ -s "$aws_err" ]]; then
    echo "--- stderr ---" >&2
    cat "$aws_err" >&2
  fi
  exit 1
fi

ID_TOKEN="$(
  python3 - <<'PY'
import json, sys
raw = sys.stdin.read()
try:
  resp = json.loads(raw)
except Exception as e:
  print("Failed to parse JSON response from aws cognito-idp initiate-auth:", e, file=sys.stderr)
  print("First 200 chars of stdout:", raw[:200], file=sys.stderr)
  sys.exit(2)
auth = resp.get("AuthenticationResult") or {}
tok = auth.get("IdToken")
if isinstance(tok, str) and tok:
  print(tok)
PY
  <<<"$RESP_JSON"
)"

if [[ -n "$ID_TOKEN" ]]; then
  printf '%s\n' "$ID_TOKEN"
else
  python3 - <<'PY' >&2
import json, sys
raw = sys.stdin.read()
try:
  resp = json.loads(raw)
except Exception as e:
  print("Failed to parse JSON response from aws cognito-idp initiate-auth:", e, file=sys.stderr)
  print("First 200 chars of stdout:", raw[:200], file=sys.stderr)
  sys.exit(2)
challenge = resp.get("ChallengeName")
if challenge:
  # Common values: NEW_PASSWORD_REQUIRED, SMS_MFA, SOFTWARE_TOKEN_MFA, MFA_SETUP
  print(f"Cognito returned a challenge instead of an IdToken: {challenge}")
  params = resp.get("ChallengeParameters") or {}
  if params:
    print("ChallengeParameters keys:", ", ".join(sorted(params.keys())))
  print("Next step: you must complete the challenge via respond-to-auth-challenge (IdToken is not available yet).")
else:
  print("No IdToken in response and no ChallengeName. Response keys:", ", ".join(sorted(resp.keys())))
PY
  <<<"$RESP_JSON"
  exit 1
fi

if [[ "$PRINT_SUB" == "true" ]]; then
  ID_TOKEN="$ID_TOKEN" python3 - <<'PY' >&2
import base64, json, os, sys
t = os.environ.get("ID_TOKEN", "")
parts = t.split(".")
if len(parts) < 2:
  print("Could not decode JWT payload", file=sys.stderr)
  sys.exit(0)
payload = parts[1] + "=" * (-len(parts[1]) % 4)
data = json.loads(base64.urlsafe_b64decode(payload))
print("JWT sub:", data.get("sub"))
PY
fi
