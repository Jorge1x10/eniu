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

## Instalarlo en Windows

1. Descarga `Eniu_<versión>_x64-setup.exe`:
   - versión publicada: <https://github.com/Jorge1x10/eniu/releases/latest>;
   - versión de prueba de un pull request: en la página del run del workflow
     **Escritorio**, sección *Artifacts* (`eniu-desktop-windows`, un `.zip`
     con el `.exe`; hay que entrar a GitHub).
2. Ábrelo. Como el instalador no va firmado todavía, Windows muestra
   "Windows protegió tu PC": *Más información → Ejecutar de todas formas*.
3. Se instala para el usuario de Windows, sin permisos de administrador. Si
   al equipo le falta WebView2 (Windows 10 sin actualizar), el instalador lo
   baja e instala.
4. Abre **Eniu** desde el menú Inicio y entra con tu correo.
5. Para imprimir directo: Pedidos → Impresión de comandas → "Impresora de
   este equipo", elige la térmica (debe estar instalada en Windows), el ancho
   del papel e "Imprimir una prueba".

## Actualizaciones automáticas

El programa pregunta al abrir, y cada 6 horas, si hay una versión nueva en
<https://github.com/Jorge1x10/eniu/releases/latest/download/latest.json>. Si
la hay, muestra "Hay una versión nueva de Eniu" con **Actualizar y
reiniciar** y **Más tarde**: nunca se instala solo, para no reiniciar a mitad
del servicio. Descarga el instalador, revisa su firma con la llave pública que
trae el programa (una firma que no coincide se rechaza) y lo corre en modo
pasivo (sólo una barra de progreso).

Un build sin llave pública en `tauri.conf.json` no busca actualizaciones.

### Crear la llave (una sola vez)

En tu computadora, en esta carpeta:

```bash
npm install
npx tauri signer generate -w ~/.tauri/eniu-updater.key
```

- Pide una contraseña. **Guarda el archivo `eniu-updater.key` y la
  contraseña en tu gestor de contraseñas:** si se pierden, los programas ya
  instalados no podrán recibir más actualizaciones (habría que reinstalarlos).
- En GitHub: *Settings → Secrets and variables → Actions → New repository
  secret*:
  - `TAURI_SIGNING_PRIVATE_KEY`: el contenido de `eniu-updater.key`;
  - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: la contraseña.
- El contenido de `eniu-updater.key.pub` (la llave pública, no es secreta) va
  en `plugins.updater.pubkey` de `src-tauri/tauri.conf.json`.

### Publicar una versión

1. Sube `version` en `src-tauri/tauri.conf.json` (por ejemplo `0.2.0`) y
   llévalo a `main`.
2. *Actions → Publicar escritorio → Run workflow*, con una nota de qué cambió.
3. El workflow construye y firma el instalador, arma `latest.json`
   (`scripts/latest-json.mjs`) y crea el release `escritorio-v0.2.0`. Desde
   ese momento los programas instalados ofrecen la actualización.

No publiques otros releases en este repositorio como "latest": el programa
lee el `latest.json` del release más reciente.

## Pruebas en cada pull request

Cada pull request que toca `desktop/` o `client/eniu/` corre el workflow
**Escritorio** en Windows: pruebas y clippy del código en Rust y el
instalador (sin archivos de actualización: esos sólo los firma el workflow de
publicación).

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
- El instalador no va firmado (SmartScreen avisa al instalar).
- El corte de caja y las demás impresiones siguen con el diálogo; sólo la
  comanda va directo.
