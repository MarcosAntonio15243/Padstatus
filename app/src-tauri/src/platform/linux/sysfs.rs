// Leitura dos atributos do kernel em /sys (não precisa de permissão especial).
use std::fs;
use std::path::Path;

pub fn read(p: &Path) -> Option<String> {
    fs::read_to_string(p).ok().map(|s| s.trim().to_string())
}

pub fn hex(p: &Path) -> u16 {
    read(p).and_then(|s| u16::from_str_radix(&s, 16).ok()).unwrap_or(0)
}

/// Os bitmaps de capacidades vêm em palavras hexadecimais de 64 bits, a mais alta primeiro.
pub fn has_bit(words: &str, bit: usize) -> bool {
    let words: Vec<&str> = words.split_whitespace().rev().collect();
    words
        .get(bit / 64)
        .and_then(|w| u64::from_str_radix(w, 16).ok())
        .map(|v| (v >> (bit % 64)) & 1 == 1)
        .unwrap_or(false)
}

/// Nome do driver que cuida do dispositivo ("hid-sony", "xpad"...).
pub fn driver(dev: &Path) -> Option<String> {
    fs::read_link(dev.join("driver")).ok().and_then(|d| d.file_name().map(|n| n.to_string_lossy().to_string()))
}
