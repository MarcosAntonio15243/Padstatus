mod bluetooth;
mod desktop;
mod diag;
mod i18n;
mod input;
mod overlay;
mod pads;
mod platform;
mod store;
mod tray;

use bluetooth::BluetoothBackend;
use desktop::DesktopBackend;
use diag::DiagBackend;
use pads::{Battery, Pad, PadBackend};
use platform::{Bluetooth, Desktop, Diag, Pads};
use i18n::{pad_name, tr};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use store::{now, HistoryEntry, Settings, Store};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

const POLL: Duration = Duration::from_secs(3);
const SAMPLE_EVERY: u64 = 120;
const SAMPLES_KEEP: u64 = 24 * 3600;
const STUCK_FULL: u64 = 45 * 60;
/// A tela de carregamento fica pelo menos isso, para não piscar; e no máximo SPLASH_MAX se a interface não avisar.
const SPLASH_MIN: Duration = Duration::from_millis(1200);
const SPLASH_MAX: Duration = Duration::from_secs(15);

pub struct Shared {
    pub store: Mutex<Store>,
    pub live: Mutex<Live>,
}

#[derive(Default)]
pub struct Live {
    pub pads: Vec<Pad>,
    pub views: Vec<PadView>,
    pub readers: HashSet<String>,
    pub input_ok: HashMap<String, bool>,
    pub gyro_dead: HashMap<String, bool>,
    /// Última posição crua dos analógicos (lx, ly, rx, ry), para a aba Drift saber onde um manete parado está.
    pub sticks: HashMap<String, [f32; 4]>,
    /// (já avisou fraca, já avisou carregado), zera quando a carga volta para o outro lado do limite.
    alerted: HashMap<String, (bool, bool)>,
    full_since: HashMap<String, u64>,
    since: HashMap<String, u64>,
    last_sample: HashMap<String, u64>,
    last_json: String,
    last_save: u64,
    pub overlay_gen: u64,
    /// De onde vem o atalho de teclado: "keyboard" (X11), "portal" (Wayland, GlobalShortcuts)
    /// ou "system" (Wayland sem portal: o usuário liga um atalho do sistema a `padstatus --overlay`).
    shortcut_mode: &'static str,
    /// Início com o sistema ligado (arquivo de autostart presente).
    autostart: bool,
    /// Estado do Bluetooth do PC (BluetoothBackend::state), lido a cada volta do poll.
    bluetooth: &'static str,
    /// Quando a tela de carregamento apareceu; None depois que ela fecha (ou se não abriu).
    splash_at: Option<Instant>,
}

#[derive(Clone, Serialize, PartialEq)]
pub struct PadView {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub bus: String,
    pub mac: Option<String>,
    pub pct: Option<u8>,
    pub status: String,
    pub approx: bool,
    /// Clone genérico: carga travada ou giroscópio zerado.
    pub suspect: bool,
    pub since: u64,
    pub input_ok: Option<bool>,
    pub rumble: bool,
    pub light: bool,
    /// Dica para a bateria que não aparece ("xpadneo", "8bitdo"); None = motivo genérico.
    pub nobat: Option<String>,
}

#[derive(Clone, Serialize)]
struct Snapshot {
    /// O que a plataforma oferece (a interface esconde o resto).
    features: platform::Features,
    controllers: Vec<PadView>,
    history: Vec<HistoryEntry>,
    settings: Settings,
    samples: HashMap<String, Vec<(u64, u8)>>,
    /// Idioma em uso ("pt" ou "en"), já resolvido quando a configuração é "auto".
    lang: &'static str,
    shortcut_mode: &'static str,
    autostart: bool,
    bluetooth: &'static str,
    setup_done: bool,
    /// Idioma do sistema ("pt_BR") e se o app tem tradução para ele (o assistente avisa quando não tem).
    sys_locale: String,
    sys_supported: bool,
}

struct Alert {
    pad: Pad,
    msg: String,
    vibrate: bool,
    blink: bool,
}

fn snapshot(shared: &Shared) -> Snapshot {
    let store = shared.store.lock().unwrap();
    let live = shared.live.lock().unwrap();
    Snapshot {
        features: platform::FEATURES,
        controllers: live.views.clone(),
        history: store.history.clone(),
        settings: store.settings.clone(),
        samples: store.samples.clone(),
        lang: i18n::resolve(&store.settings.lang),
        shortcut_mode: live.shortcut_mode,
        autostart: live.autostart,
        bluetooth: live.bluetooth,
        setup_done: store.setup_done,
        sys_locale: i18n::system_locale(),
        sys_supported: i18n::system_supported(),
    }
}

fn emit_state(app: &AppHandle) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let _ = app.emit("state", snapshot(&shared));
}

/// Mostra a janela principal; se a tela de carregamento ainda estiver aberta, ela sai.
pub fn show_main(app: &AppHandle) {
    app.state::<Arc<Shared>>().live.lock().unwrap().splash_at = None;
    if let Some(s) = app.get_webview_window("splash") {
        let _ = s.destroy();
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        // O gerenciador de janelas (Muffin, Mutter...) barra o foco pedido de fora de um clique na janela e deixa
        // ela atrás das outras: passar um instante por "sempre no topo" a traz para a frente mesmo assim.
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let _ = w.set_always_on_top(false);
        // A interface guarda a animação de entrada do controle até a janela estar de fato na tela.
        let _ = app.emit_to("main", "window-shown", ());
    }
}

fn check_alert(live: &mut Live, store: &Store, pad: &Pad, view: &PadView, b: &Battery) -> Option<Alert> {
    let s = &store.settings;
    let ps = store.pad(&pad.id);
    let flags = live.alerted.entry(pad.id.clone()).or_insert((false, false));
    let mut msg = None;
    if b.status == "discharging" && b.pct <= s.low {
        if !flags.0 {
            flags.0 = true;
            if ps.warn_low {
                msg = Some(tr("alert_low", &[&pad_name(&view.name), &b.pct]));
            }
        }
    } else if b.pct > s.low {
        flags.0 = false;
    }
    if b.status == "charging" && b.pct >= s.high {
        if !flags.1 {
            flags.1 = true;
            if ps.warn_full {
                msg = Some(tr("alert_full", &[&pad_name(&view.name), &b.pct]));
            }
        }
    } else if b.pct < s.high {
        flags.1 = false;
    }
    msg.map(|msg| Alert { pad: pad.clone(), msg, vibrate: ps.vibrate && pad.rumble, blink: ps.blink && pad.light })
}

fn fire(app: &AppHandle, a: Alert, mode: &str) {
    if mode != "overlay" {
        let _ = app.notification().builder().title("PadStatus").body(&a.msg).show();
    }
    if mode != "notification" {
        overlay::show(app, Some((a.pad.id.clone(), a.msg)));
    }
    if a.blink {
        let pad = a.pad.clone();
        thread::spawn(move || Pads::blink(&pad));
    }
    if a.vibrate {
        thread::spawn(move || Pads::rumble(&a.pad, 500));
    }
}

fn poll(app: &AppHandle) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let pads = pads::scan();
    let bt = Bluetooth::state();
    let t = now();
    let mut new_readers = Vec::new();
    let mut alerts = Vec::new();
    let mode;
    {
        let mut store = shared.store.lock().unwrap();
        let mut live = shared.live.lock().unwrap();
        let before: HashSet<String> = live.pads.iter().map(|p| p.id.clone()).collect();
        let mut views = Vec::new();

        for pad in &pads {
            let b = Pads::battery(pad);
            let since = *live.since.entry(pad.id.clone()).or_insert(t);

            let full_discharging = b.as_ref().is_some_and(|b| b.pct >= 100 && b.status == "discharging");
            if full_discharging {
                live.full_since.entry(pad.id.clone()).or_insert(t);
            } else {
                live.full_since.remove(&pad.id);
            }
            let stuck = live.full_since.get(&pad.id).is_some_and(|s| t - s >= STUCK_FULL);
            let suspect = stuck || live.gyro_dead.get(&pad.id).copied().unwrap_or(false);

            if live.readers.insert(pad.id.clone()) {
                new_readers.push(pad.clone());
            }

            let view = PadView {
                id: pad.id.clone(),
                name: pad.name.clone(),
                kind: pad.kind.into(),
                bus: pad.bus.into(),
                mac: pad.mac.clone(),
                pct: b.as_ref().map(|b| b.pct),
                status: b.as_ref().map(|b| b.status).unwrap_or("none").into(),
                approx: b.as_ref().is_some_and(|b| b.approx),
                suspect,
                since,
                input_ok: live.input_ok.get(&pad.id).copied(),
                rumble: pad.rumble,
                light: pad.light,
                nobat: pad.nobat.map(String::from),
            };

            // Histórico: o mais recente primeiro, até 12 controles.
            let was_bt = store.history.iter().any(|h| h.id == pad.id && h.bluetooth);
            let entry = HistoryEntry {
                bluetooth: was_bt || pad.bus == "bluetooth",
                id: pad.id.clone(),
                name: pad.name.clone(),
                kind: pad.kind.into(),
                bus: pad.bus.into(),
                mac: pad.mac.clone(),
                last_seen: t,
                last_pct: view.pct,
            };
            store.history.retain(|h| h.id != pad.id);
            store.history.insert(0, entry);
            store.history.truncate(12);

            if let Some(b) = &b {
                let due = live.last_sample.get(&pad.id).map_or(true, |s| t - s >= SAMPLE_EVERY);
                if due {
                    live.last_sample.insert(pad.id.clone(), t);
                    let list = store.samples.entry(pad.id.clone()).or_default();
                    list.push((t, b.pct));
                    list.retain(|(ts, _)| t - ts <= SAMPLES_KEEP);
                }
                if let Some(a) = check_alert(&mut live, &store, pad, &view, b) {
                    alerts.push(a);
                }
            }
            views.push(view);
        }

        let ids: HashSet<String> = pads.iter().map(|p| p.id.clone()).collect();
        live.since.retain(|k, _| ids.contains(k));
        live.alerted.retain(|k, _| ids.contains(k));
        live.gyro_dead.retain(|k, _| ids.contains(k));
        live.input_ok.retain(|k, _| ids.contains(k));
        live.readers.retain(|k| ids.contains(k));
        store.history.sort_by(|a, b| b.last_seen.cmp(&a.last_seen));

        live.bluetooth = bt;
        let changed_set = before != ids;
        live.pads = pads;
        live.views = views;
        if changed_set || t - live.last_save >= 60 {
            store.save();
            live.last_save = t;
        }
        mode = store.settings.notify_mode.clone();
        drop(store);
        drop(live);

        let snap = snapshot(&shared);
        // last_seen muda a cada leitura; compara sem ele para só emitir quando algo visível mudou.
        let mut cmp = serde_json::to_value(&snap).unwrap_or_default();
        if let Some(h) = cmp.get_mut("history").and_then(|h| h.as_array_mut()) {
            for e in h.iter_mut() {
                if let Some(o) = e.as_object_mut() {
                    if ids.contains(o.get("id").and_then(|v| v.as_str()).unwrap_or("")) {
                        o.remove("last_seen");
                    }
                }
            }
        }
        let json = cmp.to_string();
        let mut live = shared.live.lock().unwrap();
        if live.last_json != json {
            live.last_json = json;
            drop(live);
            tray::update(app, snap.controllers.clone(), snap.settings.tray_percent);
            let _ = app.emit("state", snap);
        }
    }

    for pad in new_readers {
        input::spawn(app.clone(), pad);
    }
    for a in alerts {
        fire(app, a, &mode);
    }
}

fn find_pad(app: &AppHandle, id: &str) -> Result<Pad, String> {
    let shared = app.state::<Arc<Shared>>();
    let live = shared.live.lock().unwrap();
    live.pads.iter().find(|p| p.id == id).cloned().ok_or_else(|| tr("not_connected", &[]))
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// Versão nova publicada no GitHub (o latest.json da última Release).
#[derive(Serialize)]
struct UpdateInfo {
    version: String,
    notes: Option<String>,
}

/// Procura uma versão nova. A de desenvolvimento não se atualiza (não veio de um pacote).
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    if cfg!(debug_assertions) {
        return Err(tr("update_dev", &[]));
    }
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    Ok(update.map(|u| UpdateInfo { version: u.version, notes: u.body }))
}

/// Baixa e instala a versão nova (o pacote do mesmo tipo do instalado) e reinicia o app.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else { return Ok(()) };
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart();
}

#[tauri::command]
fn get_state(app: AppHandle) -> Snapshot {
    snapshot(app.state::<Arc<Shared>>().inner())
}

#[tauri::command]
fn get_sticks(app: AppHandle, id: String) -> Option<[f32; 4]> {
    app.state::<Arc<Shared>>().live.lock().unwrap().sticks.get(&id).copied()
}

#[tauri::command]
async fn vibrate(app: AppHandle, id: String) -> Result<(), String> {
    let pad = find_pad(&app, &id)?;
    if !pad.rumble {
        return Err(tr("no_rumble", &[]));
    }
    blocking(move || Pads::rumble(&pad, 400)).await
}

#[tauri::command]
async fn disconnect(app: AppHandle, id: String) -> Result<(), String> {
    let pad = find_pad(&app, &id)?;
    let mac = pad.mac.filter(|_| pad.bus == "bluetooth").ok_or_else(|| tr("bt_only", &[]))?;
    blocking(move || Bluetooth::disconnect(&mac)).await
}

#[tauri::command]
async fn connect(app: AppHandle, mac: String) -> Result<(), String> {
    blocking(move || Bluetooth::connect(&mac, |msg| {
        let _ = app.emit("pair-status", msg);
    }))
    .await
}

#[tauri::command]
async fn forget(app: AppHandle, id: String) -> Result<(), String> {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let entry = shared.store.lock().unwrap().history.iter().find(|h| h.id == id).cloned();
    if let Some(mac) = entry.as_ref().filter(|h| h.bluetooth).and_then(|h| h.mac.clone()) {
        blocking(move || Bluetooth::forget(&mac)).await?;
    }
    {
        let mut store = shared.store.lock().unwrap();
        store.history.retain(|h| h.id != id);
        store.samples.remove(&id);
        store.settings.pads.remove(&id);
        store.save();
    }
    emit_state(&app);
    Ok(())
}

#[tauri::command]
fn pair_new(app: AppHandle) {
    Bluetooth::pair_new(app);
}

#[tauri::command]
fn pair_pick(mac: String) {
    Bluetooth::pair_pick(&mac);
}

#[tauri::command]
fn pair_cancel() {
    Bluetooth::pair_cancel();
}

#[tauri::command]
fn set_pad_setting(app: AppHandle, id: String, key: String, value: bool) -> Result<(), String> {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    {
        let mut store = shared.store.lock().unwrap();
        let ps = store.settings.pads.entry(id).or_default();
        match key.as_str() {
            "overlay" => ps.overlay = value,
            "warn_low" => ps.warn_low = value,
            "warn_full" => ps.warn_full = value,
            "blink" => ps.blink = value,
            "vibrate" => ps.vibrate = value,
            _ => return Err(tr("unknown_option", &[&key])),
        }
        store.save();
    }
    emit_state(&app);
    Ok(())
}

/// Recebe só os campos alterados das configurações globais.
#[tauri::command]
fn set_settings(app: AppHandle, patch: serde_json::Value) -> Result<(), String> {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let (old_sc, new_sc, tray_changed) = {
        let mut store = shared.store.lock().unwrap();
        let mut cur = serde_json::to_value(&store.settings).map_err(|e| e.to_string())?;
        if let (Some(cur), Some(patch)) = (cur.as_object_mut(), patch.as_object()) {
            for (k, v) in patch {
                if k != "pads" {
                    cur.insert(k.clone(), v.clone());
                }
            }
        }
        let next: Settings = serde_json::from_value(cur).map_err(|e| e.to_string())?;
        let uniq: std::collections::HashSet<_> = next.combo.iter().collect();
        if next.combo.len() < 2 || uniq.len() != next.combo.len() {
            return Err(tr("combo_min", &[]));
        }
        let old = std::mem::replace(&mut store.settings, next);
        store.save();
        i18n::set(&store.settings.lang);
        let tray_changed = old.lang != store.settings.lang || old.tray_percent != store.settings.tray_percent;
        (old.shortcut, store.settings.shortcut.clone(), tray_changed)
    };
    if tray_changed {
        let views = shared.live.lock().unwrap().views.clone();
        let pct = shared.store.lock().unwrap().settings.tray_percent;
        tray::update(&app, views, pct);
    }
    // Com o portal do Wayland, o atalho é do sistema: quem troca é o usuário, nas configurações dele.
    let portal = shared.live.lock().unwrap().shortcut_mode == "portal";
    if old_sc != new_sc && !portal {
        let gs = app.global_shortcut();
        let _ = gs.unregister_all();
        if let Err(e) = gs.register(new_sc.as_str()) {
            let _ = gs.register(old_sc.as_str());
            let mut store = shared.store.lock().unwrap();
            store.settings.shortcut = old_sc;
            store.save();
            drop(store);
            emit_state(&app);
            return Err(tr("bad_shortcut", &[&e]));
        }
    }
    emit_state(&app);
    Ok(())
}

/// Liga ou desliga o início com o sistema. No modo dev não mexe: o autostart apontaria para o binário de debug.
#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    if cfg!(debug_assertions) {
        return Err(tr("autostart_dev", &[]));
    }
    let al = app.autolaunch();
    let r = if enabled { al.enable() } else { al.disable() };
    r.map_err(|e| e.to_string())?;
    let on = al.is_enabled().unwrap_or(enabled);
    app.state::<Arc<Shared>>().live.lock().unwrap().autostart = on;
    emit_state(&app);
    Ok(())
}

/// Liga ou desliga o Bluetooth do PC. Desligar desconecta todos os aparelhos (a interface confirma antes).
#[tauri::command]
async fn set_bluetooth(app: AppHandle, on: bool) -> Result<(), String> {
    let r = blocking(move || Bluetooth::set_power(on)).await;
    app.state::<Arc<Shared>>().live.lock().unwrap().bluetooth = Bluetooth::state();
    emit_state(&app);
    r
}

#[tauri::command]
fn open_bt_settings() -> Result<(), String> {
    Bluetooth::open_settings()
}

/// O assistente da primeira abertura terminou (concluído ou pulado): não aparece mais.
#[tauri::command]
fn finish_setup(app: AppHandle) {
    {
        let shared = app.state::<Arc<Shared>>();
        let mut store = shared.store.lock().unwrap();
        store.setup_done = true;
        store.save();
    }
    emit_state(&app);
}

/// A interface carregou (estado e modelos 3D): fecha a tela de carregamento e mostra a janela.
#[tauri::command]
fn ui_ready(app: AppHandle) {
    let Some(t0) = app.state::<Arc<Shared>>().live.lock().unwrap().splash_at else { return };
    thread::spawn(move || {
        thread::sleep(SPLASH_MIN.saturating_sub(t0.elapsed()));
        show_main(&app);
    });
}

/// Texto da tela Ajuda para pedir suporte a um controle (ver diag.rs).
#[tauri::command]
fn get_diagnostic(app: AppHandle) -> String {
    let lang = {
        let shared = app.state::<Arc<Shared>>();
        let store = shared.store.lock().unwrap();
        i18n::resolve(&store.settings.lang)
    };
    let (shortcut_mode, bluetooth) = {
        let shared = app.state::<Arc<Shared>>();
        let live = shared.live.lock().unwrap();
        (live.shortcut_mode, live.bluetooth)
    };
    diag::report(&diag::Context { version: app.package_info().version.to_string(), lang, shortcut_mode, bluetooth })
}

/// Abre no navegador uma issue nova com o diagnóstico já preenchido.
#[tauri::command]
fn report_issue(app: AppHandle) -> Result<(), String> {
    let repo = diag::REPO.ok_or_else(|| tr("repo_missing", &[]))?;
    let url = diag::issue_url(repo, &get_diagnostic(app.clone()));
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Botão "Permitir acesso" da tela do controle, quando os botões não podem ser lidos.
#[tauri::command]
async fn install_access_rule() -> Result<(), String> {
    blocking(Diag::grant_access).await
}

#[tauri::command]
fn show_overlay(app: AppHandle) {
    overlay::show(&app, None);
}

pub fn run() {
    Desktop::prepare();
    let store = Store::load();
    i18n::set(&store.settings.lang);
    let live = Live { shortcut_mode: Desktop::shortcut_mode(), ..Live::default() };
    let shared = Arc::new(Shared { store: Mutex::new(store), live: Mutex::new(live) });

    tauri::Builder::default()
        // `padstatus --overlay` com o app já aberto: mostra ou esconde o overlay (atalho do sistema no Wayland).
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if args.iter().any(|a| a == "--overlay") {
                overlay::toggle(app);
            } else {
                show_main(app);
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Nome fixo: no Linux o productName é "padstatus" (nome do pacote), mas a entrada de início é "PadStatus".
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .args(["--hidden"])
                .app_name("PadStatus")
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        overlay::toggle(app);
                    }
                })
                .build(),
        )
        .manage(shared)
        .invoke_handler(tauri::generate_handler![
            get_state,
            get_sticks,
            vibrate,
            disconnect,
            connect,
            forget,
            pair_new,
            pair_pick,
            pair_cancel,
            check_update,
            install_update,
            set_pad_setting,
            set_settings,
            set_autostart,
            set_bluetooth,
            open_bt_settings,
            ui_ready,
            finish_setup,
            get_diagnostic,
            report_issue,
            install_access_rule,
            show_overlay
        ])
        .on_window_event(|window, event| {
            // Fechar no X só esconde: o app segue na bandeja.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let shared = app.state::<Arc<Shared>>().inner().clone();
            let shortcut = {
                let mut store = shared.store.lock().unwrap();
                // Só no app instalado: em modo dev o autostart apontaria para o binário de debug.
                if !store.autostart_done && !cfg!(debug_assertions) {
                    let _ = app.autolaunch().enable();
                    store.autostart_done = true;
                    store.save();
                }
                shared.live.lock().unwrap().autostart = app.autolaunch().is_enabled().unwrap_or(false);
                // Históricos gravados antes da marca "bluetooth": vale o que o BlueZ tem pareado.
                let paired = Bluetooth::paired();
                for h in store.history.iter_mut() {
                    if h.mac.as_ref().is_some_and(|m| paired.contains(m)) {
                        h.bluetooth = true;
                    }
                }
                store.settings.shortcut.clone()
            };
            if let Err(e) = app.global_shortcut().register(shortcut.as_str()) {
                eprintln!("atalho {shortcut} não registrado: {e}");
            }
            // Atalho pelo sistema, quando ele precisa (portal no Wayland). Roda à parte porque pode abrir uma
            // janela pedindo confirmação ao usuário.
            let h = handle.clone();
            thread::spawn(move || {
                if Desktop::system_shortcut(h.clone(), shortcut, tr("portal_shortcut", &[])) {
                    let _ = h.global_shortcut().unregister_all();
                    h.state::<Arc<Shared>>().live.lock().unwrap().shortcut_mode = "portal";
                    emit_state(&h);
                }
            });
            Desktop::setup_windows(&handle);
            tray::create(&handle)?;
            // Aberto pelo usuário (ou pelo sistema, com "abrir escondido" desligado): tela de carregamento
            // até a interface avisar que terminou (ui_ready), com um limite caso ela nunca avise.
            let start_hidden = shared.store.lock().unwrap().settings.start_hidden;
            if !(std::env::args().any(|a| a == "--hidden") && start_hidden) {
                match handle.get_webview_window("splash") {
                    Some(s) => {
                        shared.live.lock().unwrap().splash_at = Some(Instant::now());
                        let _ = s.show();
                        let h = handle.clone();
                        thread::spawn(move || {
                            thread::sleep(SPLASH_MAX);
                            if h.state::<Arc<Shared>>().live.lock().unwrap().splash_at.is_some() {
                                show_main(&h);
                            }
                        });
                    }
                    None => show_main(&handle),
                }
            } else if let Some(s) = handle.get_webview_window("splash") {
                let _ = s.destroy();
            }
            thread::spawn(move || loop {
                poll(&handle);
                thread::sleep(POLL);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o PadStatus");
}
