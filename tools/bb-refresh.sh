#!/bin/bash
set -euo pipefail
feeds=$(mktemp -d)
trap 'rm -rf "$feeds"' EXIT
fetch() {
  local code
  echo "Fetching $1 from $2"
  if code=$(curl --proto '=https' --connect-timeout 12 --max-time 100 --max-filesize 67108864 --retry 2 -fsSL -w '%{http_code}' "$2" -o "$feeds/$1.tmp"); then
    mv "$feeds/$1.tmp" "$feeds/$1" || exit 1
    echo "$1 HTTP $code"
    return 0
  fi
  echo "::warning::$1 failed HTTP $code at $2"
  return 1
}
raw=https://raw.githubusercontent.com/D3ATHLY/blackbox
fetch blackbox.zip https://codeload.github.com/D3ATHLY/blackbox/zip/refs/heads/main ||
  fetch blackbox.zip https://api.github.com/repos/D3ATHLY/blackbox/zipball || :
fetch delta.json "$raw/catalog/catalog-update.json" ||
  fetch delta.json https://cdn.jsdelivr.net/gh/D3ATHLY/blackbox@catalog/catalog-update.json || :
fetch live.json https://ps5.blackboxps.workers.dev/api/catalog || :
fetch backup.json "$raw/catalog-backup/catalog-backup.json" ||
  fetch backup.json https://cdn.jsdelivr.net/gh/D3ATHLY/blackbox@catalog-backup/catalog-backup.json ||
  fetch overrides.json https://ps5.blackboxps.workers.dev/api/overrides || :
python3 tools/bb-inputs.py "$feeds"
python3 tools/bb-catalog.py "$feeds/blackbox.zip" "$feeds" "$1" --install
node --test app/state/bb-sync.test.mjs app/ui/cover-loader.test.mjs app/state/catalog-reader.test.mjs
if [ -f "$feeds/live.json" ] && node -e 'const g=require(process.argv[1]);process.exit(g.games?.length===g.count && g.count>=1500?0:1)' "$feeds/live.json"; then
  node tools/bb-audit.mjs "$feeds/live.json"
else
  node tools/bb-audit.mjs "$feeds/backup.json"
fi
