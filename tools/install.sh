#!/usr/bin/env bash
# Instala o .deb mais recente gerado por `npm run build`.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"

deb="$(ls -t "$root"/app/src-tauri/target/release/bundle/deb/*.deb 2>/dev/null | head -n1 || true)"
if [[ -z "$deb" ]]; then
    echo "Nenhum .deb encontrado; rode 'cd app && npm run build' antes." >&2
    exit 1
fi
sudo apt-get install -y "$deb"
echo "Instalado: $(basename "$deb")"
