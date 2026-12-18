#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${CODESPACE_NAME:-}" ]]; then
  echo "CODESPACE_NAME is required to build the Codespaces app origin." >&2
  exit 1
fi

export APP_ORIGIN="https://${CODESPACE_NAME}-3000.app.github.dev"
exec npm run dev -- --hostname 0.0.0.0
