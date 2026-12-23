#!/usr/bin/env bash
# Rebuild and verify both native playback projects from the staged animation files.
set -euo pipefail
cd "$(dirname "$0")"
export OPENBLAS_NUM_THREADS=1
python build_stage.py
report=$(godot --headless --path Godot -- --self-test)
printf '%s\n' "$report" | grep '^{' | python -m json.tool >godot-check.json
godot --headless --path Godot --quit-after 12
blender -b --factory-startup -t 3 --python-exit-code 1 -P import_duels.py
python - <<'PY'
import json
from pathlib import Path
for file in ['godot-check.json','blender-check.json']:
    r=json.loads(Path(file).read_text(encoding='utf8'))
    assert r['ok'] and len(r['clips'])==4, r
    print(f'{file} OK')
PY
