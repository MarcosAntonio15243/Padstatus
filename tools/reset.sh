#!/usr/bin/env bash
# Desinstala o PadStatus por completo: pacote, regra udev manual, configurações e autostart.
set -euo pipefail

pkill -x padstatus 2>/dev/null || true
if dpkg -s pad-status >/dev/null 2>&1; then
    sudo apt-get purge -y pad-status
fi
sudo rm -f /etc/udev/rules.d/70-padstatus.rules
sudo udevadm control --reload
rm -rf ~/.config/padstatus ~/.local/share/dev.marcos.padstatus ~/.cache/dev.marcos.padstatus
rm -f ~/.config/autostart/PadStatus.desktop ~/.config/autostart/padstatus.desktop
echo "PadStatus removido."
