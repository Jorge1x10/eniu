# Roadmap de Eniu

**Meta:** que un negocio pueda administrar su restaurante por completo desde
Eniu: menú, pedidos, cocina, caja y reparto.

Cada función nace en el backend y el panel web; la app móvil la adopta
después. Las que son de pago van como límites del plan (`billing/plans.py`),
igual que los pedidos.

## Hecho

- [x] Menú digital con 13 plantillas, QR y analíticas de visitas.
- [x] Pedidos desde la mesa: QR por mesa, cuenta unificada por mesa, estados
      Recibido → Preparando → Listo, cancelar productos y cerrar la cuenta
      (`server/eniu-backend/docs/ORDERING.md`).
- [x] Panel web y app rediseñados; tablero de pedidos en vivo.
- [x] Lado del comensal en las 13 plantillas: nombre, carrito con notas,
      envío, seguimiento y cuenta de la mesa.
- [x] Notificaciones en el panel web: pedido nuevo (fijo hasta aceptarlo o
      rechazarlo), aceptado con su mesa y listo para llevar; avisos del
      navegador con la pestaña oculta.

### 1. Estadísticas de lo más pedido
- [x] Endpoint que suma pedidos aceptados por periodo, en la zona horaria del
      negocio: pedidos, unidades, ingresos, ticket promedio, productos más
      pedidos, pedidos por día y por hora (`GET /orders/stats`).
- [x] "Ventas y lo más pedido" en Analíticas del panel web.
- [x] "Pedidos hoy" en Inicio (pendiente del rediseño).
- [x] La misma sección en la app: "Ventas por pedidos" en Analíticas y
      "Pedidos hoy" en Inicio.

### 2. Comanda impresa al aceptar
- [x] Ticket de 80 o 58 mm con la impresión del navegador, a la medida del
      contenido; en Chrome con `--kiosk-printing` sale sin diálogo.
- [x] Un solo dispositivo marcado como "el que imprime" (ajuste del
      navegador, no del negocio); candado para no imprimir dos veces en dos
      pestañas del mismo equipo.
- [x] Se dispara con el evento "pedido aceptado", lo acepte quien lo acepte.
- [x] Reimprimir desde la comanda (marcada como REIMPRESIÓN).
- ~~Impresoras que toman trabajos del servidor (Star CloudPRNT, Epson
  Server Direct Print)~~: descartado. El programa de escritorio (Tauri)
  imprimirá directo en cualquier térmica.
- [x] Bluetooth de 58 mm desde la app (BLE, Android y iPhone): buscar y
      elegir la impresora, prueba, imprimir al aceptar, botón "Imprimir" en
      cada comanda y las mismas estaciones que el panel. Necesita un build
      nuevo de la app (módulo nativo).
- [x] Separar por estación según la categoría: cada categoría dice dónde se
      prepara ("Barra"; vacía es la cocina), cada línea lo copia al pedir y
      cada equipo elige qué estaciones imprime, o una comanda por estación.

### 3. Caja, cobro y corte
- [x] "Cerrar cuenta" pasa a "Cobrar": pagos por método (efectivo, tarjeta,
      transferencia, otro), varios en una cuenta, propina por pago y cambio
      en efectivo (`server/eniu-backend/docs/CASH.md`).
- [x] Abrir caja con fondo inicial (también desde el cobro); entradas y
      retiros de efectivo con motivo.
- [x] Corte: esperado contra contado, diferencia y notas; reporte impreso en
      la misma impresora de tickets.
- [x] Reporte del turno: totales por método, propinas, cobros, cuentas
      cerradas sin cobrar y canceladas; historial de cortes.
- [x] Los pagos guardan la mesa y sobreviven si se borra; quedan listos para
      ligarse a un pedido a domicilio en el punto 4.
- [x] Cobro y caja en la app: "Cobrar" en las cuentas abiertas (varios
      métodos, propina, cambio, abrir la caja ahí mismo) y la pantalla Caja
      (abrir, entradas y retiros, corte e historial). Sin imprimir el corte.

## Siguiente

### 4. Para llevar y a domicilio
- [x] **Para llevar:** el cliente pide desde `/m/<slug>/para-llevar` (o el
      botón "Pedir para llevar" del menú) con nombre y teléfono; cada pedido
      es su propia cuenta sin mesa, con los mismos estados, comanda
      "PARA LLEVAR" y cobro al recoger (efectivo o terminal) en la caja.
- [x] Ajuste "Para llevar y a domicilio" en Pedidos, con el enlace y el QR
      para compartir; en la app, la misma pantalla en Pedidos (interruptores,
      costo de envío, mínimo, colonias, enlace y QR de cada menú).
- [x] **A domicilio** con repartidores propios: colonia (de la lista del
      negocio), dirección y referencias; pago contra entrega (efectivo, con
      cuánto paga, o terminal).
- [x] Mismo costo de envío para todas las colonias y pedido mínimo opcional,
      en el mismo ajuste de Pedidos.
- [x] Estado "En camino" (sólo domicilio); entregado es cobrar. Comanda con
      dirección y forma de pago; el cobro arranca con lo que dijo el cliente.
- [x] Filtro por tipo de pedido (mesas, para llevar, a domicilio) en
      Pedidos, con cuántas cuentas tiene cada uno y aviso de pedidos por
      aceptar, en el panel y en la app. Sin horario de entrega: el negocio
      sólo marca el estado.
- [ ] Rappi, Uber Eats y DiDi Food: **en pausa** por decisión del negocio.
      Cuando se retome: DiDi tiene portal de desarrolladores con registro
      propio; Rappi da credenciales por su equipo de integraciones; o un
      agregador (Deliverect, GetOrder).

### 5. Programa de escritorio (Tauri)
Para equipos con Windows 10 y 4 GB de RAM. Primero el mismo panel con el
backend de siempre; después, la opción de guardar el punto de venta en el
equipo.
- [x] Prototipo (`desktop/eniu-desktop`): el panel empaquetado, impresión
      directa en la térmica instalada en Windows (sin diálogo, ESC/POS en
      crudo por winspool) con la impresión al aceptar y las estaciones de
      siempre; enlaces de fuera en el navegador; instalador en GitHub
      Actions.
- [ ] Probarlo en un equipo real con la térmica (y medir memoria).
- [ ] Firmar el instalador (sin firma, Windows muestra SmartScreen).
- [x] Actualizaciones automáticas (plugin updater de Tauri): aviso con
      "Actualizar y reiniciar" (nunca solo), firma verificada, publicación
      con el workflow "Publicar escritorio" en GitHub Releases. Llave
      pública `B15BEF7DF3672803` en el programa.
- [ ] Acceso con Google desde el programa (hoy sólo con correo).
- [ ] Datos del punto de venta en el equipo (SQLite) y la señal al servidor
      para recibir pedidos sólo con el programa abierto.

## Pendientes ya identificados

- ~~Notificaciones push~~: hecho en el backend y la app (un aviso por cada
  pedido nuevo, con la app cerrada; ver `server/eniu-backend/docs/PUSH.md`).
  Falta cargar las credenciales de Apple y Firebase en expo.dev y hacer un
  build nuevo.
- ~~Mesas y QR desde la app~~: hecho (crear una o en rango, ver el QR,
  compartir su enlace, editar, cambiar QR, borrar). Imprimir todos en una
  hoja sigue en el panel web.
- ~~Pendientes del rediseño~~: hecho. Cambio de contraseña y cerrar las demás
  sesiones en la app; filtro de agotados y "Marcar agotado" a un clic en el
  panel (y chip "Agotados" en la app); sonido de pedido nuevo en la app, con
  interruptor en Ajustes.
- ~~Rediseño v3 de la app~~: hecho, a partir del diseño de Claude Design.
  Barra de pestañas flotante, Inicio, Pedidos, Comanda, Cobrar, Caja, Menús
  (los productos se editan dentro del menú), Diseño y plantilla, Analíticas,
  Ajustes y Plan (sin prueba gratis). Lo nuevo que el diseño prometía:
  avisos de pedido listo y de metas de vistas, con lo que recibe cada
  teléfono en Ajustes › Avisos, y horario de atención por día ("Abierto ·
  Cierra a las 23:00" en el menú). No hay estado "Entregado": lo listo se
  cobra en Cobrar y lo de domicilio pasa por "Salió a entregar".
- ~~La app al nivel del panel~~: hecho (estadísticas de pedidos, "Pedidos
  hoy", filtro por tipo de pedido y ajuste de para llevar y a domicilio).
  La comanda impresa llegó con el Bluetooth de 58 mm. Lo que sigue sólo en
  el panel: imprimir todas las mesas en una hoja.

## Decisiones abiertas

- ~~**Personal y roles**~~: decidido. La cuenta es abierta: todo el equipo
  entra con la misma cuenta, sin roles ni PIN.
- ~~**Plan gratuito**~~: decidido. Lo gratis es el menú. Pedidos (mesa, para
  llevar y a domicilio), mesas y QR, comanda, caja y estadísticas de pedidos
  son de pago, sin prueba gratuita.
- ~~**Esencial y Pro**~~: decidido. Esencial es el menú completo (todas las
  plantillas, varios menús y negocios, analíticas completas) sin pedidos. Pro
  es Esencial más pedidos, mesas y QR, comanda, caja y para llevar/domicilio.
  Con Pro, el negocio puede seguir usando Eniu sólo como menú (Ajustes). El
  precio de Pro sale del stress test.
- ~~**Impresora**~~: decidido. Cualquier térmica de 80 o 58 mm instalada en el
  equipo (la más común en México es la Epson TM-T20; Star TSP143 y genéricas
  ESC/POS también sirven). Bluetooth de 58 mm, con la app.
- ~~**Cobro**~~: decidido. Con propina, y la cuenta se cobra completa con uno
  o varios métodos (no se divide por comensal).
- ~~**Domicilio**~~: decidido. Repartidores propios sin registrarlos (sólo
  estados), pago al entregar (efectivo o terminal), colonias con el mismo
  costo de envío. Más adelante, Rappi, Uber Eats y DiDi Food.
