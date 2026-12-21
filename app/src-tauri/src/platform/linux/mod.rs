// Linux: controles pelo sysfs e pelo evdev; luz pelo systemd-logind; Bluetooth pelo BlueZ; diagnóstico e regra udev;
// XWayland e portal de atalhos no Wayland.
mod bluetooth;
mod desktop;
mod diag;
mod pads;
mod sysfs;
mod wayland;

pub use bluetooth::Bluetooth;
pub use desktop::Desktop;
pub use diag::Diag;
pub use pads::{Handle, Pads};

pub const FEATURES: super::Features = super::Features { bt_pairing: true, bt_power: true, access_rule: true, linux_tips: true };
