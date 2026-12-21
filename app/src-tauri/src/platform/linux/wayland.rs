// Wayland: o app roda pelo XWayland (o overlay precisa escolher a própria posição e ficar por cima, o que
// janelas Wayland não podem). Mas atalho global de X11 só funciona com uma janela X11 em foco, então no
// Wayland o atalho de teclado vem do portal GlobalShortcuts (KDE, GNOME 48+, Hyprland). Onde não houver
// portal, o usuário cria um atalho no sistema que roda `padstatus --overlay`.
use crate::overlay;
use std::collections::HashMap;
use std::thread;
use tauri::AppHandle;
use zbus::blocking::{Connection, Proxy};
use zbus::zvariant::{OwnedObjectPath, OwnedValue, Value};

const DEST: &str = "org.freedesktop.portal.Desktop";
const PATH: &str = "/org/freedesktop/portal/desktop";
const IFACE: &str = "org.freedesktop.portal.GlobalShortcuts";

pub fn is_wayland() -> bool {
    std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v == "wayland") || std::env::var_os("WAYLAND_DISPLAY").is_some()
}

/// Antes do GTK iniciar: no Wayland, usa o XWayland (se o usuário não escolheu outro backend).
pub fn prefer_xwayland() {
    if is_wayland() && std::env::var_os("GDK_BACKEND").is_none() {
        std::env::set_var("GDK_BACKEND", "x11");
    }
}

/// "Ctrl+Shift+B" no formato da especificação de atalhos do freedesktop: "CTRL+SHIFT+b".
fn trigger(shortcut: &str) -> String {
    shortcut
        .split('+')
        .map(|k| match k {
            "Ctrl" => "CTRL".to_string(),
            "Shift" => "SHIFT".to_string(),
            "Alt" => "ALT".to_string(),
            "Super" => "LOGO".to_string(),
            k if k.len() == 1 => k.to_lowercase(),
            k => k.to_string(),
        })
        .collect::<Vec<_>>()
        .join("+")
}

/// Chama um método do portal que responde pelo sinal Response de um objeto Request.
fn request(conn: &Connection, portal: &Proxy, method: &str, token: &str, body: impl serde::Serialize + zbus::zvariant::DynamicType) -> Result<HashMap<String, OwnedValue>, String> {
    let sender = conn.unique_name().ok_or("sem nome no barramento")?.trim_start_matches(':').replace('.', "_");
    let path = format!("{PATH}/request/{sender}/{token}");
    // Assina antes de chamar: a resposta pode chegar antes do retorno do método.
    let req = Proxy::new(conn, DEST, path.as_str(), "org.freedesktop.portal.Request").map_err(|e| e.to_string())?;
    let mut responses = req.receive_signal("Response").map_err(|e| e.to_string())?;
    portal.call::<_, _, OwnedObjectPath>(method, &body).map_err(|e| e.to_string())?;
    let msg = responses.next().ok_or("o portal não respondeu")?;
    let (code, results): (u32, HashMap<String, OwnedValue>) = msg.body().deserialize().map_err(|e| e.to_string())?;
    if code != 0 {
        return Err(format!("o portal recusou ({code})"));
    }
    Ok(results)
}

fn bind(conn: &Connection, portal: &Proxy, shortcut: &str, description: &str) -> Result<OwnedObjectPath, String> {
    let opts: HashMap<&str, Value> =
        HashMap::from([("handle_token", Value::from("padstatus_session")), ("session_handle_token", Value::from("padstatus"))]);
    let res = request(conn, portal, "CreateSession", "padstatus_session", (opts,))?;
    let handle = res.get("session_handle").ok_or("sem sessão")?;
    let session = OwnedObjectPath::try_from(String::try_from(handle.try_clone().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;

    let props: HashMap<&str, Value> =
        HashMap::from([("description", Value::from(description)), ("preferred_trigger", Value::from(trigger(shortcut)))]);
    let shortcuts = vec![("overlay", props)];
    let opts: HashMap<&str, Value> = HashMap::from([("handle_token", Value::from("padstatus_bind"))]);
    request(conn, portal, "BindShortcuts", "padstatus_bind", (&session, shortcuts, "", opts))?;
    Ok(session)
}

/// Registra o atalho no portal e fica ouvindo. Devolve false (e não registra nada) se não houver portal.
pub fn portal_shortcut(app: AppHandle, shortcut: String, description: String) -> bool {
    let setup = (|| -> Result<(Connection, OwnedObjectPath), String> {
        let conn = Connection::session().map_err(|e| e.to_string())?;
        let portal = Proxy::new(&conn, DEST, PATH, IFACE).map_err(|e| e.to_string())?;
        portal.get_property::<u32>("version").map_err(|e| e.to_string())?;
        let session = bind(&conn, &portal, &shortcut, &description)?;
        Ok((conn, session))
    })();
    let (conn, session) = match setup {
        Ok(ok) => ok,
        Err(e) => {
            eprintln!("portal GlobalShortcuts indisponível: {e}");
            return false;
        }
    };
    thread::spawn(move || {
        let Ok(portal) = Proxy::new(&conn, DEST, PATH, IFACE) else { return };
        let Ok(signals) = portal.receive_signal("Activated") else { return };
        for msg in signals {
            let Ok((s, id, _, _)): Result<(OwnedObjectPath, String, u64, HashMap<String, OwnedValue>), _> = msg.body().deserialize() else {
                continue;
            };
            if s == session && id == "overlay" {
                overlay::toggle(&app);
            }
        }
    });
    true
}
