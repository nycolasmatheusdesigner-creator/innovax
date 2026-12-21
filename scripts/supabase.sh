#!/usr/bin/env bash
# Roda o Supabase CLI com o token da conta do Sistema Innovax guardado no .env.local
# (não depende do login compartilhado do Windows). O token nunca é impresso.
# Uso: bash scripts/supabase.sh projects list
set -euo pipefail
cd "$(dirname "$0")/.."
token=$(grep -E '^SUPABASE_ACCESS_TOKEN=' .env.local | head -1 | cut -d= -f2- | tr -d '\r"'"'" || true)
if [ -z "$token" ]; then
  echo "SUPABASE_ACCESS_TOKEN não encontrado no .env.local" >&2
  exit 1
fi
SUPABASE_ACCESS_TOKEN="$token" exec npx supabase "$@"
