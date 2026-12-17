// Botões e gatilhos via evdev, vibração (force feedback) e combinação que chama o overlay.
use crate::devices::Pad;
use crate::{overlay, Shared};
use evdev::{Device, EventType, FFEffectData, FFEffectKind, FFReplay, FFTrigger};
use serde::Serialize;
use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const ABS_X: usize = 0x00;
const ABS_Y: usize = 0x01;
const ABS_Z: usize = 0x02;
const ABS_RX: usize = 0x03;
const ABS_RY: usize = 0x04;
const ABS_RZ: usize = 0x05;
const ABS_GAS: usize = 0x09;
const ABS_BRAKE: usize = 0x0a;
const ABS_HAT0X: usize = 0x10;
const ABS_HAT0Y: usize = 0x11;

#[derive(Clone, Serialize)]
struct ButtonMsg {
    id: String,
    button: &'static str,
    pressed: bool,
}

#[derive(Clone, Serialize)]
struct TriggerMsg {
    id: String,
    side: &'static str,
    value: f32,
}

#[derive(Clone, Serialize)]
struct StickMsg {
    id: String,
    side: &'static str,
    x: f32,
    y: f32,
}

/// Nomes canônicos usados pela interface. No Xbox (e em quem usa o driver xpad), BTN_X/BTN_Y vêm trocados em relação à posição.
/// Nos controles Nintendo, ZL/ZR são só botões (BTN_TL2/BTN_TR2); nos outros vêm pelo eixo analógico, e o botão é ignorado
/// para não brigar com ele.
fn button_name(code: u16, xbox: bool, nintendo: bool) -> Option<&'static str> {
    Some(match code {
        0x138 if nintendo => "l2",
        0x139 if nintendo => "r2",
        0x130 => "south",
        0x131 => "east",
        0x133 if xbox => "west",
        0x134 if xbox => "north",
        0x133 => "north",
        0x134 => "west",
        0x136 => "l1",
        0x137 => "r1",
        0x13a => "select",
        0x13b => "start",
        0x13c => "mode",
        0x13d => "l3",
        0x13e => "r3",
        0x220 => "up",
        0x221 => "down",
        0x222 => "left",
        0x223 => "right",
        _ => return None,
    })
}

pub fn spawn(app: AppHandle, pad: Pad) {
    thread::spawn(move || {
        let shared = app.state::<Arc<Shared>>().inner().clone();
        let mut dev = match Device::open(&pad.event) {
            Ok(d) => d,
            Err(_) => {
                shared.live.lock().unwrap().input_ok.insert(pad.id.clone(), false);
                return;
            }
        };
        shared.live.lock().unwrap().input_ok.insert(pad.id.clone(), true);
        check_motion(&shared, &pad);

        let abs = dev.get_abs_state().ok();
        let max = |axis: usize| abs.as_ref().map(|a| a[axis].maximum).filter(|m| *m > 0).unwrap_or(255) as f32;
        let (max_l, max_r) = (max(ABS_Z), max(ABS_RZ));
        // Analógicos de -1 a 1 (y negativo é para cima). Sony vai de 0 a 255; xpad de -32768 a 32767.
        // Vão crus, sem zona morta: a aba Drift precisa ver o desvio pequeno. O desenho 3D aplica a dele.
        let range = |axis: usize| {
            abs.as_ref()
                .map(|a| (a[axis].minimum as f32, a[axis].maximum as f32))
                .filter(|(lo, hi)| hi > lo)
                .unwrap_or((0.0, 255.0))
        };
        let ranges = [range(ABS_X), range(ABS_Y), range(ABS_RX), range(ABS_RY)];
        let norm = |i: usize, value: i32| {
            let (lo, hi) = ranges[i];
            ((value as f32 - lo) / (hi - lo) * 2.0 - 1.0).clamp(-1.0, 1.0)
        };
        // Começa da posição atual: um manete parado pode passar muito tempo sem gerar evento.
        let at = |i: usize, axis: usize| abs.as_ref().map(|a| norm(i, a[axis].value)).unwrap_or(0.0);
        let mut sticks = [at(0, ABS_X), at(1, ABS_Y), at(2, ABS_RX), at(3, ABS_RY)]; // lx, ly, rx, ry
        let mut sent = sticks;
        shared.live.lock().unwrap().sticks.insert(pad.id.clone(), sticks);
        for (k, side) in [(0, "l"), (2, "r")] {
            let _ = app.emit("pad-stick", StickMsg { id: pad.id.clone(), side, x: sticks[k], y: sticks[k + 1] });
        }

        let mut pressed: HashSet<&'static str> = HashSet::new();
        let mut trig = [0f32; 2];
        let combo_gen = Arc::new(AtomicU64::new(0));
        let mut combo_held = false;

        loop {
            let events: Vec<_> = match dev.fetch_events() {
                Ok(it) => it.collect(),
                Err(_) => break,
            };
            let mut changed: Vec<(&'static str, bool)> = Vec::new();
            for ev in events {
                let (code, value) = (ev.code(), ev.value());
                if ev.event_type() == EventType::KEY {
                    if let Some(name) = button_name(code, pad.kind == "xbox" || pad.xpad, matches!(pad.kind, "switch" | "joycon-l" | "joycon-r")) {
                        changed.push((name, value != 0));
                    }
                } else if ev.event_type() == EventType::ABSOLUTE {
                    match code as usize {
                        ABS_HAT0X => {
                            changed.push(("left", value < 0));
                            changed.push(("right", value > 0));
                        }
                        ABS_HAT0Y => {
                            changed.push(("up", value < 0));
                            changed.push(("down", value > 0));
                        }
                        ABS_X => sticks[0] = norm(0, value),
                        ABS_Y => sticks[1] = norm(1, value),
                        ABS_RX => sticks[2] = norm(2, value),
                        ABS_RY => sticks[3] = norm(3, value),
                        ABS_Z | ABS_RZ | ABS_BRAKE | ABS_GAS => {
                            let left = matches!(code as usize, ABS_Z | ABS_BRAKE);
                            let v = (value as f32 / if left { max_l } else { max_r }).clamp(0.0, 1.0);
                            let i = if left { 0 } else { 1 };
                            if (v - trig[i]).abs() >= 0.02 || (v == 0.0 && trig[i] != 0.0) || (v == 1.0 && trig[i] != 1.0) {
                                trig[i] = v;
                                let side = if left { "l2" } else { "r2" };
                                let _ = app.emit("pad-trigger", TriggerMsg { id: pad.id.clone(), side, value: v });
                                changed.push((side, v > 0.5));
                            }
                        }
                        _ => {}
                    }
                }
            }

            // Um aviso por leitura e por analógico, a partir de meio passo do Sony (1/255): o ruído fino do xpad fica de fora.
            for (k, side) in [(0, "l"), (2, "r")] {
                let moved = (sticks[k] - sent[k]).abs().max((sticks[k + 1] - sent[k + 1]).abs());
                if moved >= 0.004 {
                    shared.live.lock().unwrap().sticks.insert(pad.id.clone(), sticks);
                    sent[k] = sticks[k];
                    sent[k + 1] = sticks[k + 1];
                    let msg = StickMsg { id: pad.id.clone(), side, x: sticks[k], y: sticks[k + 1] };
                    let _ = app.emit("pad-stick", msg);
                }
            }

            for (name, down) in changed {
                let was = pressed.contains(name);
                if down == was {
                    continue;
                }
                if down {
                    pressed.insert(name);
                } else {
                    pressed.remove(name);
                }
                let _ = app.emit("pad-button", ButtonMsg { id: pad.id.clone(), button: name, pressed: down });
            }

            // Combinação segurada por meio segundo mostra o overlay.
            let combo = shared.store.lock().unwrap().settings.combo.clone();
            let all = !combo.is_empty() && combo.iter().all(|c| pressed.contains(c.as_str()));
            if all && !combo_held {
                combo_held = true;
                let gen = combo_gen.fetch_add(1, Ordering::SeqCst) + 1;
                let (flag, app) = (combo_gen.clone(), app.clone());
                thread::spawn(move || {
                    thread::sleep(Duration::from_millis(500));
                    if flag.load(Ordering::SeqCst) == gen {
                        overlay::toggle(&app);
                    }
                });
            } else if !all && combo_held {
                combo_held = false;
                combo_gen.fetch_add(1, Ordering::SeqCst);
            }
        }
        let mut live = shared.live.lock().unwrap();
        live.readers.remove(&pad.id);
        live.sticks.remove(&pad.id);
    });
}

/// Clone genérico: acelerômetro sempre zerado (um controle real sente a gravidade).
fn check_motion(shared: &Arc<Shared>, pad: &Pad) {
    let Some(path) = pad.motion.clone() else { return };
    let (shared, id) = (shared.clone(), pad.id.clone());
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(2));
        let Ok(dev) = Device::open(&path) else { return };
        let Ok(abs) = dev.get_abs_state() else { return };
        let dead = abs[ABS_X].value == 0 && abs[ABS_Y].value == 0 && abs[ABS_Z].value == 0;
        shared.live.lock().unwrap().gyro_dead.insert(id, dead);
    });
}

pub fn rumble(path: &Path, ms: u16) -> Result<(), String> {
    let mut dev = Device::open(path).map_err(|e| e.to_string())?;
    let data = FFEffectData {
        direction: 0,
        trigger: FFTrigger { button: 0, interval: 0 },
        replay: FFReplay { length: ms, delay: 0 },
        kind: FFEffectKind::Rumble { strong_magnitude: 0xc000, weak_magnitude: 0xa000 },
    };
    let mut effect = dev.upload_ff_effect(data).map_err(|e| e.to_string())?;
    effect.play(1).map_err(|e| e.to_string())?;
    thread::sleep(Duration::from_millis(ms as u64 + 60));
    Ok(())
}
