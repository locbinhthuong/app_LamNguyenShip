#!/usr/bin/env bash
# Backend only. No web/native builds; default is read-only database preview.
set -euo pipefail
repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_dir"
mode="${1:---check}"
if [[ "$#" -gt 1 || ( "$mode" != '--check' && "$mode" != '--apply' ) ]]; then
  echo 'Usage: bash scripts/update-driver-tier.sh [--check|--apply]' >&2
  exit 1
fi
for file in backend/utils/weekHelper.js backend/controllers/driverController.js backend/scripts/repair-driver-week.cjs; do
  node --check "$file"
done
if [[ "$mode" == '--check' ]]; then
  node backend/scripts/repair-driver-week.cjs
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'Khong tim thay PM2. Chua thay doi database.' >&2; exit 1; }
backend_ids="$(pm2 jlist | node -e '
  const fs=require("node:fs"),path=require("node:path");
  const target=path.resolve(process.argv[1],"backend/server.js");
  const apps=JSON.parse(fs.readFileSync(0,"utf8"));
  const matches=apps.filter(app=>path.resolve(app.pm2_env?.pm_exec_path||"")===target);
  if(!matches.length){console.error("Khong tim thay PM2 chay dung backend/server.js. Chua thay doi database.");process.exit(1);}
  console.log(matches.map(app=>app.pm_id).join(" "));
' "$repo_dir")"
# Capture the original rank state before startup's automatic synchronization.
node backend/scripts/repair-driver-week.cjs --snapshot
read -r -a process_ids <<< "$backend_ids"
for process_id in "${process_ids[@]}"; do
  pm2 restart "$process_id"
done
node backend/scripts/repair-driver-week.cjs --apply
node backend/scripts/repair-driver-week.cjs
echo 'Da cap nhat backend va doi chieu diem. Neu co review/concurrent, xem bao cao; khong sua cong no cu.'
echo 'Mo lai trang cap bac tai xe de lay diem moi. Khong can build Android/iOS.'
