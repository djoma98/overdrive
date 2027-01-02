#!/bin/bash
set -euo pipefail
out=$1
if bash tools/bb-refresh.sh "$out"; then exit 0; else rc=$?; fi
# Never mask a compiler, validation or test failure.
if [[ $rc != 22 ]]; then exit "$rc"; fi
echo "::warning::Catalog HTTP error. Checking the last published snapshot from this fork."
git fetch --no-tags --depth=1 origin refs/heads/bb-catalog
ref=$(git rev-parse FETCH_HEAD)
python3 tools/restore-snapshot.py "$ref"
node --test app/state/bb-sync.test.mjs app/ui/cover-loader.test.mjs app/state/catalog-reader.test.mjs
node tools/bb-audit.mjs
