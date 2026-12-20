// Bluetooth no Linux: conectar, desconectar, esquecer e parear direto no BlueZ, pela D-Bus do sistema;
// ligar e desligar o rádio pelo rfkill.
use crate::bluetooth::BluetoothBackend;
use crate::i18n::tr;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use zbus::blocking::{Connection, Proxy};
use zbus::zvariant::{OwnedObjectPath, OwnedValue};

const POLL: Duration = Duration::from_secs(1);
/// Tempo para o controle aparecer na busca ao parear de novo um aparelho já conhecido.
const REAPPEAR_TIMEOUT: Duration = Duration::from_secs(20);
/// Quanto "Parear controle" procura enquanto nenhum aparelho aparece, e o limite com a lista aberta.
const SEARCH_TIMEOUT: Duration = Duration::from_secs(30);
const PICK_TIMEOUT: Duration = Duration::from_secs(180);
/// Depois de parear: tempo total para a conexão firmar, e quanto tempo conectado conta como firme.
const SETTLE_TIMEOUT: Duration = Duration::from_secs(40);
const SETTLE_STABLE: Duration = Duration::from_secs(6);
/// A cada quanto o PC tenta conectar de novo enquanto o controle está caído, e quando passa a avisar.
const SETTLE_RETRY: Duration = Duration::from_secs(2);
const SETTLE_HINT_AFTER: Duration = Duration::from_secs(3);
/// Conectar pelo PC: tentativas e intervalo entre elas.
const HOST_ATTEMPTS: u32 = 4;
const HOST_ATTEMPT_GAP: Duration = Duration::from_secs(3);
/// Esperar o controle conectar sozinho (ao apertar PS) e de quanto em quanto repetir o aviso.
const WAIT_FOR_PAD: Duration = Duration::from_secs(45);
const HINT_EVERY: Duration = Duration::from_secs(10);

type Objects = HashMap<OwnedObjectPath, HashMap<String, HashMap<String, OwnedValue>>>;

struct Dev {
    path: String,
    mac: String,
    name: String,
    paired: bool,
    connected: bool,
    /// Força do sinal (dBm): só aparece enquanto o aparelho é visto na busca.
    rssi: Option<i16>,
    /// Ícone/classe do BlueZ: "input-gaming" para controles, mesmo com nome fora do comum.
    gaming: bool,
}

fn bus() -> Result<Connection, String> {
    Connection::system().map_err(|e| tr("bt_off", &[&e]))
}

fn proxy<'a>(conn: &Connection, path: &'a str, iface: &'a str) -> Result<Proxy<'a>, String> {
    Proxy::new(conn, "org.bluez", path, iface).map_err(|e| e.to_string())
}

fn objects(conn: &Connection) -> Result<Objects, String> {
    let om = Proxy::new(conn, "org.bluez", "/", "org.freedesktop.DBus.ObjectManager").map_err(|e| tr("bt_off", &[&e]))?;
    om.call("GetManagedObjects", &()).map_err(|e| tr("bt_off", &[&e]))
}

fn devices(conn: &Connection) -> Vec<Dev> {
    let Ok(objs) = objects(conn) else { return Vec::new() };
    objs.into_iter()
        .filter_map(|(path, ifaces)| {
            let d = ifaces.get("org.bluez.Device1")?;
            let s = |k: &str| d.get(k).and_then(|v| String::try_from(v.try_clone().ok()?).ok());
            let b = |k: &str| d.get(k).and_then(|v| bool::try_from(v).ok()).unwrap_or(false);
            Some(Dev {
                path: path.to_string(),
                mac: s("Address")?.to_uppercase(),
                name: s("Alias").or_else(|| s("Name")).unwrap_or_default(),
                paired: b("Paired"),
                connected: b("Connected"),
                rssi: d.get("RSSI").and_then(|v| i16::try_from(v).ok()),
                gaming: s("Icon").is_some_and(|i| i == "input-gaming"),
            })
        })
        .collect()
}

fn find(conn: &Connection, mac: &str) -> Option<Dev> {
    devices(conn).into_iter().find(|d| d.mac.eq_ignore_ascii_case(mac))
}

/// Adaptadores do BlueZ (caminho, ligado), os ligados primeiro.
fn adapters(conn: &Connection) -> Vec<(String, bool)> {
    let Ok(objs) = objects(conn) else { return Vec::new() };
    let mut list: Vec<(String, bool)> = objs
        .iter()
        .filter_map(|(path, ifaces)| {
            let a = ifaces.get("org.bluez.Adapter1")?;
            let on = a.get("Powered").and_then(|v| bool::try_from(v).ok()).unwrap_or(false);
            Some((path.to_string(), on))
        })
        .collect();
    list.sort_by_key(|(p, on)| (!on, p.clone()));
    list
}

/// O primeiro adaptador ligado.
fn adapter(conn: &Connection) -> Result<String, String> {
    objects(conn)?;
    match adapters(conn).into_iter().next() {
        Some((p, true)) => Ok(p),
        Some(_) => Err(tr("bt_powered_off", &[])),
        None => Err(tr("bt_no_adapter", &[])),
    }
}

fn adapter_of(dev_path: &str) -> &str {
    dev_path.rsplit_once('/').map(|(a, _)| a).unwrap_or(dev_path)
}

fn call(conn: &Connection, path: &str, iface: &str, method: &str) -> Result<(), String> {
    proxy(conn, path, iface)?.call::<_, _, ()>(method, &()).map_err(|e| e.to_string())
}

fn device_call(conn: &Connection, dev: &Dev, method: &str) -> Result<(), String> {
    call(conn, &dev.path, "org.bluez.Device1", method)
}

fn trust(conn: &Connection, dev: &Dev) {
    if let Ok(p) = proxy(conn, &dev.path, "org.bluez.Device1") {
        let _ = p.set_property("Trusted", true);
    }
}

fn remove(conn: &Connection, dev: &Dev) -> Result<(), String> {
    let path = OwnedObjectPath::try_from(dev.path.clone()).map_err(|e| e.to_string())?;
    proxy(conn, adapter_of(&dev.path), "org.bluez.Adapter1")?
        .call::<_, _, ()>("RemoveDevice", &(path,))
        .map_err(|e| e.to_string())
}

fn is_connected(conn: &Connection, mac: &str) -> bool {
    find(conn, mac).is_some_and(|d| d.connected)
}

/// Busca ligada enquanto existir; o BlueZ também encerra sozinho se a conexão D-Bus cair.
struct Discovery<'a> {
    conn: &'a Connection,
    adapter: String,
}

impl<'a> Discovery<'a> {
    fn start(conn: &'a Connection) -> Result<Self, String> {
        let adapter = adapter(conn)?;
        call(conn, &adapter, "org.bluez.Adapter1", "StartDiscovery")?;
        Ok(Self { conn, adapter })
    }
}

impl Drop for Discovery<'_> {
    fn drop(&mut self) {
        let _ = call(self.conn, &self.adapter, "org.bluez.Adapter1", "StopDiscovery");
    }
}

/// Sem o pareamento antigo: ele não vale mais quando o controle foi pareado com outro aparelho
/// (ou perdeu o pareamento no cabo).
fn forget_old_pairing(conn: &Connection, mac: &str) {
    if let Some(old) = find(conn, mac).filter(|d| d.paired) {
        let _ = remove(conn, &old);
    }
}

/// Espera o aparelho aparecer na busca (que fica ligada enquanto durar a espera).
fn wait_for_device(conn: &Connection, mac: &str) -> Result<Dev, String> {
    let _search = Discovery::start(conn)?;
    let start = Instant::now();
    loop {
        if let Some(d) = find(conn, mac) {
            return Ok(d);
        }
        if start.elapsed() >= REAPPEAR_TIMEOUT {
            return Err(tr("bt_pair_failed", &[&tr("bt_unknown_device", &[])]));
        }
        thread::sleep(POLL);
    }
}

/// Espera a conexão ficar firme. O controle costuma cair logo depois de parear; quem o conecta de
/// novo é o PC (como o clique duplo do Blueman), e só se ele não voltar o usuário é avisado.
fn wait_until_settled(conn: &Connection, dev: &Dev, say: &impl Fn(String)) -> Result<(), String> {
    let start = Instant::now();
    let mut stable_since: Option<Instant> = None;
    let mut last_try: Option<Instant> = None;
    let mut warned = false;
    while start.elapsed() < SETTLE_TIMEOUT {
        thread::sleep(Duration::from_millis(500));
        if is_connected(conn, &dev.mac) {
            if stable_since.get_or_insert_with(Instant::now).elapsed() >= SETTLE_STABLE {
                return Ok(());
            }
            continue;
        }
        stable_since = None;
        if last_try.map_or(true, |t| t.elapsed() >= SETTLE_RETRY) {
            last_try = Some(Instant::now());
            let _ = device_call(conn, dev, "Connect");
        }
        if !warned && start.elapsed() >= SETTLE_HINT_AFTER {
            warned = true;
            say(tr("bt_press_ps", &[&SETTLE_TIMEOUT.saturating_sub(start.elapsed()).as_secs()]));
        }
    }
    Err(tr("bt_paired_not_connected", &[]))
}

/// Pareia do zero: esquece o pareamento antigo, acha o controle, confia, pareia e espera a conexão firmar.
fn pair_fresh(conn: &Connection, mac: &str, name: &str, say: &impl Fn(String)) -> Result<(), String> {
    say(tr("bt_pairing", &[&name]));
    forget_old_pairing(conn, mac);
    let dev = wait_for_device(conn, mac)?;
    // Confiança antes de parear: sem ela o BlueZ recusa o canal HID que o controle abre logo depois
    // e o controle se derruba poucos segundos após conectar.
    trust(conn, &dev);
    device_call(conn, &dev, "Pair").map_err(|e| tr("bt_pair_failed", &[&e]))?;
    trust(conn, &dev);
    wait_until_settled(conn, &dev, say)
}

/// O PC chama o controle (o `Connect()` do BlueZ funciona com o DualShock 4, como o clique duplo do
/// Blueman) e insiste, porque a primeira conexão costuma cair em poucos segundos.
fn connect_from_host(conn: &Connection, dev: &Dev) -> bool {
    for _ in 0..HOST_ATTEMPTS {
        if !is_connected(conn, &dev.mac) {
            let _ = device_call(conn, dev, "Connect");
        }
        thread::sleep(HOST_ATTEMPT_GAP);
        if is_connected(conn, &dev.mac) {
            return true;
        }
    }
    false
}

enum PadWait {
    Connected,
    /// O controle apareceu na busca: está em modo de pareamento e perdeu o pareamento com este PC.
    Pairable,
    GaveUp,
}

/// Espera o controle conectar sozinho (ao apertar o botão de ligar), avisando de tempos em tempos.
fn wait_for_pad(conn: &Connection, mac: &str, say: &impl Fn(String)) -> Result<PadWait, String> {
    let _search = Discovery::start(conn)?;
    let start = Instant::now();
    let mut told: Option<Instant> = None;
    while start.elapsed() < WAIT_FOR_PAD {
        if told.map_or(true, |t| t.elapsed() >= HINT_EVERY) {
            say(tr("bt_press_ps", &[&WAIT_FOR_PAD.saturating_sub(start.elapsed()).as_secs()]));
            told = Some(Instant::now());
        }
        thread::sleep(POLL);
        match find(conn, mac) {
            Some(d) if d.connected => return Ok(PadWait::Connected),
            Some(d) if d.rssi.is_some() => return Ok(PadWait::Pairable),
            _ => {}
        }
    }
    Ok(PadWait::GaveUp)
}

/// Chaves de rádio Bluetooth do kernel (rfkill): (bloqueado pelo sistema, bloqueado por chave ou tecla do notebook).
fn rfkill() -> Vec<(bool, bool)> {
    let Ok(dir) = fs::read_dir("/sys/class/rfkill") else { return Vec::new() };
    let read = |p: std::path::PathBuf| fs::read_to_string(p).map(|s| s.trim().to_string()).unwrap_or_default();
    dir.flatten()
        .map(|e| e.path())
        .filter(|p| read(p.join("type")) == "bluetooth")
        .map(|p| (read(p.join("soft")) == "1", read(p.join("hard")) == "1"))
        .collect()
}

/// Bloqueia ou libera todos os rádios Bluetooth, como o botão do painel do sistema. O /dev/rfkill
/// é liberado pelo systemd (uaccess) para quem está na sessão ativa: não precisa de root.
fn rfkill_all(block: bool) -> Result<(), String> {
    // struct rfkill_event: idx (u32), type = BLUETOOTH (2), op = CHANGE_ALL (3), soft, hard.
    let ev = [0u8, 0, 0, 0, 2, 3, block as u8, 0];
    fs::OpenOptions::new().write(true).open("/dev/rfkill").and_then(|mut f| f.write_all(&ev)).map_err(|e| e.to_string())
}

/// Conexão guardada para a leitura do estado a cada volta do poll.
fn shared_bus() -> Option<&'static Connection> {
    static BUS: OnceLock<Option<Connection>> = OnceLock::new();
    BUS.get_or_init(|| Connection::system().ok()).as_ref()
}

fn looks_like_pad(name: &str) -> bool {
    let n = name.to_lowercase();
    ["wireless controller", "dualsense", "dualshock", "xbox", "controller", "gamepad", "8bitdo", "joy-con"]
        .iter()
        .any(|k| n.contains(k))
}

/// Um pareamento por vez: o botão Cancelar do modal liga este aviso e a busca para.
static PAIR_CANCEL: AtomicBool = AtomicBool::new(false);

/// O controle escolhido na lista da busca.
static PAIR_PICK: Mutex<Option<String>> = Mutex::new(None);

fn pair_cancelled() -> bool {
    PAIR_CANCEL.load(Ordering::Relaxed)
}

/// Fim do pareamento, no evento "pair-done".
#[derive(Serialize, Clone)]
struct PairDone {
    ok: bool,
    message: String,
}

/// Aparelho visto na busca, no evento "pair-found". `pad`: parece um controle (pelo nome ou pelo ícone do BlueZ).
#[derive(Serialize, Clone)]
struct Found {
    mac: String,
    name: String,
    kind: &'static str,
    pad: bool,
    rssi: i16,
}

/// Lista ao vivo do que está em modo de pareamento por perto, do sinal mais forte para o mais fraco,
/// até o usuário escolher um (`pair_pick`). Devolve o escolhido; `None` se cancelou ou ninguém apareceu.
fn search_and_pick(conn: &Connection, found: &impl Fn(Vec<Found>)) -> Result<Option<Dev>, String> {
    let _search = Discovery::start(conn)?;
    let start = Instant::now();
    let mut last: Option<Instant> = None;
    let mut seen = false;
    while !pair_cancelled() {
        if let Some(mac) = PAIR_PICK.lock().unwrap().take() {
            return find(conn, &mac).map(Some).ok_or_else(|| tr("bt_pair_failed", &[&tr("bt_unknown_device", &[])]));
        }
        if last.map_or(true, |t| t.elapsed() >= POLL) {
            last = Some(Instant::now());
            let mut list: Vec<Found> = devices(conn)
                .into_iter()
                .filter(|d| !d.connected)
                .filter_map(|d| {
                    let rssi = d.rssi?;
                    let kind = crate::pads::model::kind_of(0, 0, &d.name);
                    Some(Found { pad: looks_like_pad(&d.name) || d.gaming, kind, rssi, mac: d.mac, name: d.name })
                })
                .collect();
            list.sort_by_key(|f| -f.rssi);
            seen |= !list.is_empty();
            found(list);
            let limit = if seen { PICK_TIMEOUT } else { SEARCH_TIMEOUT };
            if start.elapsed() >= limit {
                return Ok(None);
            }
        }
        thread::sleep(Duration::from_millis(200));
    }
    Ok(None)
}

fn run_pairing(conn: &Connection, found: &impl Fn(Vec<Found>), say: &impl Fn(String)) -> Result<String, String> {
    // A busca da lista termina antes de parear: o pareamento abre a própria.
    let dev = search_and_pick(conn, found)?.ok_or_else(|| tr("bt_none_found", &[]))?;
    pair_fresh(conn, &dev.mac, &dev.name, say)?;
    Ok(tr("bt_connected", &[&dev.name]))
}

pub struct Bluetooth;

impl BluetoothBackend for Bluetooth {
    /// "on", "off", "blocked" (chave ou tecla de modo avião do notebook) ou "none" (sem adaptador).
    fn state() -> &'static str {
        let kill = rfkill();
        if kill.iter().any(|(_, hard)| *hard) {
            return "blocked";
        }
        if !kill.is_empty() && kill.iter().all(|(soft, _)| *soft) {
            return "off";
        }
        match shared_bus().map(adapters).and_then(|l| l.into_iter().next()) {
            Some((_, true)) => "on",
            Some(_) => "off",
            None if kill.is_empty() => "none",
            None => "off",
        }
    }

    /// Liga (libera o rádio e liga o adaptador) ou desliga (bloqueia o rádio, o que desconecta todos os aparelhos).
    fn set_power(on: bool) -> Result<(), String> {
        if !on {
            return rfkill_all(true).map_err(|e| tr("bt_power_failed", &[&e]));
        }
        if rfkill().iter().any(|(_, hard)| *hard) {
            return Err(tr("bt_hard_blocked", &[]));
        }
        rfkill_all(false).map_err(|e| tr("bt_power_failed", &[&e]))?;
        let conn = bus()?;
        // Liberado o rádio, o adaptador leva um instante para voltar ao BlueZ.
        let start = Instant::now();
        let mut last = tr("bt_no_adapter", &[]);
        while start.elapsed() < Duration::from_secs(6) {
            match adapters(&conn).into_iter().next() {
                Some((_, true)) => return Ok(()),
                Some((path, false)) => {
                    if let Err(e) = proxy(&conn, &path, "org.bluez.Adapter1").and_then(|p| p.set_property("Powered", true).map_err(|e| e.to_string())) {
                        last = e;
                    }
                }
                None => {}
            }
            thread::sleep(Duration::from_millis(300));
        }
        Err(tr("bt_power_failed", &[&last]))
    }

    /// Abre a parte de Bluetooth das configurações do sistema (a do ambiente em uso, se existir).
    fn open_settings() -> Result<(), String> {
        let desktop = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().to_lowercase();
        let mut options: Vec<&[&str]> = vec![
            &["cinnamon-settings", "bluetooth"],
            &["gnome-control-center", "bluetooth"],
            &["systemsettings", "kcm_bluetooth"],
            &["blueman-manager"],
        ];
        // O do ambiente atual primeiro.
        let key = ["cinnamon", "gnome", "kde", "xfce"].into_iter().find(|k| desktop.contains(k)).unwrap_or("");
        options.sort_by_key(|o| match (key, o[0]) {
            ("cinnamon", "cinnamon-settings") | ("gnome", "gnome-control-center") | ("kde", "systemsettings") | ("xfce", "blueman-manager") => 0,
            _ => 1,
        });
        let in_path = |bin: &str| {
            std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| d.join(bin).is_file()))
        };
        let cmd = options.into_iter().find(|o| in_path(o[0])).ok_or_else(|| tr("bt_no_settings", &[]))?;
        Command::new(cmd[0]).args(&cmd[1..]).spawn().map(|_| ()).map_err(|e| e.to_string())
    }

    /// MACs pareados no BlueZ.
    fn paired() -> HashSet<String> {
        let Ok(conn) = bus() else { return HashSet::new() };
        devices(&conn).into_iter().filter(|d| d.paired).map(|d| d.mac).collect()
    }

    /// Conecta: primeiro pelo PC; se não der, espera o controle; se ele estiver em modo de pareamento, pareia de novo.
    fn connect(mac: &str, say: impl Fn(String)) -> Result<(), String> {
        let conn = bus()?;
        adapter(&conn)?; // Bluetooth desligado: avisa já, em vez de esperar o controle por 45 s
        let dev = find(&conn, mac).ok_or_else(|| tr("bt_unknown_device", &[]))?;
        if dev.connected {
            return Ok(());
        }
        trust(&conn, &dev); // sem confiança, o BlueZ recusa a conexão que vem do controle
        if connect_from_host(&conn, &dev) {
            return Ok(());
        }
        match wait_for_pad(&conn, mac, &say)? {
            PadWait::Connected => Ok(()),
            PadWait::Pairable => {
                let name = if dev.name.is_empty() { tr("bt_device", &[]) } else { dev.name.clone() };
                pair_fresh(&conn, mac, &name, &say)
            }
            PadWait::GaveUp => Err(tr("bt_gave_up", &[])),
        }
    }

    fn disconnect(mac: &str) -> Result<(), String> {
        let conn = bus()?;
        let dev = find(&conn, mac).ok_or_else(|| tr("bt_unknown_device", &[]))?;
        device_call(&conn, &dev, "Disconnect")
    }

    fn forget(mac: &str) -> Result<(), String> {
        let conn = bus()?;
        match find(&conn, mac) {
            Some(dev) => remove(&conn, &dev),
            None => Ok(()), // o BlueZ já não conhece: nada a esquecer
        }
    }

    /// Procura um controle em modo de pareamento, pareia, confia e conecta. Cada passo sai em
    /// "pair-status" (texto); o fim sai em "pair-done" ({ ok, message }), a menos que tenha sido cancelado.
    fn pair_new(app: AppHandle) {
        PAIR_CANCEL.store(false, Ordering::Relaxed);
        *PAIR_PICK.lock().unwrap() = None;
        thread::spawn(move || {
            let say = |msg: String| {
                let _ = app.emit("pair-status", msg);
            };
            let found = |list: Vec<Found>| {
                let _ = app.emit("pair-found", list);
            };
            let result = bus().and_then(|conn| run_pairing(&conn, &found, &say));
            if let Err(e) = &result {
                eprintln!("pair_new: {e}");
            }
            if !pair_cancelled() {
                let done = match result {
                    Ok(message) => PairDone { ok: true, message },
                    Err(message) => PairDone { ok: false, message },
                };
                let _ = app.emit("pair-done", done);
            }
        });
    }

    fn pair_pick(mac: &str) {
        *PAIR_PICK.lock().unwrap() = Some(mac.to_uppercase());
    }

    fn pair_cancel() {
        PAIR_CANCEL.store(true, Ordering::Relaxed);
    }
}
