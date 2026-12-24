#!/usr/bin/env bash
# Run from this checkout on the VPS. Does not change delivery enforcement or minVersion.
set -euo pipefail
repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_dir"
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 18 || (major === 18 && minor < 17)) { console.error("Can Node.js >= 18.17"); process.exit(1); }'
command -v pm2 >/dev/null 2>&1 || { echo 'Khong tim thay PM2; chua cap nhat.' >&2; exit 1; }
backend_ids="$(pm2 jlist | node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const target = path.resolve(process.argv[1], "backend/server.js");
  const apps = JSON.parse(fs.readFileSync(0, "utf8"));
  const matches = apps.filter(app => path.resolve(app.pm2_env?.pm_exec_path || "") === target);
  if (!matches.length) { console.error("Khong tim thay backend/server.js cua du an trong PM2."); process.exit(1); }
  console.log(matches.map(app => app.pm_id).join(" "));
' "$repo_dir")"
npm --prefix backend ci --omit=dev
for app in admin-app driver-app; do
  npm --prefix "$app" ci --legacy-peer-deps
  npm --prefix "$app" run build
done
read -r -a process_ids <<< "$backend_ids"
for process_id in "${process_ids[@]}"; do
  pm2 restart "$process_id"
done
pm2 list
echo 'Da cap nhat backend, admin va web driver. Tai lai admin de xem Anh bao mua.'
echo 'Kiem tra /api/health va cai TestFlight 1.8.39. Khong thay doi DELIVERY_PROOF_REQUIRED hay minVersion.'
