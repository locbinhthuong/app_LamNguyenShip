#!/usr/bin/env bash
# Run on the VPS after git pull; does not publish native apps or alter Nginx.
set -euo pipefail
repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_dir"

node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 18 || (major === 18 && minor < 17)) { console.error("Can Node.js >= 18.17 de xu ly anh."); process.exit(1); }'
if ! command -v pm2 >/dev/null 2>&1; then
  echo 'Khong tim thay PM2. Dung lai de tranh cap nhat web khi backend chua duoc khoi dong lai.' >&2
  echo 'Xem docs/ANH_XAC_NHAN_GIAO_HANG.md de cap nhat theo trinh quan ly dich vu dang dung.' >&2
  exit 1
fi

# Identify only this repository's backend, never restart unrelated applications.
backend_ids="$(pm2 jlist | node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const target = path.resolve(process.argv[1], "backend/server.js");
  const apps = JSON.parse(fs.readFileSync(0, "utf8"));
  const matches = apps.filter(app => path.resolve(app.pm2_env?.pm_exec_path || "") === target);
  if (!matches.length) { console.error("Khong tim thay backend/server.js cua repository nay trong PM2. Chua thay doi build."); process.exit(1); }
  console.log(matches.map(app => app.pm_id).join(" "));
' "$repo_dir")"

npm --prefix backend ci --omit=dev
for app in frontend admin-app driver-app; do
  npm --prefix "$app" ci --legacy-peer-deps
  npm --prefix "$app" run build
done

read -r -a process_ids <<< "$backend_ids"
for process_id in "${process_ids[@]}"; do
  pm2 restart "$process_id"
done
pm2 list
echo 'Da build 3 web app va restart backend. Kiem tra chup anh tren driver.aloshipp.com va Anh giao hang trong admin.'
echo 'Ban Android/iOS can build va cai ban 1.8.38 (128); lenh nay khong phat hanh ung dung di dong.'
