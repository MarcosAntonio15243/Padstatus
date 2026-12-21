// Diagnóstico no Windows: versão do sistema (pelo registro), dispositivos HID que parecem controle e as
// posições do XInput.
use super::hid;
use super::xinput;
use super::Pads;
use crate::diag::DiagBackend;
use crate::i18n::tr;
use crate::pads::hid::Protocol;
use crate::pads::model::kind_of;
use crate::pads::PadBackend;
use std::fmt::Write;
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};

const VERSION_KEY: &str = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
/// A partir desse build é Windows 11, embora o registro ainda diga "Windows 10" no nome.
const FIRST_WIN11_BUILD: u32 = 22000;

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Texto de um valor em HKEY_LOCAL_MACHINE.
fn reg_text(key: &str, value: &str) -> Option<String> {
    let (key, value) = (wide(key), wide(value));
    let mut buf = [0u16; 256];
    let mut size = std::mem::size_of_val(&buf) as u32;
    // SAFETY: as strings terminam em zero e `buf`/`size` descrevem um buffer válido.
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            key.as_ptr(),
            value.as_ptr(),
            RRF_RT_REG_SZ,
            std::ptr::null_mut(),
            buf.as_mut_ptr().cast(),
            &mut size,
        )
    };
    if status != ERROR_SUCCESS {
        return None;
    }
    let len = (size as usize / 2).saturating_sub(1);
    Some(String::from_utf16_lossy(&buf[..len]))
}

pub struct Diag;

impl DiagBackend for Diag {
    fn os() -> String {
        let build = reg_text(VERSION_KEY, "CurrentBuild").unwrap_or_default();
        let mut name = reg_text(VERSION_KEY, "ProductName").unwrap_or_else(|| "Windows".into());
        if build.parse::<u32>().is_ok_and(|b| b >= FIRST_WIN11_BUILD) {
            name = name.replace("Windows 10", "Windows 11");
        }
        let release = reg_text(VERSION_KEY, "DisplayVersion").unwrap_or_default();
        format!("{name} {release} · build {build}")
    }

    fn session() -> String {
        "windows".into()
    }

    fn access() -> String {
        "access: hid + xinput".into()
    }

    fn devices() -> String {
        let mut out = String::new();
        for d in hid::devices() {
            let (vendor, product) = (d.vendor_id(), d.product_id());
            let name = d.product_string().unwrap_or_default();
            let _ = writeln!(out, "\n== hid · \"{name}\"");
            let _ = writeln!(
                out,
                "id: bus {:?} vendor {vendor:04x} product {product:04x} usage {:02x}:{:02x}",
                d.bus_type(),
                d.usage_page(),
                d.usage()
            );
            let _ = writeln!(out, "serial: {}", d.serial_number().filter(|s| !s.is_empty()).unwrap_or("-"));
            let status = match Protocol::of(vendor, product) {
                Some(_) => format!("recognized as {}", kind_of(vendor, product, name)),
                None => "not recognized (no protocol for this model)".into(),
            };
            let _ = writeln!(out, "padstatus: {status}");
        }
        for pad in xinput::pads() {
            let battery = Pads::battery(&pad).map_or("-".into(), |b| format!("{}% (approx)", b.pct));
            let readable = Pads::open_input(&pad).is_ok();
            let _ = writeln!(out, "\n== {} · {}", pad.id, pad.bus);
            let _ = writeln!(out, "battery: {battery} · input readable: {}", if readable { "yes" } else { "no" });
        }
        if out.is_empty() {
            let _ = writeln!(out, "\nno controller-like devices found");
        }
        out
    }

    fn grant_access() -> Result<(), String> {
        Err(tr("unsupported", &[]))
    }
}
