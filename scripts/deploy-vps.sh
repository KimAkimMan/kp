#!/usr/bin/env bash
set -Eeuo pipefail

app_dir="${1:?Usage: deploy-vps.sh /absolute/path/to/app}"
if [[ "$app_dir" != /* || "$app_dir" == *".."* ]]; then
  printf 'Deployment path must be a safe absolute path.\n' >&2
  exit 1
fi

cd "$app_dir"

if [[ "$(git branch --show-current)" != "main" ]]; then
  printf 'Deployment checkout must be on the main branch.\n' >&2
  exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  printf 'Deployment checkout has local tracked or untracked changes; refusing to overwrite them.\n' >&2
  exit 1
fi

git pull --ff-only origin main
npm ci
npm run build
npx prisma migrate deploy

if pm2 describe kp-app >/dev/null 2>&1; then
  pm2 restart kp-app --update-env
else
  pm2 start npm --name kp-app -- start
fi
pm2 save

for attempt in $(seq 1 30); do
  if curl --fail --silent --show-error --max-time 5 \
    http://127.0.0.1:3000/api/ready >/dev/null; then
    printf 'Deployment is healthy.\n'
    exit 0
  fi
  sleep 2
done

printf 'Application did not become ready; inspect PM2 logs with: pm2 logs kp-app\n' >&2
exit 1
