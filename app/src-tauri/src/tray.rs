// Ícone na bandeja. No Cinnamon (AppIndicator) não há tooltip nem clique simples, então a carga vai no menu.
use crate::i18n::{pad_name, tr};
use crate::{overlay, show_main, PadView};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Wry};

fn menu(app: &AppHandle, pads: &[PadView]) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::new(app)?;
    if pads.is_empty() {
        menu.append(&MenuItem::with_id(app, "none", tr("tray_none", &[]), false, None::<&str>)?)?;
    }
    for p in pads {
        let pct = p.pct.map(|v| format!("{v}%")).unwrap_or_else(|| tr("tray_no_battery", &[]));
        let label = format!("{}: {}", pad_name(&p.name), pct);
        menu.append(&MenuItem::with_id(app, format!("pad:{}", p.id), label, false, None::<&str>)?)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "open", tr("tray_open", &[]), true, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "overlay", tr("tray_overlay", &[]), true, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "quit", tr("tray_quit", &[]), true, None::<&str>)?)?;
    Ok(menu)
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("PadStatus")
        .menu(&menu(app, &[])?)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, ev| match ev.id().as_ref() {
            "open" => show_main(app),
            "overlay" => overlay::show(app, None),
            "quit" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// `percent`: mostra ao lado do ícone a carga do controle com menos bateria.
pub fn update(app: &AppHandle, pads: Vec<PadView>, percent: bool) {
    let handle = app.clone();
    let title = pads.iter().filter_map(|p| p.pct).min().filter(|_| percent).map(|v| format!("{v}%"));
    let _ = app.run_on_main_thread(move || {
        if let Some(tray) = handle.tray_by_id("main") {
            if let Ok(m) = menu(&handle, &pads) {
                let _ = tray.set_menu(Some(m));
            }
            let _ = tray.set_title(title.as_deref());
        }
    });
}
