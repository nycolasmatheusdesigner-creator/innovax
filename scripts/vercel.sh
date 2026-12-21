#!/usr/bin/env bash
# Roda o Vercel CLI com o VERCEL_TOKEN do .env.local (o token nunca é impresso).
# Uso: bash scripts/vercel.sh whoami
set -euo pipefail
cd "$(dirname "$0")/.."
token=$(grep -E '^VERCEL_TOKEN=' .env.local | head -1 | cut -d= -f2- | tr -d '\r"'"'" || true)
if [ -z "$token" ]; then
  echo "VERCEL_TOKEN não encontrado no .env.local" >&2
  exit 1
fi
VERCEL_TOKEN="$token" exec vercel "$@"
