//! Impresión directa en la térmica instalada en el equipo, sin el diálogo del
//! sistema: el panel arma la comanda en ESC/POS y aquí se manda en crudo
//! ("RAW") a la impresora. Es lo que el navegador no puede hacer.
//!
//! - Windows: la cola de impresión (winspool), como cualquier programa de
//!   punto de venta. Sirve con la impresora por USB, red o Bluetooth, siempre
//!   que esté instalada en Windows.
//! - macOS y Linux: CUPS, con `lp -o raw`.

use serde::Serialize;

#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
pub struct Printer {
    pub name: String,
    pub is_default: bool,
}

/// Un trabajo no puede ser enorme: una comanda pesa unos pocos KB.
pub const MAX_JOB_BYTES: usize = 256 * 1024;

pub fn validate_job(printer: &str, data: &[u8]) -> Result<(), String> {
    if printer.trim().is_empty() {
        return Err("Elige una impresora.".into());
    }
    if data.is_empty() {
        return Err("La comanda está vacía.".into());
    }
    if data.len() > MAX_JOB_BYTES {
        return Err("La comanda es demasiado grande.".into());
    }
    Ok(())
}

#[cfg(windows)]
mod platform {
    use super::Printer;
    use std::ffi::c_void;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Graphics::Printing::{
        ClosePrinter, EndDocPrinter, EndPagePrinter, EnumPrintersW, GetDefaultPrinterW, OpenPrinterW,
        StartDocPrinterW, StartPagePrinter, WritePrinter, DOC_INFO_1W, PRINTER_ENUM_CONNECTIONS,
        PRINTER_ENUM_LOCAL, PRINTER_HANDLE, PRINTER_INFO_4W,
    };

    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe fn from_wide(ptr: *const u16) -> String {
        if ptr.is_null() {
            return String::new();
        }
        let mut len = 0;
        while *ptr.add(len) != 0 {
            len += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len))
    }

    fn default_printer() -> Option<String> {
        unsafe {
            let mut size = 0u32;
            GetDefaultPrinterW(null_mut(), &mut size);
            if size == 0 {
                return None;
            }
            let mut buffer = vec![0u16; size as usize];
            if GetDefaultPrinterW(buffer.as_mut_ptr(), &mut size) == 0 {
                return None;
            }
            Some(from_wide(buffer.as_ptr()))
        }
    }

    pub fn list() -> Result<Vec<Printer>, String> {
        let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        let default = default_printer();
        unsafe {
            let (mut needed, mut count) = (0u32, 0u32);
            EnumPrintersW(flags, null(), 4, null_mut(), 0, &mut needed, &mut count);
            if needed == 0 {
                return Ok(Vec::new());
            }
            // Alineado para PRINTER_INFO_4W.
            let mut buffer = vec![0u64; (needed as usize).div_ceil(8)];
            if EnumPrintersW(flags, null(), 4, buffer.as_mut_ptr() as *mut u8, needed, &mut needed, &mut count) == 0 {
                return Err("No pudimos leer las impresoras de Windows.".into());
            }
            let infos = std::slice::from_raw_parts(buffer.as_ptr() as *const PRINTER_INFO_4W, count as usize);
            Ok(infos
                .iter()
                .map(|info| {
                    let name = from_wide(info.pPrinterName);
                    let is_default = default.as_deref() == Some(name.as_str());
                    Printer { name, is_default }
                })
                .collect())
        }
    }

    pub fn print(printer: &str, data: &[u8]) -> Result<(), String> {
        let name = wide(printer);
        let mut doc_name = wide("Comanda Eniu");
        let mut datatype = wide("RAW");
        unsafe {
            let mut handle = PRINTER_HANDLE { Value: null_mut() };
            if OpenPrinterW(name.as_ptr(), &mut handle, null()) == 0 {
                return Err(format!("No encontramos la impresora \"{printer}\"."));
            }
            let doc = DOC_INFO_1W { pDocName: doc_name.as_mut_ptr(), pOutputFile: null_mut(), pDatatype: datatype.as_mut_ptr() };
            let result = (|| {
                if StartDocPrinterW(handle, 1, &doc) == 0 {
                    return Err("La impresora no aceptó el trabajo.".to_string());
                }
                let mut ok = StartPagePrinter(handle) != 0;
                let mut written = 0u32;
                ok = ok && WritePrinter(handle, data.as_ptr() as *const c_void, data.len() as u32, &mut written) != 0;
                EndPagePrinter(handle);
                EndDocPrinter(handle);
                if !ok || written as usize != data.len() {
                    return Err("La impresora no recibió toda la comanda.".to_string());
                }
                Ok(())
            })();
            ClosePrinter(handle);
            result
        }
    }
}

#[cfg(not(windows))]
mod platform {
    use super::Printer;
    use std::io::Write;
    use std::process::{Command, Stdio};

    /// `lpstat -e` da los nombres de las colas; `lpstat -d`, la predeterminada.
    pub fn parse_lpstat(queues: &str, default: &str) -> Vec<Printer> {
        let default = default.rsplit(':').next().unwrap_or("").trim().to_string();
        queues
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .map(|name| Printer { name: name.to_string(), is_default: name == default })
            .collect()
    }

    fn lpstat(arg: &str) -> String {
        Command::new("lpstat")
            .arg(arg)
            .output()
            .map(|output| String::from_utf8_lossy(&output.stdout).into_owned())
            .unwrap_or_default()
    }

    pub fn list() -> Result<Vec<Printer>, String> {
        Ok(parse_lpstat(&lpstat("-e"), &lpstat("-d")))
    }

    pub fn print(printer: &str, data: &[u8]) -> Result<(), String> {
        let mut child = Command::new("lp")
            .args(["-d", printer, "-o", "raw", "-t", "Comanda Eniu"])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| "No encontramos el sistema de impresión (CUPS).".to_string())?;
        child.stdin.take().ok_or("No pudimos mandar la comanda.")?.write_all(data).map_err(|e| e.to_string())?;
        let output = child.wait_with_output().map_err(|e| e.to_string())?;
        if output.status.success() {
            Ok(())
        } else {
            let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
            Err(if detail.is_empty() { format!("La impresora \"{printer}\" no aceptó el trabajo.") } else { detail })
        }
    }
}

pub use platform::{list, print};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valida_el_trabajo() {
        assert!(validate_job("", b"x").is_err());
        assert!(validate_job("Termica", b"").is_err());
        assert!(validate_job("Termica", &vec![0; MAX_JOB_BYTES + 1]).is_err());
        assert!(validate_job("Termica", b"\x1b@hola").is_ok());
    }

    #[cfg(not(windows))]
    #[test]
    fn lee_las_colas_de_cups() {
        let printers = platform::parse_lpstat("Termica_58\nEPSON_TM_T20\n\n", "system default destination: EPSON_TM_T20\n");
        assert_eq!(
            printers,
            vec![
                Printer { name: "Termica_58".into(), is_default: false },
                Printer { name: "EPSON_TM_T20".into(), is_default: true },
            ]
        );
        assert!(platform::parse_lpstat("", "no system default destination").is_empty());
    }
}
