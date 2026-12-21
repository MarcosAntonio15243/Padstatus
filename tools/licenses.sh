#!/bin/sh
# Gera app/ui/licenses.txt: o texto da licença de tudo que vai junto com o app (crates do Rust no
# Linux e no Windows, three.js, Lucide, Figtree e os modelos 3D). Rode de novo quando mudar alguma
# dependência. Precisa do cargo-about: cargo install cargo-about --locked --features cli
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/app/ui/licenses.txt"
{
  echo "PadStatus: third-party licenses"
  echo "PadStatus itself is licensed under the GNU General Public License v3.0."
  echo
  for f in models.txt three.js.txt lucide.txt; do
    echo "================================================================================"
    cat "$root/tools/licenses/$f"
    echo
  done
  echo "================================================================================"
  echo "Figtree font (app/ui/fonts/)"
  echo
  cat "$root/app/ui/fonts/Figtree-OFL.txt"
  echo
  echo "################################################################################"
  echo "Rust crates compiled into the app"
  echo "################################################################################"
  cd "$root/app/src-tauri" && cargo about generate --fail about.hbs
} > "$out"
echo "$out: $(wc -l < "$out") linhas"
