# Eniu para escritorio (prototipo)

El panel web de Eniu como programa instalado, hecho con [Tauri 2](https://v2.tauri.app).
Habla con el mismo backend de siempre. Hoy agrega una sola cosa que el
navegador no puede hacer: **imprimir la comanda directo en la térmica**, sin el
diálogo de impresión.

Pensado para equipos modestos (Windows 10, 4 GB de RAM): usa el WebView2 que
ya trae Windows en lugar de cargar su propio navegador, y el binario se compila
optimizado por tamaño.

## Cómo está hecho

- `src-tauri/`: el programa en Rust.
  - `src/lib.rs`: la ventana, los comandos y los enlaces de fuera (el menú
    público, los términos) que se abren en el navegador del equipo.
  - `src/printing.rs`: `list_printers` y `print_raw`. En Windows manda los
    bytes en crudo ("RAW") a la cola de impresión con winspool, como cualquier
    punto de venta: sirve con la impresora por USB, red o Bluetooth, siempre
    que esté instalada en Windows. En macOS y Linux usa CUPS (`lp -o raw`).
  - `tauri.conf.json`: empaqueta `client/eniu/dist`; instalador NSIS por
    usuario (sin permisos de administrador) que instala WebView2 si falta.
- El panel (`client/eniu`) detecta el programa (`src/desktop/desktop.js`).
  En **Pedidos → Impresión de comandas** aparece "Impresora de este equipo":
  con una elegida, la comanda (y la impresión al aceptar, y las estaciones)
  sale directo en ESC/POS (`printing/escpos.js`, 48 columnas en 80 mm y 32 en
  58 mm, acentos en PC850). Si la impresora falla, sale con el diálogo para no
  perder la comanda. En el navegador nada cambia.
- El backend acepta siempre los orígenes del programa
  (`http://tauri.localhost` en Windows, `tauri://localhost` en macOS y Linux).

## Instalador de Windows

Cada pull request que toca `desktop/` o `client/eniu/` corre el workflow
**Escritorio** en Windows: pruebas y clippy del código en Rust y el
instalador. Se descarga desde la página del run, en *Artifacts*
(`eniu-desktop-windows`, un `.exe`).

El instalador no va firmado todavía: Windows muestra "Windows protegió tu PC";
se instala con *Más información → Ejecutar de todas formas*.

## Desarrollar

Necesitas Node 22, Rust estable y, en Linux, las dependencias de Tauri
(`libwebkit2gtk-4.1-dev` y compañía).

```bash
npm install
npm --prefix ../../client/eniu install
npm run dev
```

`npm run dev` levanta el panel con Vite y abre el programa encima. Para un
binario de prueba contra un backend local:

```bash
VITE_API_URL=http://127.0.0.1:5000/api npx tauri build --debug --no-bundle
```

`npm run icons` regenera los íconos desde el de la app móvil.

## Limitaciones del prototipo

- Sólo acceso con correo: Google no reconoce el origen del programa, así que
  el botón no aparece.
- Sin actualizaciones automáticas ni firma.
- El corte de caja y las demás impresiones siguen con el diálogo; sólo la
  comanda va directo.
