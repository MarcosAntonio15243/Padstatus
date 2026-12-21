// Sem janela de console no Windows em release (não muda nada no Linux).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    padstatus_lib::run()
}
