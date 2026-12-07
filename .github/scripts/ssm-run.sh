#!/usr/bin/env bash
#
# Run one shell command on the API instance through SSM, print its output, and
# exit non-zero if the command failed. Used by the deploy workflow.
#
#   ssm-run.sh <instance-id> <command> [comment]

set -euo pipefail

INSTANCE_ID="$1"
COMMAND="$2"
COMMENT="${3:-github-actions}"

COMMAND_ID=$(aws ssm send-command \
  --instance-ids "$INSTANCE_ID" \
  --document-name AWS-RunShellScript \
  --comment "$COMMENT" \
  --parameters commands="$COMMAND" \
  --query Command.CommandId --output text)

echo "SSM command: $COMMAND_ID"

# The invocation is not queryable the instant send-command returns.
sleep 5
# Tolerate the waiter's own failure so the command output below is always printed.
aws ssm wait command-executed \
  --command-id "$COMMAND_ID" \
  --instance-id "$INSTANCE_ID" || true

invocation() {
  aws ssm get-command-invocation \
    --command-id "$COMMAND_ID" \
    --instance-id "$INSTANCE_ID" \
    --query "$1" --output text
}

STATUS=$(invocation Status)

echo "--- stdout ---"
invocation StandardOutputContent
STDERR=$(invocation StandardErrorContent)
if [ -n "$STDERR" ] && [ "$STDERR" != "None" ]; then
  echo "--- stderr ---"
  echo "$STDERR"
fi

echo "--- status: $STATUS ---"
[ "$STATUS" = "Success" ] || exit 1
