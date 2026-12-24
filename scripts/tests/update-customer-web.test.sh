#!/usr/bin/env bash
set -euo pipefail
source_script="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)/update-customer-web.sh"
deployment_args=()
apps=(frontend)
if [[ "${1:-}" == --with-benefits ]]; then
  deployment_args+=(--with-benefits)
  apps+=(admin-app driver-app)
fi
export QA_BENEFITS="${1:-}"
test_root="$(mktemp -d)"
trap 'rm -rf -- "$test_root"' EXIT
mkdir -p "$test_root/bin"

cat > "$test_root/bin/pm2" <<'STUB'
#!/usr/bin/env bash
echo "pm2 $*" >> "$QA_LOG"
if [[ "$1" == jlist ]]; then
  node -e 'const path = require("node:path"); console.log(JSON.stringify(process.env.QA_CASE === "no-backend" ? [] : [{pm_id:7,pm2_env:{pm_exec_path:path.resolve("backend/server.js")}},{pm_id:8,pm2_env:{pm_exec_path:path.resolve("other/server.js")}}]));'
fi
STUB
cat > "$test_root/bin/npm" <<'STUB'
#!/usr/bin/env bash
echo "npm $*" >> "$QA_LOG"
if [[ "$*" == *' run build'* ]]; then
  if [[ "$QA_CASE" == build-failure ]]; then
    if [[ -z "$QA_BENEFITS" || "$*" == *'admin-app run build'* ]]; then exit 1; fi
  fi
  while [[ "$1" != --outDir ]]; do shift; done
  output="$2"
  mkdir -p "$output/assets"
  echo new-html > "$output/index.html"
  echo new-asset > "$output/assets/new.js"
  echo hidden-resource > "$output/.test-resource"
fi
if [[ "$QA_CASE" == install-failure && "$*" == *'backend ci'* ]]; then exit 1; fi
exit 0
STUB
cat > "$test_root/bin/curl" <<'STUB'
#!/usr/bin/env bash
echo "curl $*" >> "$QA_LOG"
[[ "$QA_CASE" == health-failure ]] && exit 1
echo '{"success":true}'
STUB
chmod +x "$test_root/bin/pm2" "$test_root/bin/npm" "$test_root/bin/curl"
export PATH="$test_root/bin:$PATH"

for QA_CASE in success no-backend build-failure install-failure health-failure; do
  export QA_CASE
  fixture="$test_root/$QA_CASE"
  mkdir -p "$fixture/scripts" "$fixture/backend" "$fixture/frontend/dist/assets"
  cp -- "$source_script" "$fixture/scripts/update-customer-web.sh"
  for app in "${apps[@]}"; do
    mkdir -p "$fixture/$app/dist/assets"
    echo old-html > "$fixture/$app/dist/index.html"
    echo old-asset > "$fixture/$app/dist/assets/old.js"
  done
  export QA_LOG="$fixture/commands.log"
  if bash "$fixture/scripts/update-customer-web.sh" "${deployment_args[@]}" > "$fixture/output.log" 2>&1; then
    [[ "$QA_CASE" == success ]]
    [[ "$(cat "$fixture/frontend/dist/index.html")" == new-html ]]
    [[ -s "$fixture/frontend/dist/assets/new.js" && -s "$fixture/frontend/dist/assets/old.js" && -s "$fixture/frontend/dist/.test-resource" ]]
    backups=("$fixture"/frontend/dist-backup-*)
    [[ "$(cat "${backups[0]}/index.html")" == old-html ]]
    for app in "${apps[@]}"; do
      [[ "$(cat "$fixture/$app/dist/index.html")" == new-html ]]
      [[ -s "$fixture/$app/dist/assets/old.js" && -s "$fixture/$app/dist/assets/new.js" ]]
    done
    grep -q '^pm2 restart 7$' "$QA_LOG"
    ! grep -q '^pm2 restart 8$' "$QA_LOG"
  else
    [[ "$QA_CASE" != success ]] || { cat "$fixture/output.log"; exit 1; }
    [[ "$(cat "$fixture/frontend/dist/index.html")" == old-html ]]
    for app in "${apps[@]}"; do
      [[ "$(cat "$fixture/$app/dist/index.html")" == old-html ]]
      [[ ! -e "$fixture/$app/dist/assets/new.js" ]]
    done
    if [[ "$QA_CASE" != health-failure ]]; then ! grep -q '^pm2 restart' "$QA_LOG"; fi
    if [[ "$QA_CASE" == no-backend ]]; then ! grep -q '^npm ' "$QA_LOG"; fi
  fi
  for app in "${apps[@]}"; do
    [[ -z "$(find "$fixture/$app" -maxdepth 1 -name 'dist-web-build.*' -print -quit)" ]]
  done
  echo "$QA_CASE PASS"
done
