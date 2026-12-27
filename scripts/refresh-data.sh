#!/usr/bin/env bash
# Re-download the official Canadian sanctions XML lists and rebuild data/sanctions.sqlite.
#   scripts/refresh-data.sh              # rebuild from cached XML when present
#   scripts/refresh-data.sh --download   # force a fresh download, then rebuild
set -euo pipefail
cd "$(dirname "$0")/.."
DL=""
for arg in "$@"; do
  if [[ "$arg" == "--download" ]]; then DL="--download"; fi
done
python3 scripts/build_data.py $DL
python3 - << 'PY'
import sqlite3
con = sqlite3.connect("data/sanctions.sqlite")
cur = con.cursor()
total = cur.execute("SELECT COUNT(*) FROM entries").fetchone()[0]
sema = cur.execute("SELECT COUNT(*) FROM entries WHERE list_source='sema'").fetchone()[0]
psc = cur.execute("SELECT COUNT(*) FROM entries WHERE list_source='psc'").fetchone()[0]
names = cur.execute("SELECT COUNT(*) FROM names").fetchone()[0]
print(f"Verified index: {total} entries ({sema} SEMA, {psc} Public Safety), {names} searchable names.")
con.close()
PY
