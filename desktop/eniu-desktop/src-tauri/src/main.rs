// Sin ventana de consola en Windows (en release).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    eniu_desktop_lib::run()
}
