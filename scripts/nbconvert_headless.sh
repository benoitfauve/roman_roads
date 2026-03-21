#!/usr/bin/env bash
#
# nbconvert_headless.sh — run and convert a notebook without launching the UI
#
# This script executes the roman_roads notebook in a headless manner.  It
# produces an executed notebook (`roman_roads_executed.ipynb`) and an
# HTML export for easy viewing (`roman_roads_executed.html`).  It assumes
# that Jupyter is available in the active environment.

set -euo pipefail

NOTEBOOK="roman_roads.ipynb"
EXECUTED="roman_roads_executed.ipynb"
HTML="roman_roads_executed.html"

if [ ! -f "$NOTEBOOK" ]; then
  echo "Error: Notebook '$NOTEBOOK' not found in the current directory." >&2
  exit 1
fi

echo "Executing the notebook..."
jupyter nbconvert --to notebook --execute "$NOTEBOOK" --output "$EXECUTED" --ExecutePreprocessor.timeout=600

echo "Converting to HTML..."
jupyter nbconvert --to html "$EXECUTED" --output "$HTML"

echo "Finished. Executed notebook: $EXECUTED, HTML: $HTML"
