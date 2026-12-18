// Controles no Linux: descoberta e bateria pelo sysfs, entrada e vibração pelo evdev, luz pelo systemd-logind.
use super::sysfs::{driver, has_bit, hex, read};
use crate::pads::model::{display_name, is_nintendo, kind_of, nobat_hint};
use crate::pads::{Battery, Pad, PadBackend, PadEvent, PadInput};
use evdev::{Device, EventType, FFEffectData, FFEffectKind, FFReplay, FFTrigger};
use std::fs;
use std::path::PathBuf;
use std::thread;
use std::time::Duration;

pub(super) const BTN_GAMEPAD: usize = 0x130;
pub(super) const ABS_X: usize = 0x00;
const ABS_Y: usize = 0x01;
const ABS_Z: usize = 0x02;
const ABS_RX: usize = 0x03;
const ABS_RY: usize = 0x04;
const ABS_RZ: usize = 0x05;
const ABS_GAS: usize = 0x09;
const ABS_BRAKE: usize = 0x0a;
const ABS_HAT0X: usize = 0x10;
const ABS_HAT0Y: usize = 0x11;
/// Eixos dos analógicos na ordem de PadEvent::Stick (lx, ly, rx, ry).
const STICK_AXES: [usize; 4] = [ABS_X, ABS_Y, ABS_RX, ABS_RY];

/// Onde o controle está no sistema.
#[derive(Clone, Debug)]
pub struct Handle {
    /// /dev/input/eventN dos botões e analógicos.
    event: PathBuf,
    /// /dev/input/eventN dos sensores de movimento, quando são um dispositivo à parte.
    motion: Option<PathBuf>,
    /// Pasta do dispositivo HID no sysfs (bateria e luzes).
    hid: PathBuf,
    /// Pasta da luz RGB no sysfs.
    led: Option<PathBuf>,
    /// Driver xpad: BTN_X/BTN_Y seguem a posição dos botões do Xbox (ver button_name).
    xpad: bool,
}

pub struct Pads;

impl PadBackend for Pads {
    type Input = EvdevInput;

    fn list() -> Vec<Pad> {
        let mut pads = Vec::new();
        let mut motions: Vec<(PathBuf, PathBuf)> = Vec::new();
        let Ok(dir) = fs::read_dir("/sys/class/input") else { return pads };

        for entry in dir.flatten() {
            let node = entry.file_name().to_string_lossy().to_string();
            if !node.starts_with("event") {
                continue;
            }
            let input = entry.path().join("device");
            let raw = read(&input.join("name")).unwrap_or_default();
            let Ok(hid) = fs::canonicalize(input.join("device")) else { continue };
            let dev = PathBuf::from("/dev/input").join(&node);

            if raw.ends_with("Motion Sensors") {
                motions.push((hid, dev));
                continue;
            }
            // Sensores de movimento dos controles Nintendo: mesmo fabricante e modelo do controle, mas não são ele.
            if raw.ends_with(" IMU") {
                continue;
            }
            let vendor = hex(&input.join("id/vendor"));
            let product = hex(&input.join("id/product"));
            let keys = read(&input.join("capabilities/key")).unwrap_or_default();
            let abs = read(&input.join("capabilities/abs")).unwrap_or_default();
            // Joy-Con entra pelo modelo: o esquerdo não tem A/B/X/Y (BTN_GAMEPAD) e o direito usa só o analógico da direita.
            let joycon = vendor == 0x057e && matches!(product, 0x2006 | 0x2007);
            if !joycon && (!has_bit(&keys, BTN_GAMEPAD) || !has_bit(&abs, ABS_X)) {
                continue;
            }

            let bus = match hex(&input.join("id/bustype")) {
                0x05 => "bluetooth",
                0x03 => "usb",
                _ => "other",
            };
            let mac = read(&input.join("uniq"))
                .filter(|u| u.len() == 17 && u.contains(':'))
                .map(|u| u.to_uppercase());
            let kind = kind_of(vendor, product, &raw);
            let id = mac.clone().unwrap_or_else(|| format!("{vendor:04x}:{product:04x}:{node}"));
            let ff = read(&input.join("capabilities/ff")).unwrap_or_default();
            let led = fs::read_dir(hid.join("leds")).ok().and_then(|d| {
                d.flatten().map(|e| e.path()).find(|p| p.to_string_lossy().ends_with(":rgb:indicator"))
            });
            let driver = driver(&hid).unwrap_or_default();

            pads.push(Pad {
                id,
                name: display_name(vendor, product, kind, &raw),
                kind,
                bus,
                mac,
                rumble: ff.split_whitespace().any(|w| w != "0"),
                light: led.is_some(),
                nobat: nobat_hint(vendor, kind, bus, &driver),
                handle: Handle { event: dev, motion: None, hid, led, xpad: driver == "xpad" },
            });
        }

        for pad in pads.iter_mut() {
            let h = &mut pad.handle;
            h.motion = motions.iter().find(|(hid, _)| *hid == h.hid).map(|(_, dev)| dev.clone());
        }
        pads
    }

    fn battery(pad: &Pad) -> Option<Battery> {
        let dir = fs::read_dir(pad.handle.hid.join("power_supply")).ok()?.flatten().next()?.path();
        let status = match read(&dir.join("status")).as_deref() {
            Some("Charging") => "charging",
            Some("Discharging") => "discharging",
            Some("Full") | Some("Not charging") => "full",
            _ => "unknown",
        };
        if let Some(pct) = read(&dir.join("capacity")).and_then(|s| s.parse::<u8>().ok()) {
            return Some(Battery { pct: pct.min(100), status, approx: false });
        }
        let pct = match read(&dir.join("capacity_level")).as_deref() {
            Some("Full") => 100,
            Some("High") => 80,
            Some("Normal") => 55,
            Some("Low") => 20,
            Some("Critical") => 5,
            _ => return None,
        };
        Some(Battery { pct, status, approx: true })
    }

    fn open_input(pad: &Pad) -> Result<EvdevInput, String> {
        EvdevInput::open(pad)
    }

    fn motion_dead(pad: &Pad) -> Option<bool> {
        let dev = Device::open(pad.handle.motion.as_ref()?).ok()?;
        let abs = dev.get_abs_state().ok()?;
        Some(abs[ABS_X].value == 0 && abs[ABS_Y].value == 0 && abs[ABS_Z].value == 0)
    }

    fn rumble(pad: &Pad, ms: u16) -> Result<(), String> {
        let mut dev = Device::open(&pad.handle.event).map_err(|e| e.to_string())?;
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

    /// Quem escreve no sysfs é o systemd-logind (SetBrightness), que permite isso ao usuário da sessão ativa:
    /// não precisa de regra udev nem de root.
    fn blink(pad: &Pad) {
        let Some(led) = &pad.handle.led else { return };
        let Some(name) = led.file_name().map(|n| n.to_string_lossy().to_string()) else { return };
        let Some(orig) = read(&led.join("brightness")).and_then(|s| s.parse::<u32>().ok()) else { return };
        let max = read(&led.join("max_brightness")).and_then(|s| s.parse::<u32>().ok()).unwrap_or(255);
        let Ok(conn) = zbus::blocking::Connection::system() else { return };
        let Ok(session) = zbus::blocking::Proxy::new(
            &conn,
            "org.freedesktop.login1",
            "/org/freedesktop/login1/session/auto",
            "org.freedesktop.login1.Session",
        ) else {
            return;
        };
        let set = |v: u32| session.call::<_, _, ()>("SetBrightness", &("leds", name.as_str(), v)).is_ok();
        for _ in 0..3 {
            if !set(0) {
                return;
            }
            thread::sleep(Duration::from_millis(180));
            set(max);
            thread::sleep(Duration::from_millis(180));
        }
        set(orig);
    }
}

/// Entrada de um controle pelo evdev.
pub struct EvdevInput {
    dev: Device,
    /// (mínimo, máximo) de cada analógico: Sony vai de 0 a 255; xpad de -32768 a 32767.
    ranges: [(f32, f32); 4],
    /// Máximo de cada gatilho (esquerdo, direito).
    trigger_max: [f32; 2],
    sticks: [f32; 4],
    xbox: bool,
    nintendo: bool,
}

impl EvdevInput {
    fn open(pad: &Pad) -> Result<Self, String> {
        let dev = Device::open(&pad.handle.event).map_err(|e| e.to_string())?;
        let abs = dev.get_abs_state().ok();
        let max = |axis: usize| abs.as_ref().map(|a| a[axis].maximum).filter(|m| *m > 0).unwrap_or(255) as f32;
        let range = |axis: usize| {
            abs.as_ref()
                .map(|a| (a[axis].minimum as f32, a[axis].maximum as f32))
                .filter(|(lo, hi)| hi > lo)
                .unwrap_or((0.0, 255.0))
        };
        let ranges = STICK_AXES.map(range);
        let mut sticks = [0.0; 4];
        if let Some(a) = &abs {
            for (i, axis) in STICK_AXES.into_iter().enumerate() {
                sticks[i] = normalize(ranges[i], a[axis].value);
            }
        }
        Ok(Self {
            dev,
            ranges,
            trigger_max: [max(ABS_Z), max(ABS_RZ)],
            sticks,
            xbox: pad.kind == "xbox" || pad.handle.xpad,
            nintendo: is_nintendo(pad.kind),
        })
    }

    fn absolute(&mut self, axis: usize, value: i32, out: &mut Vec<PadEvent>) {
        match axis {
            ABS_HAT0X => {
                out.push(PadEvent::Button("left", value < 0));
                out.push(PadEvent::Button("right", value > 0));
            }
            ABS_HAT0Y => {
                out.push(PadEvent::Button("up", value < 0));
                out.push(PadEvent::Button("down", value > 0));
            }
            ABS_Z | ABS_BRAKE => out.push(PadEvent::Trigger(0, (value as f32 / self.trigger_max[0]).clamp(0.0, 1.0))),
            ABS_RZ | ABS_GAS => out.push(PadEvent::Trigger(1, (value as f32 / self.trigger_max[1]).clamp(0.0, 1.0))),
            _ => {
                if let Some(i) = STICK_AXES.iter().position(|a| *a == axis) {
                    self.sticks[i] = normalize(self.ranges[i], value);
                    out.push(PadEvent::Stick(i, self.sticks[i]));
                }
            }
        }
    }
}

impl PadInput for EvdevInput {
    fn sticks(&self) -> [f32; 4] {
        self.sticks
    }

    fn read(&mut self) -> Option<Vec<PadEvent>> {
        let raw: Vec<_> = self.dev.fetch_events().ok()?.collect();
        let mut out = Vec::new();
        for ev in raw {
            match ev.event_type() {
                EventType::KEY => {
                    if let Some(name) = button_name(ev.code(), self.xbox, self.nintendo) {
                        out.push(PadEvent::Button(name, ev.value() != 0));
                    }
                }
                EventType::ABSOLUTE => self.absolute(ev.code() as usize, ev.value(), &mut out),
                _ => {}
            }
        }
        Some(out)
    }
}

/// Valor cru do eixo para -1 a 1.
fn normalize((lo, hi): (f32, f32), value: i32) -> f32 {
    ((value as f32 - lo) / (hi - lo) * 2.0 - 1.0).clamp(-1.0, 1.0)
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
