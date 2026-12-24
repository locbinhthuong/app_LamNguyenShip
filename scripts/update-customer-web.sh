#!/usr/bin/env bash
# Run with bash, not source: an error stops this script, not the login shell.
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$repo_root"
for command in node npm pm2 curl; do
  command -v "$command" >/dev/null 2>&1 || { echo "Khong tim thay $command; chua cap nhat." >&2; exit 1; }
done

# Match the executable, never guess a PM2 name or restart unrelated apps.
backend_ids="$(pm2 jlist | node -e '
const path = require("node:path");
let input = "";
process.stdin.on("data", chunk => input += chunk);
process.stdin.on("end", () => {
  const target = path.resolve(process.cwd(), "backend/server.js");
  const matches = JSON.parse(input).filter(app => path.resolve(app.pm2_env?.pm_exec_path || "") === target);
  if (!matches.length) { console.error("Khong tim thay PM2 chay backend/server.js cua du an. Chua cai/build/restart. Gui ket qua pm2 list de kiem tra."); process.exit(1); }
  for (const app of matches) {
    if (!Number.isInteger(app.pm_id)) process.exit(1);
    console.log(app.pm_id);
  }
});
')"
[[ -n "$backend_ids" ]] || { echo 'Khong xac dinh duoc backend.' >&2; exit 1; }

build_dir="$(mktemp -d "$repo_root/frontend/dist-web-build.XXXXXX")"
cleanup() {
  case "$build_dir" in
    "$repo_root"/frontend/dist-web-build.*) rm -rf -- "$build_dir" ;;
  esac
}
trap cleanup EXIT

npm --prefix frontend ci --include=dev --legacy-peer-deps
npm --prefix frontend run build -- --outDir "$build_dir" --emptyOutDir
[[ -s "$build_dir/index.html" ]] || { echo 'Build thieu index.html; chua thay giao dien dang chay.' >&2; exit 1; }

web_dist="$repo_root/frontend/dist"
if [[ -d "$web_dist" ]]; then
  backup="$repo_root/frontend/dist-backup-$(date +%Y%m%d-%H%M%S)-$$"
  cp -a -- "$web_dist" "$backup"
  echo "Da sao luu giao dien: $backup"
fi

# Backend includes the notification API and the 72-hour cleanup jobs.
npm --prefix backend ci --omit=dev
while IFS= read -r process_id; do
  pm2 restart "$process_id"
done <<< "$backend_ids"
curl --fail --silent --show-error --retry 8 --retry-delay 2 --retry-connrefused \
  https://api.aloshipp.com/api/health
printf '\n'

# Publish resources first, HTML last. Retain old hashed assets for open tabs.
mkdir -p -- "$web_dist"
shopt -s dotglob nullglob
for entry in "$build_dir"/*; do
  [[ "$entry" == "$build_dir/index.html" ]] && continue
  cp -a -- "$entry" "$web_dist/"
done
cp -- "$build_dir/index.html" "$web_dist/index.html.new"
mv -f -- "$web_dist/index.html.new" "$web_dist/index.html"
echo 'Da cap nhat web khach hang/cua hang va backend. Khong build app native, admin hay driver.'
pm2 list
