# Avisos push

Cada pedido que entra (en la mesa, para llevar o a domicilio) manda un aviso
a los teléfonos de la cuenta dueña del negocio, aunque la app esté cerrada o
la pantalla bloqueada. Se envían con el servicio push de Expo, que los pasa a
Apple (APNs) y a Google (FCM).

## Cómo funciona

1. En la app, la persona activa los avisos (tarjeta en Pedidos o interruptor
   en Ajustes → "Avisos de pedidos"). La app pide permiso al sistema y obtiene
   su token de Expo (`ExponentPushToken[...]`).
2. La app lo registra: `POST /api/push/devices` con `{"token", "platform"}`
   (`ios` o `android`). Un token pertenece a una sola cuenta; si el teléfono
   entra con otra, pasa a la nueva. Máximo 20 teléfonos por cuenta.
3. Al guardar un pedido, el backend arma un mensaje por teléfono en el idioma
   de la cuenta y lo manda a Expo **en un hilo aparte**: el pedido nunca
   espera ni falla por el aviso.
4. Si Expo responde `DeviceNotRegistered` (app desinstalada o permiso
   quitado), ese token se borra.
5. Al apagar los avisos o cerrar sesión, la app llama
   `DELETE /api/push/devices` con `{"token"}`.

Al tocar el aviso, la app abre Pedidos en el negocio del pedido.

| Campo del aviso | Ejemplo |
| --- | --- |
| Título | "Nuevo pedido · Mesa 4 · Terraza", "Nuevo pedido para llevar", "Nuevo pedido a domicilio" (con varios negocios: "Café Luna: …") |
| Cuerpo | "David: 2× Latte, 1× Americano" (hasta 150 caracteres) |
| `data` | `{"type": "new_order", "business_id", "order_id", "channel"}` |
| Android | canal `orders`, prioridad alta, sonido por omisión |

El panel web no usa esto: avisa con la pestaña abierta (sonido y aviso del
navegador).

## Avisos además del pedido nuevo

| Aviso | Cuándo | Título | `data.type` |
| --- | --- | --- | --- |
| Pedido listo | El pedido pasa a "listo" (`PATCH …/orders/<id>` con `ready`) | "Pedido listo · Mesa 4", "Listo para entregar · Ana", "Listo para enviar · Carlos" | `order_ready` |
| Meta de vistas | El menú cruza 1, 50, 100, 500, 1000, 5000 o 10000 vistas | "¡Primera visita a tu menú!", "Tu menú llegó a 100 vistas" | `views_milestone` (con `catalogue_id`, `milestone`) |

La meta se revisa al registrar vistas del menú público y se guarda en
`catalogue.views_milestone`: cada una se avisa una sola vez, y si se cruzan
varias de golpe sólo la más alta. La migración marca como ya avisadas las
metas alcanzadas antes de existir este aviso.

## Qué avisos recibe cada teléfono

Cada teléfono elige: `{"orders", "ready", "milestones"}`, todas encendidas al
registrarlo. Se mandan en `POST /api/push/devices` (opcional,
`"preferences"`) o se cambian con `PATCH /api/push/devices` y
`{"token", "preferences": {"ready": false}}`; ambos responden el teléfono con
sus preferencias. En la app: Ajustes → Avisos.

## Configuración

| Variable | Valor por omisión | Para qué |
| --- | --- | --- |
| `PUSH_NOTIFICATIONS_ENABLED` | `true` | `false` apaga todos los envíos |
| `EXPO_ACCESS_TOKEN` | vacío | Sólo si en expo.dev se activó "Enhanced push security" |
| `EXPO_PUSH_URL` | `https://exp.host/--/api/v2/push/send` | Sólo para pruebas locales |

El backend necesita salida a internet hacia `exp.host`.

## Credenciales (una vez, fuera del código)

Sin ellas la app no obtiene token y no llega ningún aviso.

- **Android:** crear un proyecto en Firebase, descargar la clave de cuenta de
  servicio de FCM v1 y subirla en expo.dev → proyecto → Credentials → Android
  → FCM V1 service account key.
  Guía: https://docs.expo.dev/push-notifications/fcm-credentials/
- **iOS:** con una cuenta de Apple Developer de pago, correr `eas credentials`
  (o `eas build`) y aceptar "Setup Push Notifications" y "Generate a new Apple
  Push Notifications service key".
- Hacer un build nuevo de la app (`eas build`): `expo-notifications` es un
  módulo nativo y su plugin cambia la configuración de Android e iOS.

Para probar sin la app, la herramienta https://expo.dev/notifications manda
un aviso a un token.

## Pruebas

`tests/test_push_api.py`: registro y validación del token, que un teléfono
pase a la última cuenta, el aviso de mesa y de para llevar, el idioma de la
cuenta, que un pedido repetido no avise dos veces, que otra cuenta no reciba
avisos, el borrado de tokens `DeviceNotRegistered` y que una caída de Expo no
afecte al pedido. `send_expo_messages` se reemplaza para que nada salga a la
red.
