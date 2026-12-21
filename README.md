<h1 align="center">
  <samp>
    &gt; <b>PadStatus</b> &lt;
  </samp>
</h1>

<p align="center">
  <samp>
    <br>
    「 Your controllers, always in sight 」
    <br>
    <br>
  </samp>
</p>

<div align="center">
  <img src="https://img.shields.io/badge/Rust-000?style=for-the-badge&logo=rust&logoColor=white" />
  <img src="https://img.shields.io/badge/Tauri-24C8D8?style=for-the-badge&logo=tauri&logoColor=000" />
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=000" />
  <img src="https://img.shields.io/badge/Three.js-000?style=for-the-badge&logo=threedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/Linux-FCC624?style=for-the-badge&logo=linux&logoColor=000" />
  <img src="https://img.shields.io/badge/Windows-0078D7?style=for-the-badge&logo=windows11&logoColor=white" />
  <img src="https://img.shields.io/badge/GitHub%20Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white" />
</div>

## About

PadStatus is a desktop app that keeps an eye on the controllers connected to your PC: **battery and charging**, **connection**, **buttons in 3D**, **low and full battery alerts** and an **overlay over the game**. It runs on **Linux** and **Windows** and speaks Portuguese, English and Spanish.

![Controller details](docs/screenshots/details.png)

| Battery alerts | Drift test |
|---|---|
| ![Alerts](docs/screenshots/alerts.png) | ![Drift](docs/screenshots/drift.png) |

## Features

- Battery level, charging state and a 6-hour history for every controller
- Live 3D model of the controller with every button, stick and trigger
- Alerts at low and full battery, as a notification or a panel over the game
- Overlay opened by a keyboard shortcut or a button combo on the controller
- Drift test for sticks and triggers
- Bluetooth pairing from a live list of the controllers found (Linux)
- Vibration and light test, connect, disconnect and forget
- Help screen with a diagnostic to copy or send in an issue
- Light and dark themes, start with the system, start hidden in the tray
- Updates itself from the GitHub Releases

## Supported Controllers

- **DualShock 4** and **DualSense**: battery, buttons, sticks, triggers, vibration and light
- **Xbox** controllers and compatibles: battery (on Windows in levels), buttons and vibration
- **Switch Pro Controller** and **Joy-Con**: battery and buttons
- Any other gamepad shows as a generic controller

On Windows, Nintendo controllers have no vibration or light yet, and controllers that only speak DirectInput (like 8BitDo in D-input mode) are not listed.

## Download

Get the latest version on the [**Releases page**](https://github.com/MarcosAntonio15243/Padstatus/releases/latest).

### Linux

- **Debian, Ubuntu, Mint and derivatives:** `sudo apt install ./padstatus_*.deb`
- **Fedora, openSUSE and derivatives:** `sudo dnf install ./padstatus-*.rpm`
- **Other distributions:** make the AppImage executable (`chmod +x padstatus_*.AppImage`) and open it. If the buttons don't light up on the drawing, click **Allow access** on the controller screen: it asks for the administrator password to install the access rule (the `.deb` and `.rpm` already install it).

On Wayland the app runs through XWayland so the overlay can be placed. The keyboard shortcut uses the GlobalShortcuts portal where the desktop has one (KDE, GNOME 48+, Hyprland); elsewhere, create a system shortcut for `padstatus --overlay`. The button combo on the controller works everywhere.

### Windows

Download `PadStatus_*_x64-setup.exe` and install it (no administrator needed). Windows 10 and 11 already ship WebView2; if it is missing, the installer downloads it. Pairing and turning Bluetooth on stay in the Windows settings; **Pair controller** opens the right page.

### Updates

The app checks for a new version when it opens and tells you when there is one. **Settings › About › Updates** downloads and installs the same kind of package you have (`.deb`, `.rpm`, AppImage or the Windows installer) and restarts. Updates are signed.

## Technologies

- [Tauri 2](https://tauri.app/) – Desktop app shell, windows, tray and packaging, with the core in Rust.
- [Rust](https://www.rust-lang.org/) – Reads the controllers and talks to the system on each platform.
- [three.js](https://threejs.org/) – Draws the 3D controllers in the interface.
- [BlueZ over D-Bus (zbus)](https://github.com/dbus2/zbus) and [evdev](https://github.com/emberian/evdev) – Bluetooth and input on Linux.
- [hidapi](https://github.com/ruabmbua/hidapi-rs) and XInput – Controllers on Windows.
- [GitHub Actions](https://github.com/features/actions) – Tests on every PR and builds every release.

## Project Content

This project was structured with three core objectives:

- Show everything about your controllers in one place, without opening a terminal or alt-tabbing out of a game
- Work the same way on every supported system, with each platform behind its own backend
- Ship ready-to-install packages for every system on each release, with updates inside the app

## Running the Project

Want to run the project locally? Follow the steps below:

```bash
# Clone the repository (example using SSH)
git clone git@github.com:MarcosAntonio15243/Padstatus.git

# Navigate to the folder
cd Padstatus

# Linux: system libraries, Rust and the controller access rule (once)
sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev pkg-config
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
sudo cp packaging/70-padstatus.rules /etc/udev/rules.d/ && sudo udevadm control --reload && sudo udevadm trigger

# Install dependencies and start the app
cd app && npm install
npm run dev
```

The interface (`app/ui/`) is embedded in the binary: after changing it, rebuild with `touch src-tauri/build.rs && cargo build` in `app/`. Only one instance runs at a time, so close the previous one (it may be hidden in the tray) before testing a new build.

To preview only the interface in the browser, with sample data:

```bash
python3 -m http.server 5178 --directory app/ui
```

## Tests

```bash
cd app/src-tauri && cargo test --lib
```

The CI runs the tests and builds on Linux and Windows on every pull request.

## Packaging

```bash
cd app && npm run build    # Linux: .deb, .rpm and AppImage in app/src-tauri/target/release/bundle/
```

The Windows installer can also be built from Linux with [cargo-xwin](https://github.com/rust-cross/cargo-xwin), which downloads the MSVC CRT and the Windows SDK (Microsoft license) the first time:

```bash
sudo apt install nsis lld llvm clang
rustup target add x86_64-pc-windows-msvc && cargo install cargo-xwin --locked
cd app && npm run build:windows    # app/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/
```

To only check that it builds for Windows: `cargo xwin check --target x86_64-pc-windows-msvc` in `app/src-tauri`.

## Publishing a Version

GitHub Actions does the work from a tag. On each `vX.Y.Z` tag, the `Release` workflow builds the `.deb`, `.rpm`, AppImage and the Windows installer, signs the updates and creates a **draft** Release with the `latest.json` the in-app updater reads.

1. Bump the version in `app/package.json`, `app/src-tauri/Cargo.toml`, `app/src-tauri/tauri.conf.json` and `website/src/lib/site.ts`, then run `cargo build` in `app/src-tauri` to update `Cargo.lock`.
2. Merge into `main`, then tag it: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. Review the draft on the Releases page and publish it. Only then does the version show up for downloads and updates.

The pipeline needs the `TAURI_SIGNING_PRIVATE_KEY` repository secret (the updater's private key, created with `npx tauri signer generate`); the public key is in `tauri.conf.json`. Without the private key, installed apps will not accept new updates: keep a copy outside your machine.

## Third-party Licenses

`app/ui/licenses.txt` holds the license text of everything shipped with the app (Rust crates on Linux and Windows, three.js, Lucide, Figtree and the 3D models) and shows up in **Settings › About › Credits**. Regenerate it whenever a dependency changes:

```bash
cargo install cargo-about --locked --features cli    # once
./tools/licenses.sh
```

## 3D Models

The files in `app/ui/models/` are generated. The sources are not in the repository: the DualSense and Xbox models come from [3DControllerModels](https://github.com/CasperH2O/3DControllerModels) (download them to `models3d/`) and the DualShock 4 from Sketchfab (see Credits).

```bash
python3 tools/pack_obj.py models3d/DualSense app/ui/models/ds5.bin --plain Special
python3 tools/pack_obj.py models3d/XBOXOne app/ui/models/xbox.bin --plain Special,SpecialOuter
python3 tools/ds4_glb.py ~/Downloads/dualshock_4_playstation_controller.glb app/ui/models/ds4.glb
```

## Project Structure

| Path | What |
|---|---|
| `app/src-tauri/src/pads/` | controllers: the `PadBackend` contract, model detection (`model.rs`) and the Sony and Nintendo HID reports (`hid.rs`) |
| `app/src-tauri/src/input.rs` | button, trigger and stick events for the interface, and the overlay combo |
| `app/src-tauri/src/bluetooth.rs`, `diag.rs`, `desktop.rs` | contracts for Bluetooth, the diagnostic (Help screen, masked MAC) and desktop integration |
| `app/src-tauri/src/platform/linux/` | Linux: sysfs, evdev, BlueZ, logind, udev, XWayland and the shortcuts portal |
| `app/src-tauri/src/platform/windows/` | Windows: HID (hidapi), XInput, registry and system settings |
| `app/src-tauri/src/platform/unsupported.rs` | systems without an implementation yet (the app opens with no controllers) |
| `app/src-tauri/src/lib.rs` | state, alerts, commands, tray, shortcut and updates |
| `app/src-tauri/src/i18n.rs` | core texts (alerts, tray, errors) in pt, en and es |
| `app/ui/` | screens (`index.html`, `app.js`), 3D models (`pad3d.js`), overlay, loading screen and `i18n.js` |
| `app/src-tauri/tauri.conf.json` | windows, CSP, updater and shared packaging; `tauri.linux.conf.json` and `tauri.windows.conf.json` hold each system's packages |
| `packaging/` | udev rule, install scripts, desktop entry and the icon source (`icon/app-icon.svg`) |
| `tools/` | 3D model packers and the third-party license generator |
| `website/` | landing page (Next.js, static export) |
| `.github/workflows/` | CI and release pipelines |

Settings and history: `~/.config/padstatus/state.json` (Linux) or `%APPDATA%\padstatus\state.json` (Windows).

## Credits

- DualShock 4: "[DualShock 4 PlayStation Controller](https://sketchfab.com/3d-models/dualshock-4-playstation-controller-e3c2f0dc16524fc19cdde45bad1de1a9)" by [shaielwolf](https://sketchfab.com/shaielwolf), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Textures resized to 2048 px (except the sticks') and recompressed as lossless WebP or high-quality JPEG by `tools/ds4_glb.py`; mesh unchanged. The same script paints over the brand marks on the textures (PS logo, "SONY" and the back label) and turns the △ ○ ✕ □ symbols grey.
- DualSense and Xbox: [3DControllerModels](https://github.com/CasperH2O/3DControllerModels) by Handheld Companion (CC0). The center button of both becomes a plain disc when packed (`--plain`), without the modeled logos.
- Switch Pro, Joy-Con and generic controller: drawn in code in PadStatus.
- [Figtree](https://github.com/erikdkennedy/figtree) font (OFL 1.1) and [Lucide](https://lucide.dev) icons (ISC).

## Trademarks

DualShock, DualSense and PlayStation are trademarks of Sony Interactive Entertainment; Xbox is a trademark of Microsoft; Nintendo Switch and Joy-Con are trademarks of Nintendo. The names only say which controllers the app works with. PadStatus is an independent project, not affiliated with these companies.

## License

PadStatus is free software under the [GNU General Public License v3.0](LICENSE).

## Contributing

Contributions, suggestions, and discussions are always welcome!

If you'd like to propose an improvement, report an issue, or open a pull request, feel free to do so. To report a problem with a controller, use **Help › Report** in the app: it opens an issue with the diagnostic already filled in.

## Author

Developed by [Marcos Antonio](https://github.com/MarcosAntonio15243).

- 💻 Full-stack developer dedicated to building complete solutions that combine modern, functional user interfaces with robust backend architectures.
- 📚 Passionate about continuous learning, clean architecture, and delivering high-quality software.
- 🚀 Always open to feedback, collaborations, and new opportunities.
- 📫 Feel free to connect with me on [LinkedIn](https://www.linkedin.com/in/marcos-antonio-18059b234) or check out more of my projects here on GitHub.
