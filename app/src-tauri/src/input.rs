// Entrada dos controles para a interface: botões, gatilhos e analógicos viram eventos, e a combinação segurada
// chama o overlay. A leitura em si vem do sistema (PadBackend::open_input).
use crate::pads::{Pad, PadBackend, PadEvent, PadInput};
use crate::platform::Pads;
use crate::{overlay, Shared};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

/// Nomes dos lados dos gatilhos e analógicos na interface.
const TRIGGERS: [&str; 2] = ["l2", "r2"];
const STICKS: [(usize, &str); 2] = [(0, "l"), (2, "r")];
/// Menor mudança de gatilho que vale um aviso.
const TRIGGER_STEP: f32 = 0.02;
/// Menor movimento de analógico que vale um aviso: meio passo do Sony (1/255); o ruído fino do xpad fica de fora.
const STICK_STEP: f32 = 0.004;
/// Quanto a combinação precisa ficar segurada para mostrar o overlay.
const COMBO_HOLD: Duration = Duration::from_millis(500);
/// Os botões da combinação precisam descer juntos, dentro deste intervalo. Um botão que ficou marcado como apertado
/// (um aviso de soltar perdido) não transforma cada toque no outro botão, durante o jogo, num overlay.
const COMBO_WINDOW: Duration = Duration::from_secs(1);
/// Espera antes de olhar o sensor de movimento, para ele já ter dado a primeira leitura.
const MOTION_CHECK_DELAY: Duration = Duration::from_secs(2);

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

/// Lê o controle numa thread própria até ele sair.
pub fn spawn(app: AppHandle, pad: Pad) {
    thread::spawn(move || {
        let shared = app.state::<Arc<Shared>>().inner().clone();
        let input = Pads::open_input(&pad);
        shared.live.lock().unwrap().input_ok.insert(pad.id.clone(), input.is_ok());
        let Ok(mut input) = input else { return };
        check_motion(&shared, &pad);

        let mut reader = Reader::new(app, shared.clone(), pad.id.clone(), input.sticks());
        while let Some(events) = input.read() {
            reader.handle(events);
        }
        let mut live = shared.live.lock().unwrap();
        live.readers.remove(&pad.id);
        live.sticks.remove(&pad.id);
    });
}

/// Clone genérico: acelerômetro sempre zerado.
fn check_motion(shared: &Arc<Shared>, pad: &Pad) {
    let (shared, pad) = (shared.clone(), pad.clone());
    thread::spawn(move || {
        thread::sleep(MOTION_CHECK_DELAY);
        if let Some(dead) = Pads::motion_dead(&pad) {
            shared.live.lock().unwrap().gyro_dead.insert(pad.id, dead);
        }
    });
}

/// Estado da entrada de um controle e os avisos que ela gera.
struct Reader {
    app: AppHandle,
    shared: Arc<Shared>,
    id: String,
    sticks: [f32; 4],
    /// Última posição avisada de cada analógico.
    sent: [f32; 4],
    triggers: [f32; 2],
    /// Botões apertados e quando desceram.
    pressed: HashMap<&'static str, Instant>,
    combo_held: bool,
    /// Muda a cada vez que a combinação começa ou termina; o aviso atrasado só vale se ela não mudou.
    combo_gen: Arc<AtomicU64>,
}

impl Reader {
    fn new(app: AppHandle, shared: Arc<Shared>, id: String, sticks: [f32; 4]) -> Self {
        shared.live.lock().unwrap().sticks.insert(id.clone(), sticks);
        let reader = Self {
            app,
            shared,
            id,
            sticks,
            sent: sticks,
            triggers: [0.0; 2],
            pressed: HashMap::new(),
            combo_held: false,
            combo_gen: Arc::new(AtomicU64::new(0)),
        };
        for (k, side) in STICKS {
            reader.emit_stick(k, side);
        }
        reader
    }

    fn handle(&mut self, events: Vec<PadEvent>) {
        let mut changed: Vec<(&'static str, bool)> = Vec::new();
        for ev in events {
            match ev {
                PadEvent::Button(name, down) => changed.push((name, down)),
                PadEvent::Stick(i, v) => self.sticks[i] = v,
                PadEvent::Trigger(i, v) => {
                    if self.trigger_moved(i, v) {
                        self.triggers[i] = v;
                        let msg = TriggerMsg { id: self.id.clone(), side: TRIGGERS[i], value: v };
                        let _ = self.app.emit("pad-trigger", msg);
                        changed.push((TRIGGERS[i], v > 0.5));
                    }
                }
            }
        }
        self.send_sticks();
        self.send_buttons(changed);
        self.check_combo();
    }

    /// Vale aviso: um passo de TRIGGER_STEP, ou chegou ao fim do curso.
    fn trigger_moved(&self, i: usize, v: f32) -> bool {
        let last = self.triggers[i];
        (v - last).abs() >= TRIGGER_STEP || (v == 0.0 && last != 0.0) || (v == 1.0 && last != 1.0)
    }

    /// Um aviso por leitura e por analógico.
    fn send_sticks(&mut self) {
        for (k, side) in STICKS {
            let moved = (self.sticks[k] - self.sent[k]).abs().max((self.sticks[k + 1] - self.sent[k + 1]).abs());
            if moved >= STICK_STEP {
                self.shared.live.lock().unwrap().sticks.insert(self.id.clone(), self.sticks);
                self.sent[k] = self.sticks[k];
                self.sent[k + 1] = self.sticks[k + 1];
                self.emit_stick(k, side);
            }
        }
    }

    fn emit_stick(&self, k: usize, side: &'static str) {
        let msg = StickMsg { id: self.id.clone(), side, x: self.sticks[k], y: self.sticks[k + 1] };
        let _ = self.app.emit("pad-stick", msg);
    }

    fn send_buttons(&mut self, changed: Vec<(&'static str, bool)>) {
        for (name, down) in changed {
            // Um aviso repetido de "apertado" não muda a hora em que o botão desceu.
            let changed = if down {
                let new = !self.pressed.contains_key(name);
                if new {
                    self.pressed.insert(name, Instant::now());
                }
                new
            } else {
                self.pressed.remove(name).is_some()
            };
            if changed {
                let _ = self.app.emit("pad-button", ButtonMsg { id: self.id.clone(), button: name, pressed: down });
            }
        }
    }

    /// Combinação apertada junta (COMBO_WINDOW) e segurada por COMBO_HOLD mostra o overlay.
    fn check_combo(&mut self) {
        let combo = self.shared.store.lock().unwrap().settings.combo.clone();
        let times: Option<Vec<Instant>> = combo.iter().map(|c| self.pressed.get(c.as_str()).copied()).collect();
        let all = match times {
            Some(t) if !t.is_empty() => {
                let (first, last) = (t.iter().min().unwrap(), t.iter().max().unwrap());
                last.duration_since(*first) <= COMBO_WINDOW
            }
            _ => false,
        };
        if all == self.combo_held {
            return;
        }
        self.combo_held = all;
        let gen = self.combo_gen.fetch_add(1, Ordering::SeqCst) + 1;
        if all {
            let (flag, app) = (self.combo_gen.clone(), self.app.clone());
            thread::spawn(move || {
                thread::sleep(COMBO_HOLD);
                if flag.load(Ordering::SeqCst) == gen {
                    overlay::toggle(&app);
                }
            });
        }
    }
}
