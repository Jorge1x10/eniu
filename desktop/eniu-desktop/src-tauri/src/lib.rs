//! Eniu para escritorio: el mismo panel web, empaquetado, con lo que sólo un
//! programa instalado puede hacer. Por ahora, imprimir la comanda directo en
//! la térmica, sin el diálogo de impresión.
//!
//! El panel habla con el mismo backend de siempre. Más adelante este programa
//! podrá guardar datos del punto de venta en el equipo.

mod downloads;
mod printing;

use tauri::webview::NewWindowResponse;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};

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

/// Guarda un archivo del panel (p. ej. un QR) en la carpeta Descargas y abre
/// el Explorador con el archivo marcado. Devuelve la ruta donde quedó.
#[tauri::command]
async fn save_download(app: tauri::AppHandle, name: String, data: Vec<u8>) -> Result<String, String> {
    // Windows y macOS siempre la tienen; un Linux sin escritorio configurado,
    // no: ahí va a `~/Downloads`.
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir().map(|home| home.join("Downloads")))
        .map_err(|_| "No encontramos la carpeta Descargas.".to_string())?;
    let path = tauri::async_runtime::spawn_blocking(move || downloads::save(&dir, &name, &data))
        .await
        .map_err(|e| e.to_string())??;
    let _ = tauri_plugin_opener::reveal_item_in_dir(&path);
    Ok(path.to_string_lossy().into_owned())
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

/// La llave pública con la que se firman las actualizaciones, si el programa la trae.
fn updater_pubkey(config: &tauri::Config) -> Option<String> {
    config
        .plugins
        .0
        .get("updater")
        .and_then(|updater| updater.get("pubkey"))
        .and_then(|key| key.as_str())
        .map(str::trim)
        .filter(|key| !key.is_empty())
        .map(str::to_string)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![list_printers, print_raw, save_download])
        .setup(|app| {
            // Actualizaciones sólo con la llave pública puesta: un build sin
            // ella (desarrollo, pruebas) no busca ni instala nada.
            #[cfg(desktop)]
            if updater_pubkey(app.config()).is_some() {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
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
    fn sin_llave_publica_no_hay_actualizaciones() {
        let mut config: tauri::Config = serde_json::from_value(serde_json::json!({ "identifier": "app.eniu.test" })).unwrap();
        assert_eq!(updater_pubkey(&config), None);
        config.plugins.0.insert("updater".into(), serde_json::json!({ "pubkey": "  ", "endpoints": [] }));
        assert_eq!(updater_pubkey(&config), None);
        config.plugins.0.insert("updater".into(), serde_json::json!({ "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ=", "endpoints": [] }));
        assert_eq!(updater_pubkey(&config).as_deref(), Some("dW50cnVzdGVkIGNvbW1lbnQ="));
    }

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
