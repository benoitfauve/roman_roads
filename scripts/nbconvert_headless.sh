#!/usr/bin/env bash
#
# nbconvert_headless.sh: run notebooks without the Jupyter UI, through the uv environment.
#
# Usage:  scripts/nbconvert_headless.sh notebooks/phase1_02_golden_glow.ipynb [more.ipynb ...]
#
# Each notebook is executed in its own folder (so its relative data paths work) and written next to
# it as <name>.executed.ipynb plus an HTML export. The source notebook is left untouched.

set -euo pipefail

[[ $# -ge 1 ]] || { echo "Usage: $0 NOTEBOOK.ipynb [...]" >&2; exit 1; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

for nb in "$@"; do
  [[ -f "$nb" ]] || { echo "[FAIL] not found: $nb" >&2; exit 1; }
  name="$(basename "$nb" .ipynb)"
  echo "Executing $nb..."
  uv run --project "$ROOT" jupyter nbconvert --to notebook --execute "$nb" \
    --output "$name.executed.ipynb" --ExecutePreprocessor.timeout=900
  uv run --project "$ROOT" jupyter nbconvert --to html "$(dirname "$nb")/$name.executed.ipynb"
  echo "[OK] $(dirname "$nb")/$name.executed.ipynb and .html"
done
