#!/usr/bin/env bash
# Build the combined page, run Playwright gate, push to GitHub Pages, verify live.
set -euo pipefail
cd "$(dirname "$0")"
PAGES_URL="https://maoralfi-cpu.github.io/reno-3d"
python3 build_html.py
/home/box/factory/tools/.venv/bin/python test_page.py "file://$PWD/index.html" "$PWD/shots" || { echo "בדיקה נכשלה – לא נפרס"; exit 1; }
VER=$(python3 -c "import json;print(json.load(open('room_spec.json'))['version'])")
git add -A
git -c user.name="maoralfi-cpu" -c user.email="maoralfi-cpu@users.noreply.github.com" commit -qm "פריסה v${VER}" || true
git push -q origin HEAD:main
echo "ממתין ל-Pages..."
for i in $(seq 1 60); do
  if [[ "$(curl -s "$PAGES_URL/?t=$(date +%s)")" == *"v${VER}</div>"* ]]; then echo "Pages מעודכן"; break; fi; sleep 5
done
printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' "$PAGES_URL/")" "$PAGES_URL/"
/home/box/factory/tools/.venv/bin/python test_page.py "$PAGES_URL/" "$PWD/shots"
