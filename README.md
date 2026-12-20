# PadStatus

Acompanha os controles conectados ao PC: bateria, histórico, botões em 3D, avisos de 10% e 90% e overlay no jogo. Em português, inglês e espanhol.

![Tela de detalhes do controle](docs/screenshots/details.png)

| Avisos de bateria | Teste de drift |
|---|---|
| ![Avisos](docs/screenshots/alerts.png) | ![Drift](docs/screenshots/drift.png) |

## Instalar

Os pacotes ficam na página de [Releases](https://github.com/MarcosAntonio15243/Padstatus/releases).

### Linux

- **Debian, Ubuntu e derivados:** baixe o `.deb` e instale com `sudo apt install ./PadStatus_*.deb`.
- **Fedora, openSUSE e derivados:** baixe o `.rpm` e instale com `sudo dnf install ./PadStatus-*.rpm`.
- **Outras distribuições:** baixe a `.AppImage`, dê permissão de execução (`chmod +x PadStatus_*.AppImage`) e abra. Na primeira vez, se os botões do controle não acenderem no desenho, clique em **Permitir acesso** na tela do controle: o app pede a senha do administrador para instalar a regra de acesso (o `.deb` e o `.rpm` já instalam).

No Wayland o app roda pelo XWayland (para o overlay se posicionar). O atalho de teclado usa o portal GlobalShortcuts quando o ambiente tem (KDE, GNOME 48+, Hyprland); onde não tem, crie um atalho do sistema para `padstatus --overlay`. A combinação de botões no controle funciona em qualquer caso.

### Windows

Em desenvolvimento.

## Desenvolvimento

### Preparar a máquina (Linux, uma vez)

```bash
sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev pkg-config
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
sudo cp packaging/70-padstatus.rules /etc/udev/rules.d/ && sudo udevadm control --reload && sudo udevadm trigger
```

### Rodar

Pelo npm (compila o núcleo em Rust e abre o app):

```bash
cd app && npm install
npm run dev
```

Ou direto pelo cargo. A interface (`app/ui/`) vai embutida no binário, então depois de mexer nela é preciso recompilar; o `touch build.rs` força isso:

```bash
cd app/src-tauri && touch build.rs && cargo build
./target/debug/padstatus
```

O app só abre uma instância. Se já houver uma aberta (inclusive escondida na bandeja), a nova só passa o pedido para ela: feche a anterior antes de testar uma versão nova.

Prévia só da interface no navegador, com dados de exemplo (sem controles de verdade):

```bash
python3 -m http.server 5178 --directory app/ui
```

### Testes

```bash
cd app/src-tauri && cargo test --lib
```

### Empacotar

```bash
cd app && npm run build    # gera .deb, .rpm e AppImage em app/src-tauri/target/release/bundle/
```

### Modelos 3D

Os arquivos em `app/ui/models/` são gerados. As fontes não vão no repositório: o DualSense e o Xbox vêm do [3DControllerModels](https://github.com/CasperH2O/3DControllerModels) (baixe para `models3d/`) e o DS4 do Sketchfab (ver Créditos).

```bash
python3 tools/pack_obj.py models3d/DualSense app/ui/models/ds5.bin --plain Special
python3 tools/pack_obj.py models3d/XBOXOne app/ui/models/xbox.bin --plain Special,SpecialOuter
python3 tools/ds4_glb.py ~/Downloads/dualshock_4_playstation_controller.glb app/ui/models/ds4.glb
```

### Onde está cada coisa

| Caminho | O quê |
|---|---|
| `app/src-tauri/src/devices.rs` | controles e bateria pelo sysfs |
| `app/src-tauri/src/input.rs` | botões, gatilhos, vibração e combinação (evdev) |
| `app/src-tauri/src/bluetooth.rs` | conectar, desconectar, esquecer e parear (BlueZ pela D-Bus) |
| `app/src-tauri/src/overlay.rs` | janela do overlay |
| `app/src-tauri/src/lib.rs` | estado, avisos, comandos, bandeja e atalho |
| `app/src-tauri/src/wayland.rs` | XWayland e atalho pelo portal GlobalShortcuts |
| `app/src-tauri/src/diag.rs` | texto de diagnóstico da tela Ajuda (sistema e dispositivos de entrada, MAC mascarado) |
| `app/src-tauri/src/i18n.rs` | textos do núcleo (avisos, bandeja, erros) em pt, en e es |
| `app/ui/` | telas (`index.html`, `app.js`), `pad3d.js` (modelos 3D, incluindo o genérico gerado em código) e overlay |
| `app/ui/splash.html` | tela de carregamento (fecha quando a interface chama `ui_ready`) |
| `app/ui/i18n.js` | textos da interface em pt, en e es |
| `tools/pack_obj.py` | gera `app/ui/models/ds5.bin` e `xbox.bin` (malhas em binário compactado) a partir de `models3d/` |
| `tools/ds4_glb.py` | gera `app/ui/models/ds4.glb` a partir do modelo do Sketchfab (ver Créditos), com texturas em WebP/JPEG |
| `app/src-tauri/tauri.conf.json` | janelas, CSP e empacotamento |

Configurações e histórico: `~/.config/padstatus/state.json` (Linux).

## Créditos

- DualShock 4: "[DualShock 4 PlayStation Controller](https://sketchfab.com/3d-models/dualshock-4-playstation-controller-e3c2f0dc16524fc19cdde45bad1de1a9)" por [shaielwolf](https://sketchfab.com/shaielwolf), licença [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Texturas reduzidas para 2048 px (exceto as dos analógicos) e recomprimidas em WebP sem perda ou JPEG de alta qualidade por `tools/ds4_glb.py`; malha sem alterações. O mesmo script apaga as marcas das texturas (logo PS, "SONY" e etiqueta de trás) e deixa os símbolos △ ○ ✕ □ em cinza.
- DualSense e Xbox: [3DControllerModels](https://github.com/CasperH2O/3DControllerModels), do Handheld Companion (CC0). O botão central dos dois vira um disco liso no empacotamento (`--plain`), sem os logos modelados.
