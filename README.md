# PadStatus

Acompanha os controles conectados ao PC: bateria, histórico, botões em 3D, avisos de 10% e 90% e overlay no jogo. Em português, inglês e espanhol.

![Tela de detalhes do controle](docs/screenshots/details.png)

| Avisos de bateria | Teste de drift |
|---|---|
| ![Avisos](docs/screenshots/alerts.png) | ![Drift](docs/screenshots/drift.png) |

## Instalar

Os pacotes ficam na página de [Releases](https://github.com/MarcosAntonio15243/Padstatus/releases).

### Linux

- **Debian, Ubuntu e derivados:** baixe o `.deb` e instale com `sudo apt install ./padstatus_*.deb`.
- **Fedora, openSUSE e derivados:** baixe o `.rpm` e instale com `sudo dnf install ./padstatus-*.rpm`.
- **Outras distribuições:** baixe a `.AppImage`, dê permissão de execução (`chmod +x padstatus_*.AppImage`) e abra. Na primeira vez, se os botões do controle não acenderem no desenho, clique em **Permitir acesso** na tela do controle: o app pede a senha do administrador para instalar a regra de acesso (o `.deb` e o `.rpm` já instalam).

No Wayland o app roda pelo XWayland (para o overlay se posicionar). O atalho de teclado usa o portal GlobalShortcuts quando o ambiente tem (KDE, GNOME 48+, Hyprland); onde não tem, crie um atalho do sistema para `padstatus --overlay`. A combinação de botões no controle funciona em qualquer caso.

### Windows

Baixe o `PadStatus_*_x64-setup.exe` e instale (não pede administrador). O Windows 10 e o 11 já trazem o WebView2; se faltar, o instalador baixa.

- **DualShock 4, DualSense, Pro Controller e Joy-Con:** pelo cabo ou pareados nas configurações de Bluetooth do Windows. Bateria, botões, vibração e luz (a vibração e a luz ainda não funcionam nos controles Nintendo).
- **Xbox e compatíveis (como os 8BitDo no modo X-input):** pelo XInput, com a bateria em níveis (cheia, média, baixa).
- Parear, conectar e ligar o Bluetooth ficam com as configurações do Windows; **Parear controle** abre a página certa.

### Atualizações

O app procura versões novas ao abrir e avisa quando há uma. Em **Configurações › Sobre › Atualizações** ele baixa e instala o pacote do mesmo tipo do instalado (`.deb`, `.rpm`, AppImage ou o instalador do Windows) e reinicia. As atualizações são assinadas.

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
cd app && npm run build    # no Linux: .deb, .rpm e AppImage em app/src-tauri/target/release/bundle/
```

O instalador do Windows sai também do Linux, pelo [cargo-xwin](https://github.com/rust-cross/cargo-xwin), que baixa o CRT do MSVC e o SDK do Windows (licença da Microsoft) na primeira vez:

```bash
sudo apt install nsis lld llvm clang
rustup target add x86_64-pc-windows-msvc && cargo install cargo-xwin --locked
cd app && npm run build:windows    # app/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/
```

Para só conferir se compila para Windows: `cargo xwin check --target x86_64-pc-windows-msvc` em `app/src-tauri`.

### Publicar uma versão

O GitHub Actions faz tudo a partir de uma tag. Em cada PR, o `CI` roda os testes e compila no Linux e no Windows. A cada tag `vX.Y.Z`, o `Release` gera o `.deb`, o `.rpm`, a AppImage e o instalador do Windows, assina as atualizações e cria a Release como **rascunho**, com o `latest.json` que o updater do app consulta.

1. Suba a versão em `app/package.json`, `app/src-tauri/Cargo.toml` e `app/src-tauri/tauri.conf.json`.
2. Na `main`: `git tag v0.2.0 && git push origin v0.2.0`.
3. Confira o rascunho na página de Releases e publique. Só depois de publicada a versão aparece para downloads e atualizações.

O pipeline precisa do segredo `TAURI_SIGNING_PRIVATE_KEY` no repositório (a chave privada do updater, gerada com `npx tauri signer generate`); a pública fica em `tauri.conf.json`. Sem a chave privada não dá para publicar atualizações que os apps já instalados aceitem: guarde uma cópia fora da máquina.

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
| `app/src-tauri/src/pads/` | controles: o contrato `PadBackend`, reconhecimento do modelo (`model.rs`) e os relatórios HID dos Sony e Nintendo (`hid.rs`) |
| `app/src-tauri/src/input.rs` | eventos de botões, gatilhos e analógicos para a interface e a combinação do overlay |
| `app/src-tauri/src/bluetooth.rs`, `diag.rs`, `desktop.rs` | contratos de Bluetooth, diagnóstico (texto da tela Ajuda, MAC mascarado) e integração com a área de trabalho |
| `app/src-tauri/src/platform/linux/` | Linux: sysfs, evdev, BlueZ, logind, udev, XWayland e portal de atalhos |
| `app/src-tauri/src/platform/windows/` | Windows: HID (hidapi), XInput, registro e configurações do sistema |
| `app/src-tauri/src/platform/unsupported.rs` | sistemas ainda sem implementação (o app abre sem controles) |
| `app/src-tauri/src/overlay.rs` | janela do overlay |
| `app/src-tauri/src/lib.rs` | estado, avisos, comandos, bandeja e atalho |
| `app/src-tauri/src/i18n.rs` | textos do núcleo (avisos, bandeja, erros) em pt, en e es |
| `app/ui/` | telas (`index.html`, `app.js`), `pad3d.js` (modelos 3D, incluindo o genérico gerado em código) e overlay |
| `app/ui/splash.html` | tela de carregamento (fecha quando a interface chama `ui_ready`) |
| `app/ui/i18n.js` | textos da interface em pt, en e es |
| `tools/pack_obj.py` | gera `app/ui/models/ds5.bin` e `xbox.bin` (malhas em binário compactado) a partir de `models3d/` |
| `tools/ds4_glb.py` | gera `app/ui/models/ds4.glb` a partir do modelo do Sketchfab (ver Créditos), com texturas em WebP/JPEG |
| `app/src-tauri/tauri.conf.json` | janelas, CSP e empacotamento comum; `tauri.linux.conf.json` e `tauri.windows.conf.json` com os pacotes de cada sistema |

Configurações e histórico: `~/.config/padstatus/state.json` (Linux) ou `%APPDATA%\padstatus\state.json` (Windows).

## Créditos

- DualShock 4: "[DualShock 4 PlayStation Controller](https://sketchfab.com/3d-models/dualshock-4-playstation-controller-e3c2f0dc16524fc19cdde45bad1de1a9)" por [shaielwolf](https://sketchfab.com/shaielwolf), licença [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Texturas reduzidas para 2048 px (exceto as dos analógicos) e recomprimidas em WebP sem perda ou JPEG de alta qualidade por `tools/ds4_glb.py`; malha sem alterações. O mesmo script apaga as marcas das texturas (logo PS, "SONY" e etiqueta de trás) e deixa os símbolos △ ○ ✕ □ em cinza.
- DualSense e Xbox: [3DControllerModels](https://github.com/CasperH2O/3DControllerModels), do Handheld Companion (CC0). O botão central dos dois vira um disco liso no empacotamento (`--plain`), sem os logos modelados.
