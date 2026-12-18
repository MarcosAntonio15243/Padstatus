// Linux: controles pelo sysfs e pelo evdev; luz pelo systemd-logind; Bluetooth pelo BlueZ; diagnóstico e regra udev.
mod bluetooth;
mod diag;
mod pads;
mod sysfs;

pub use bluetooth::Bluetooth;
pub use diag::Diag;
pub use pads::{Handle, Pads};
