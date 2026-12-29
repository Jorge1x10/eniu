import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL, PURCHASES_ERROR_CODE, type PurchasesPackage } from 'react-native-purchases';

/**
 * Compras dentro de la app (App Store / Google Play) vía RevenueCat.
 *
 * El servidor sigue siendo la fuente de verdad del plan: RevenueCat le avisa
 * por webhook (`/api/billing/revenuecat/webhook`) y la app vuelve a leer
 * `/auth/me`. Aquí sólo se cobra y se sincroniza la identidad; nada de lo que
 * esta capa decida desbloquea funciones por su cuenta.
 */
const API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
  default: undefined,
});

/**
 * Sin llave configurada la app funciona igual, sólo que sin ruta de compra.
 * Es el estado normal mientras la cuenta de RevenueCat no está lista, y
 * también el de la versión web, donde no hay tienda que cobre.
 */
export function purchasesAvailable() {
  return Boolean(API_KEY) && Platform.OS !== 'web';
}

let configured = false;

function ensureConfigured() {
  if (configured || !purchasesAvailable()) return configured;
  Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.ERROR);
  Purchases.configure({ apiKey: API_KEY! });
  configured = true;
  return true;
}

/**
 * Ata las compras a la cuenta de Eniu.
 *
 * El `appUserID` **tiene** que ser el id de usuario del backend: es lo único
 * con lo que el webhook sabe a quién aplicarle la compra. Si aquí se mandara
 * otra cosa, el cobro ocurriría y el plan no se activaría nunca.
 */
export async function identifyPurchases(userId: string) {
  if (!ensureConfigured()) return;
  try {
    await Purchases.logIn(userId);
  } catch (error) {
    // Que falle la identificación no debe tumbar la sesión: la app sigue
    // funcionando, sólo que sin poder comprar hasta el próximo intento.
    console.warn('RevenueCat logIn failed', error);
  }
}

/** Desata la compra de la cuenta al cerrar sesión, para no dejarla en la siguiente. */
export async function forgetPurchases() {
  if (!ensureConfigured()) return;
  try {
    await Purchases.logOut();
  } catch (error) {
    console.warn('RevenueCat logOut failed', error);
  }
}

/**
 * Por qué no hay nada que ofrecer. Cada valor es un error de configuración
 * distinto en el panel de RevenueCat, y se distinguen a propósito: sin esto,
 * "no hay oferta", "la oferta está vacía" y "la llamada falló" se ven todos
 * igual en pantalla y no hay forma de saber qué arreglar.
 */
export type OfferingProblem =
  /** El proyecto no tiene ninguna oferta, o la tienda no devolvió los productos. */
  | 'sin-ofertas'
  /** Hay ofertas, pero ninguna marcada como "Current" en RevenueCat. */
  | 'sin-oferta-actual'
  /** La oferta actual existe pero no tiene ningún paquete con producto. */
  | 'oferta-vacia';

export type OfferingResult =
  | { items: PurchasesPackage[]; problem: null }
  | { items: []; problem: OfferingProblem };

/**
 * Los paquetes que se ofrecen hoy, en el orden del panel: por ejemplo el
 * mensual y el anual. Se toman de la oferta activa de RevenueCat (Esencial)
 * y de la oferta `pro` (ver `PRO_OFFERING`), no de una lista escrita aquí:
 * así sumar un plan anual o cambiar un precio no obliga a publicar una
 * versión nueva en las tiendas.
 *
 * Un producto sólo llega hasta aquí si App Store Connect lo devuelve, y eso
 * exige el Contrato de Apps de Pago activo y el producto al menos en "Listo
 * para enviar". Mientras falte cualquiera de las dos, la oferta viaja sin
 * paquetes y el resultado es `oferta-vacia`, no un error.
 */
export async function currentPackages(): Promise<OfferingResult> {
  if (!ensureConfigured()) return { items: [], problem: 'sin-ofertas' };
  let offerings;
  try {
    offerings = await Purchases.getOfferings();
  } catch (error) {
    // El SDK trae `code` y `underlyingErrorMessage`, que es donde viene lo que
    // de verdad falló (llave inválida, producto que la tienda no devuelve, la
    // cuenta sin configurar). Sin registrarlo, la pantalla sólo puede decir
    // "no se pudo" y no hay nada que investigar.
    const detail = error as { code?: string; message?: string; underlyingErrorMessage?: string };
    console.warn('RevenueCat: getOfferings falló', {
      code: detail?.code,
      message: detail?.message,
      underlying: detail?.underlyingErrorMessage,
    });
    throw error;
  }
  const current = offerings.current;
  const pro = offerings.all[PRO_OFFERING];
  if (!current && !pro) {
    const problem = Object.keys(offerings.all).length ? 'sin-oferta-actual' : 'sin-ofertas';
    console.warn('RevenueCat: sin oferta utilizable', { problem, ofertas: Object.keys(offerings.all) });
    return { items: [], problem };
  }
  // La oferta actual primero (Esencial) y luego la de Pro, sin repetir un
  // producto que esté en las dos.
  const seen = new Set<string>();
  const items = [...(current?.availablePackages ?? []), ...(pro && pro !== current ? pro.availablePackages : [])]
    .filter((item) => !seen.has(item.product.identifier) && Boolean(seen.add(item.product.identifier)));
  if (!items.length) {
    console.warn('RevenueCat: las ofertas no traen paquetes', { actual: current?.identifier, pro: pro?.identifier });
    return { items: [], problem: 'oferta-vacia' };
  }
  return { items, problem: null };
}

/**
 * Identificador de la oferta de RevenueCat que vende Pro.
 *
 * Pro va en una oferta aparte y **no** en la actual a propósito: la build 9
 * de la tienda (2.2.0) pinta cada paquete de la oferta actual como Esencial,
 * sin nombre de plan. Si Pro entrara ahí, quien tiene esa versión vería un
 * segundo precio con los beneficios de Esencial y podría comprar Pro sin
 * saberlo, en una app que todavía no tiene pedidos ni caja. Las versiones
 * nuevas leen las dos ofertas; la 2.2.0 sólo conoce la actual.
 */
export const PRO_OFFERING = 'pro';

/** Si el paquete viene de la oferta de Pro, sea cual sea el id de su producto. */
export function fromProOffering(item: PurchasesPackage) {
  return item.presentedOfferingContext?.offeringIdentifier === PRO_OFFERING;
}

export type PurchaseOutcome = 'purchased' | 'cancelled';

/**
 * Lanza la compra. Devuelve `cancelled` cuando la persona cierra la hoja de
 * pago, que no es un error y no debe mostrarse como tal.
 */
export async function purchase(item: PurchasesPackage): Promise<PurchaseOutcome> {
  ensureConfigured();
  try {
    await Purchases.purchasePackage(item);
    return 'purchased';
  } catch (error) {
    const code = (error as { code?: string }).code;
    if ((error as { userCancelled?: boolean }).userCancelled || code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) {
      return 'cancelled';
    }
    throw error;
  }
}

/**
 * Restaurar compras. Apple lo exige visible en cualquier app con suscripción:
 * quien cambia de teléfono o reinstala tiene que poder recuperar lo que pagó
 * sin volver a pagarlo.
 */
export async function restore() {
  ensureConfigured();
  const info = await Purchases.restorePurchases();
  return Object.keys(info.entitlements.active).length > 0;
}
