// Janela transparente num canto da tela, por cima do jogo, que some sozinha.
use crate::{PadView, Shared};
use serde::Serialize;
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition};

// Medidas dos cartões em overlay.html: a janela fica do tamanho exato da pilha (mais a sombra).
// Ela encosta na borda lateral da tela para os cartões entrarem e saírem deslizando por ali;
// o espaço até a borda (EDGE) fica dentro da janela.
const TOAST_W: f64 = 356.0;
const TOAST_H: f64 = 68.0;
const GAP: f64 = 10.0;
const SHADOW: f64 = 12.0;
const EDGE: f64 = 24.0;
const WIDTH: f64 = TOAST_W + SHADOW + EDGE;
const MARGIN: f64 = 12.0;
/// Duração da saída deslizando em overlay.js.
const SLIDE_OUT: Duration = Duration::from_millis(300);

#[derive(Clone, Serialize)]
struct Payload {
    pads: Vec<PadView>,
    title: Option<String>,
    highlight: Option<String>,
    side: &'static str,
    opacity: f64,
    low: u8,
    lang: &'static str,
    theme: String,
}

/// Atalho de teclado e combinação no controle: abre o overlay ou, se já estiver na tela, esconde.
pub fn toggle(app: &AppHandle) {
    let Some(win) = app.get_webview_window("overlay") else { return };
    if win.is_visible().unwrap_or(false) {
        // Invalida o timer de sumir do show anterior.
        let shared = app.state::<Arc<Shared>>().inner().clone();
        let gen = {
            let mut live = shared.live.lock().unwrap();
            live.overlay_gen += 1;
            live.overlay_gen
        };
        slide_out(app, shared, gen);
    } else {
        show(app, None);
    }
}

/// `alert`: (id do controle, mensagem) quando o overlay vem de um aviso de bateria.
pub fn show(app: &AppHandle, alert: Option<(String, String)>) {
    let Some(win) = app.get_webview_window("overlay") else { return };
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let (settings, pads) = {
        let store = shared.store.lock().unwrap();
        let live = shared.live.lock().unwrap();
        let pads: Vec<PadView> = live
            .views
            .iter()
            .filter(|v| store.pad(&v.id).overlay || alert.as_ref().is_some_and(|(id, _)| *id == v.id))
            .map(|v| PadView { name: crate::i18n::pad_name(&v.name), ..v.clone() })
            .collect();
        (store.settings.clone(), pads)
    };

    let rows = pads.len().max(1) as f64;
    let height = rows * TOAST_H + (rows - 1.0) * GAP + SHADOW * 2.0;
    let _ = win.set_size(LogicalSize::new(WIDTH, height));
    if let Some(mon) = win.primary_monitor().ok().flatten() {
        let (size, pos, sf) = (mon.size(), mon.position(), mon.scale_factor());
        let (w, h, m) = (WIDTH * sf, height * sf, MARGIN * sf);
        let left = settings.overlay_corner.ends_with("left");
        let top = settings.overlay_corner.starts_with("top");
        let x = if left { pos.x as f64 } else { pos.x as f64 + size.width as f64 - w };
        let y = if top { pos.y as f64 + m } else { pos.y as f64 + size.height as f64 - h - m };
        let _ = win.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
    }

    let (highlight, title) = match alert {
        Some((id, msg)) => (Some(id), Some(msg)),
        None => (None, None),
    };
    let _ = app.emit_to(
        "overlay",
        "overlay",
        Payload {
            pads,
            title,
            highlight,
            side: if settings.overlay_corner.ends_with("left") { "left" } else { "right" },
            opacity: settings.overlay_opacity,
            low: settings.low,
            lang: crate::i18n::resolve(&settings.lang),
            theme: settings.theme.clone(),
        },
    );
    // Só depois do show: com a janela escondida o GTK ainda não tem a janela nativa e o tao entra em pânico.
    let _ = win.show();
    let _ = win.set_ignore_cursor_events(true);
    let _ = win.set_always_on_top(true);

    let gen = {
        let mut live = shared.live.lock().unwrap();
        live.overlay_gen += 1;
        live.overlay_gen
    };
    let secs = settings.overlay_secs.max(1) as u64;
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(secs));
        if shared.live.lock().unwrap().overlay_gen == gen {
            slide_out(&app, shared, gen);
        }
    });
}

/// Os cartões saem deslizando pela lateral e só então a janela some (se nada a reabriu nesse meio tempo).
fn slide_out(app: &AppHandle, shared: Arc<Shared>, gen: u64) {
    let Some(win) = app.get_webview_window("overlay") else { return };
    let _ = app.emit_to("overlay", "overlay-hide", ());
    thread::spawn(move || {
        thread::sleep(SLIDE_OUT);
        if shared.live.lock().unwrap().overlay_gen == gen {
            let _ = win.hide();
        }
    });
}
