#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
app_dir="$(dirname "$script_dir")"
cd "$app_dir"

if [[ ! -x node_modules/.bin/tsx ]]; then
  printf 'Dependency project belum terpasang. Jalankan npm ci terlebih dahulu.\n' >&2
  exit 1
fi

npm run db:create-admin
