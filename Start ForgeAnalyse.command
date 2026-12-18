#!/bin/bash
# Dobbeltklikk: åpner ForgeAnalyse i Chrome og starter klikk-hjelperen i dette Terminal-vinduet.
# Lukk vinduet (eller trykk Ctrl+C) for å stoppe hjelperen.
cd "$(dirname "$0")" || exit 1
open -a "Google Chrome" "$PWD/ForgeAnalyse.html" 2>/dev/null || open "$PWD/ForgeAnalyse.html"
python3 tools/forge_clicker.py --live --max 300
