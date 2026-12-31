//! Descargas del panel (los QR de las mesas, el del menú, el de pedidos para
//! llevar) dentro del programa: el WebView no tiene barra de descargas, así
//! que el panel manda los bytes y aquí se guardan en la carpeta Descargas.

use std::path::{Path, PathBuf};

/// Un archivo de descarga no puede ser enorme: un QR pesa unos KB.
pub const MAX_DOWNLOAD_BYTES: usize = 20 * 1024 * 1024;

/// Sólo el nombre, sin carpetas ni caracteres que Windows no acepta.
pub fn safe_name(name: &str) -> Result<String, String> {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    let cleaned: String = base
        .chars()
        .map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c })
        .collect();
    let cleaned = cleaned.trim().trim_matches('.').to_string();
    if cleaned.is_empty() {
        return Err("El archivo no tiene nombre.".into());
    }
    Ok(cleaned.chars().take(120).collect())
}

/// `qr.png`, `qr (1).png`, `qr (2).png`… sin pisar lo que ya existe.
pub fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let candidate = dir.join(name);
    if !candidate.exists() {
        return candidate;
    }
    let (stem, ext) = match name.rfind('.') {
        Some(dot) if dot > 0 => (&name[..dot], &name[dot..]),
        _ => (name, ""),
    };
    (1..)
        .map(|n| dir.join(format!("{stem} ({n}){ext}")))
        .find(|path| !path.exists())
        .expect("siempre hay un nombre libre")
}

pub fn save(dir: &Path, name: &str, data: &[u8]) -> Result<PathBuf, String> {
    if data.is_empty() {
        return Err("El archivo está vacío.".into());
    }
    if data.len() > MAX_DOWNLOAD_BYTES {
        return Err("El archivo es demasiado grande.".into());
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = unique_path(dir, &safe_name(name)?);
    std::fs::write(&path, data).map_err(|e| format!("No pudimos guardar el archivo: {e}"))?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limpia_el_nombre() {
        assert_eq!(safe_name("mesa-4.png").unwrap(), "mesa-4.png");
        assert_eq!(safe_name("../../Windows/system32/x.dll").unwrap(), "x.dll");
        assert_eq!(safe_name("C:\\Users\\a\\qr:menú?.png").unwrap(), "qr_menú_.png");
        assert!(safe_name("..").is_err());
        assert!(safe_name("   ").is_err());
    }

    #[test]
    fn guarda_sin_pisar() {
        let dir = std::env::temp_dir().join(format!("eniu-descargas-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let first = save(&dir, "qr-luna.png", b"uno").unwrap();
        let second = save(&dir, "qr-luna.png", b"dos").unwrap();
        assert_eq!(first.file_name().unwrap(), "qr-luna.png");
        assert_eq!(second.file_name().unwrap(), "qr-luna (1).png");
        assert_eq!(std::fs::read(&first).unwrap(), b"uno");
        assert_eq!(std::fs::read(&second).unwrap(), b"dos");
        assert!(save(&dir, "vacio.png", b"").is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
