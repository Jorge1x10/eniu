//! Eniu para escritorio: el mismo panel web, empaquetado, con lo que sólo un
//! programa instalado puede hacer. Por ahora, imprimir la comanda directo en
//! la térmica, sin el diálogo de impresión.
//!
//! El panel habla con el mismo backend de siempre. Más adelante este programa
//! podrá guardar datos del punto de venta en el equipo.

mod printing;

use tauri::webview::NewWindowResponse;
use tauri::{Url, WebviewUrl, WebviewWindowBuilder};

/// Las impresoras instaladas en el equipo.
#[tauri::command]
async fn list_printers() -> Result<Vec<printing::Printer>, String> {
    tauri::async_runtime::spawn_blocking(printing::list).await.map_err(|e| e.to_string())?
}

/// Manda los bytes (ESC/POS) tal cual a la impresora, sin diálogo.
#[tauri::command]
async fn print_raw(printer: String, data: Vec<u8>) -> Result<(), String> {
    printing::validate_job(&printer, &data)?;
    tauri::async_runtime::spawn_blocking(move || printing::print(&printer, &data))
        .await
        .map_err(|e| e.to_string())?
}

/// Lo que se queda dentro del programa: el panel empaquetado (o el servidor de
/// Vite al desarrollar) y las páginas en blanco que usa para imprimir.
fn is_internal(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" | "data" => true,
        "http" | "https" => matches!(url.host_str(), Some("tauri.localhost" | "localhost" | "127.0.0.1")),
        _ => false,
    }
}

/// Un enlace de fuera (el menú público, la ayuda, los términos) se abre en el
/// navegador del equipo, no encima del panel.
fn open_outside(url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![list_printers, print_raw])
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Eniu")
                .inner_size(1280.0, 760.0)
                .min_inner_size(960.0, 600.0)
                .maximized(true)
                .on_navigation(|url| {
                    if is_internal(url) {
                        return true;
                    }
                    open_outside(url);
                    false
                })
                .on_new_window(|url, _features| {
                    open_outside(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar Eniu");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distingue_el_panel_de_los_enlaces_de_fuera() {
        for inside in ["http://tauri.localhost/dashboard/pedidos", "tauri://localhost/", "http://localhost:5173/", "about:blank"] {
            assert!(is_internal(&Url::parse(inside).unwrap()), "{inside}");
        }
        for outside in ["https://eniu.app/m/cafe-luna", "https://evil.tauri.localhost.example.com/", "mailto:hola@eniu.app"] {
            assert!(!is_internal(&Url::parse(outside).unwrap()), "{outside}");
        }
    }
}
