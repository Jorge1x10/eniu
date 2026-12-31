# Configuración de RevenueCat (compras dentro de la app)

Stripe cobra las contrataciones hechas desde el panel web; RevenueCat cobra las
que se hacen dentro de la app de iOS/Android, donde Apple y Google obligan a
usar su propio sistema de compras.

Las dos rutas terminan escribiendo la **misma fila** de `billing_subscriptions`,
así que el resto del backend (`plans.py`, `guards.py`) no distingue quién cobró:
una compra en la App Store desbloquea exactamente lo mismo que un pago por web.

## Secretos

```text
REVENUECAT_WEBHOOK_AUTH=<cadena larga y aleatoria que tú inventas>
REVENUECAT_ALLOW_SANDBOX=false
```

`REVENUECAT_WEBHOOK_AUTH` no lo da RevenueCat: lo eliges tú y lo escribes en su
panel como cabecera `Authorization` del webhook. Sin esta variable el endpoint
responde 503 en lugar de aceptar entregas sin verificar.

`REVENUECAT_ALLOW_SANDBOX` debe quedarse en `false` en producción: los eventos
de sandbox llegan al mismo webhook que las compras reales, y aceptarlos
permitiría regalarse el plan de pago con una cuenta de prueba de Apple. Ponlo en
`true` sólo en el entorno donde estés probando.

## Antes de tocar código: App Store Connect

Esto es lo que más tarda y no depende del repositorio.

1. Firma el **Contrato de Apps de Pago** y completa datos bancarios y fiscales.
   Sin esto no se puede crear ningún producto de suscripción.
2. Crea un grupo de suscripción y dentro dos productos auto-renovables, uno
   por plan: `eniu_essential_monthly` y `eniu_pro_monthly`, con precio,
   localizaciones y la captura de pantalla de revisión. Que estén en el mismo
   grupo hace que pasar de Esencial a Pro sea un cambio de nivel y no una
   segunda suscripción. **El identificador del producto Pro debe contener
   `pro` como palabra** (`eniu_pro_monthly`, `eniu.pro.annual`): el paywall de
   la app separa los paquetes de la oferta por plan con esa regla
   (`planOf` en `src/app/paywall.tsx`), además de la oferta de la que viene;
   todo lo demás se muestra como Esencial.
3. Genera una **In-App Purchase Key** para dársela a RevenueCat.
4. Crea cuentas de prueba (Sandbox Testers) en Users and Access.

En Google Play Console el equivalente son la suscripción en Monetize y una
cuenta de servicio con acceso a la API de Play.

## Panel de RevenueCat

1. Crea el proyecto y añade las apps de iOS y Android con sus bundle ids
   (`com.eniu.app`).
2. Conecta App Store Connect con la In-App Purchase Key y Google Play con la
   cuenta de servicio.
3. Crea dos **entitlements**, `essential` y `pro`, y engancha a cada uno el
   producto de su plan en cada tienda (Pro incluye todo lo de Esencial, así
   que basta con el entitlement `pro` para el producto Pro). El identificador importa: el
   backend traduce entitlement → plan en `REVENUECAT_ENTITLEMENTS`
   (`app/modules/billing/plans.py`). Un entitlement que no esté ahí no concede
   nada y queda registrado como error.
4. Crea las ofertas (offerings) que la app pide para pintar el paywall con el
   precio real de la tienda:
   - La oferta **actual** (`default`, marcada como Current) sólo con el
     producto de **Esencial**.
   - Una oferta aparte con identificador **`pro`** (no Current) con el
     producto de **Pro**.

   No pongas Pro en la oferta actual: la build 2.2.0 (build 9) de la App
   Store pinta cada paquete de la oferta actual como Esencial, sin nombre de
   plan, y quien la tenga vería un segundo precio con los beneficios de
   Esencial. Las versiones nuevas leen las dos ofertas (`PRO_OFFERING` en
   `src/features/billing/purchases.ts`). Cuando nadie use ya la 2.2.0 se
   puede juntar todo en la oferta actual: la app separa los planes igual.

## Webhook

Registra en RevenueCat (Integrations → Webhooks):

```text
URL:            POST https://<api>/api/billing/revenuecat/webhook
Authorization:  <el mismo valor de REVENUECAT_WEBHOOK_AUTH>
```

El endpoint verifica la cabecera en tiempo constante, deduplica por `event.id`
—RevenueCat reintenta hasta recibir un 2xx— y traduce los eventos así:

| Evento de RevenueCat | Efecto en Eniu |
|---|---|
| `INITIAL_PURCHASE`, `RENEWAL`, `UNCANCELLATION`, `PRODUCT_CHANGE`, `NON_RENEWING_PURCHASE` | Concede el plan (`trialing` si es periodo de prueba) |
| `CANCELLATION` | Apaga la renovación pero **conserva el acceso** hasta el fin del periodo pagado; si el vencimiento ya pasó (reembolso), corta de inmediato |
| `EXPIRATION` | Quita el acceso y aplica la bajada a gratuito (despublica menús) |
| `BILLING_ISSUE` | `past_due`: **no** despublica nada, la tienda sigue reintentando el cobro |
| `SUBSCRIPTION_PAUSED` | `paused`, sin destruir nada |
| `TEST` | Se acepta y no toca ninguna cuenta |

Aplica la migración con `flask db upgrade` antes de habilitar el flujo.

## La app móvil (ya implementada)

El código vive en `mobile/eniu-mobile`:

- `src/features/billing/purchases.ts` — configura el SDK, ata la compra a la
  cuenta con `Purchases.logIn(user.id)` (el `app_user_id` **debe** ser el id de
  usuario de Eniu: es lo único con lo que el webhook sabe a quién aplicarle la
  compra) y expone comprar/restaurar.
- `src/features/auth/auth-context.tsx` — llama a `identifyPurchases` al iniciar
  sesión y al recuperar una sesión guardada, y a `forgetPurchases` al salir.
- `src/app/paywall.tsx` — la pantalla de compra, con lo que Apple exige:
  **Restaurar compras** visible, el precio traído de la tienda (nunca escrito a
  mano) y enlaces a Términos y Privacidad. Tras comprar vuelve a pedir
  `/api/auth/me`, porque el plan lo dicta el backend, no el SDK.
- No ofrece comprar a quien ya paga por Stripe (`plan.provider === 'stripe'`):
  se le cobraría dos veces.

### Llaves en el build

Las llaves públicas de RevenueCat van como variables de entorno en los perfiles
de `eas.json` (son claves de cliente, no secretos de servidor):

```json
"env": {
  "EXPO_PUBLIC_REVENUECAT_IOS_KEY": "appl_...",
  "EXPO_PUBLIC_REVENUECAT_ANDROID_KEY": "goog_..."
}
```

Sin ellas la app funciona igual, sólo que sin ruta de compra: el paywall avisa
que todavía no está disponible y `PlanNotice` no muestra el botón de mejorar,
para no llevar a nadie a un callejón sin salida. Ése es el estado normal
mientras la cuenta de RevenueCat no esté lista.

Como `react-native-purchases` es un módulo nativo, **hace falta un build nuevo**
(`eas build`): no basta con una actualización OTA.

## Dos casos que ya están resueltos en el backend

**Alguien que ya paga por Stripe compra en la app.** No se le quita nada —pagó,
tiene derecho a lo que compró—, pero los identificadores de Stripe se conservan
y el caso queda en el log como `ERROR` con ambos ids, porque a esa persona le
están cobrando dos veces y hay que devolvérselo. Para que no llegue a pasar, el
plan que viaja a los clientes incluye `provider`: la app no debe ofrecer el
botón de comprar a quien ya tiene `provider: "stripe"` con acceso activo.

**Borrar la cuenta con una suscripción de tienda activa.** Eniu no puede
cancelarla: sólo el usuario, desde los ajustes de su teléfono. El borrado sigue
adelante igual (Apple exige poder borrar la cuenta desde la app), pero la
respuesta incluye `store_subscription_active: true` y un `warning` para
decírselo. La app debe mostrar ese aviso.
