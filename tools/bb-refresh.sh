#!/bin/bash
set -euo pipefail
feeds=$(mktemp -d)
trap 'rm -rf "$feeds"' EXIT
fetch() {
  curl -fsSL --proto '=https' --max-time 120 --max-filesize 67108864 --retry 2 "$2" -o "$feeds/$1.tmp" &&
    mv "$feeds/$1.tmp" "$feeds/$1"
}
raw=https://raw.githubusercontent.com/D3ATHLY/blackbox
fetch blackbox.zip https://codeload.github.com/D3ATHLY/blackbox/zip/refs/heads/main
fetch delta.json "$raw/catalog/catalog-update.json"
fetch live.json https://ps5.blackboxps.workers.dev/api/catalog || echo "Live unavailable"
fetch backup.json "$raw/catalog-backup/catalog-backup.json" || echo "Backup unavailable"
python3 tools/bb-catalog.py "$feeds/blackbox.zip" "$feeds" "$1" --install
node --test app/state/bb-sync.test.mjs app/ui/cover-loader.test.mjs app/state/catalog-reader.test.mjs
if [ -f "$feeds/live.json" ] && node -e 'const g=require(process.argv[1]);process.exit(g.games?.length===g.count && g.count>=1500?0:1)' "$feeds/live.json"; then
  node tools/bb-audit.mjs "$feeds/live.json"
else
  node tools/bb-audit.mjs "$feeds/backup.json"
fi
