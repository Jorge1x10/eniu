import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PurchasesPackage } from 'react-native-purchases';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import {
  CloseIcon,
  EyeIcon,
  GridIcon,
  ImageIcon,
  PaletteIcon,
  PlusIcon,
  PrinterIcon,
  QrIcon,
  ReceiptIcon,
  StarIcon,
  BarsIcon,
} from '@/components/ui/icons';
import { useEniuTheme } from '@/constants/eniu-theme';
import { PRIVACY_URL, TERMS_URL } from '@/constants/legal';
import { useAuth } from '@/features/auth/auth-context';
import { usePlan } from '@/features/auth/use-plan';
import {
  currentPackages,
  fromProOffering,
  purchase,
  purchasesAvailable,
  restore,
  type OfferingProblem,
} from '@/features/billing/purchases';
import { api } from '@/lib/api';
import type { User } from '@/types/models';

/**
 * Lo que el plan de pago desbloquea, en lo que le cambia el día a quien lo
 * usa. Cada uno lleva su icono: una lista de seis palomitas idénticas se lee
 * como letra chica, y esto es lo único que sostiene la decisión de pagar.
 *
 * Las promociones no van aquí: el plan gratuito siempre las tuvo, y venderlas
 * como de pago era prometer algo que quien paga ya tenía.
 */
type PaidPlan = 'essential' | 'pro';

const BENEFITS: Record<PaidPlan, readonly { icon: typeof StarIcon; label: string }[]> = {
  essential: [
    { icon: PaletteIcon, label: 'Las 13 plantillas y todas las tipografías' },
    { icon: ImageIcon, label: 'Portada, fondos y pantalla de bienvenida' },
    { icon: PlusIcon, label: 'Productos ilimitados y hasta 5 menús por negocio' },
    { icon: GridIcon, label: 'Hasta 3 negocios o sucursales' },
    { icon: EyeIcon, label: 'Analíticas completas: lo más visto y de dónde llegan' },
    { icon: StarIcon, label: 'Sin la marca de Eniu en tu menú' },
  ],
  // Pro es Esencial más la operación del restaurante.
  pro: [
    { icon: StarIcon, label: 'Todo lo de Esencial' },
    { icon: ReceiptIcon, label: 'Pedidos desde la mesa, para llevar y a domicilio' },
    { icon: QrIcon, label: 'Mesas con su propio QR y cuenta por mesa' },
    { icon: PrinterIcon, label: 'Comanda impresa y avisos de pedidos' },
    { icon: GridIcon, label: 'Caja con cobro, propina y corte' },
    { icon: BarsIcon, label: 'Ventas y lo más pedido' },
  ],
};

/**
 * De qué plan es un paquete de la tienda. La convención está en
 * `REVENUECAT_CONFIGURATION.md`: lo que viene de la oferta `pro` es Pro, y
 * además los productos de Pro llevan "pro" en su identificador
 * (`eniu_pro_monthly`), los de Esencial no.
 */
function planOf(item: PurchasesPackage): PaidPlan {
  return fromProOffering(item) || /(^|[._-])pro([._-]|$)/i.test(item.product.identifier) ? 'pro' : 'essential';
}

/**
 * Qué decirle a quien abre el paywall y no hay nada que venderle. Son fallas
 * de configuración distintas, y mientras no se resuelvan nadie puede pagar,
 * así que el texto dice qué pasa en vez de un "inténtalo más tarde" que no
 * lleva a ningún lado.
 */
const PROBLEM_MESSAGE: Record<OfferingProblem, string> = {
  'sin-ofertas': 'Todavía no podemos mostrarte el precio. La tienda no está devolviendo el plan.',
  'sin-oferta-actual': 'Todavía no podemos mostrarte el precio. No hay ninguna oferta activa.',
  'oferta-vacia': 'Todavía no podemos mostrarte el precio. El plan aún no está disponible en la tienda.',
};

/**
 * Lo que la tienda ofrece de entrada, si ofrece algo. Nunca se escribe a mano:
 * prometer una prueba que Apple no va a dar es la clase de cosa por la que
 * rebotan una app, y además se le estaría mintiendo a quien va a pagar. Si el
 * producto no trae `introPrice`, no se dice nada.
 */
function introLabel(item: PurchasesPackage, t: TFunction): string | null {
  const intro = item.product.introPrice;
  if (!intro) return null;
  // Sin `count`: pasarlo activaría la pluralización de i18next, que este
  // proyecto no usa en ninguna clave. El singular se elige aquí y a la vista.
  const n = intro.periodNumberOfUnits;
  const unit = {
    DAY: n === 1 ? t("día") : t("días"),
    WEEK: n === 1 ? t("semana") : t("semanas"),
    MONTH: n === 1 ? t("mes") : t("meses"),
    YEAR: n === 1 ? t("año") : t("años"),
  }[intro.periodUnit];
  if (!unit) return null;
  return intro.price === 0
    ? t("{{n}} {{unit}} gratis", { n, unit })
    : t("{{price}} los primeros {{n}} {{unit}}", { price: intro.priceString, n, unit });
}

export default function PaywallScreen() {
  const { t } = useTranslation();

  const theme = useEniuTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { setUser } = useAuth();
  const { plan, isFree } = usePlan();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showDetail, setShowDetail] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Se abre en Pro desde lo que sólo Pro incluye (pedidos, mesas, caja); en
  // Esencial desde el diseño y los límites del menú.
  const params = useLocalSearchParams<{ plan?: string }>();
  const [tier, setTier] = useState<PaidPlan>(params.plan === 'pro' || plan?.effective_key === 'essential' ? 'pro' : 'essential');

  const offering = useQuery({
    queryKey: ['revenuecat-packages'],
    queryFn: () => currentPackages(),
    enabled: purchasesAvailable(),
    retry: 0,
  });

  /**
   * El plan lo dicta el backend, no el SDK: tras comprar hay que volver a
   * leerlo. RevenueCat avisa al servidor por webhook, así que puede tardar un
   * instante en reflejarse.
   */
  async function refreshPlan() {
    const data = await api.get<{ user: User }>('auth/me');
    setUser(data.user);
    await queryClient.invalidateQueries();
  }

  async function buy(item: PurchasesPackage) {
    setBusy(true); setError('');
    try {
      const outcome = await purchase(item);
      if (outcome === 'cancelled') return;
      await refreshPlan();
      Alert.alert(t("¡Listo!"), t("Tu plan está activo. Ya puedes usar todo lo que incluye."), [{ text: t("Entendido"), onPress: () => router.back() }]);
    } catch (purchaseError) {
      setError(purchaseError instanceof Error ? purchaseError.message : t("No fue posible completar la compra."));
    } finally {
      setBusy(false);
    }
  }

  async function restorePurchases() {
    setBusy(true); setError('');
    try {
      const recovered = await restore();
      await refreshPlan();
      Alert.alert(
        recovered ? t("Compras restauradas") : t("No encontramos compras"),
        recovered ? t("Recuperamos tu suscripción en esta cuenta.") : t("No hay ninguna suscripción anterior con esta cuenta de la tienda."),
      );
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : t("No fue posible restaurar tus compras."));
    } finally {
      setBusy(false);
    }
  }

  const items = (offering.data?.items ?? []).filter((candidate) => planOf(candidate) === tier);
  // Si la oferta trae mensual y anual, se elige aquí; sin elección, el primero
  // en el orden del panel de RevenueCat, que es donde se decide cuál destacar.
  const item = items.find((candidate) => candidate.identifier === chosenId) ?? items[0] ?? null;
  // Quien ya paga por la web no debe poder comprar aquí: se le cobraría dos
  // veces, y la suscripción de Stripe no se puede cancelar desde la tienda.
  const paysOnWeb = !isFree && plan?.provider === 'stripe';
  const canBuy = Boolean(item) && !paysOnWeb;

  /**
   * Un fallo de red y una oferta mal configurada no son lo mismo, pero para
   * quien mira la pantalla acaban en el mismo sitio: no hay precio. Se
   * distinguen en el texto y ambos ofrecen reintentar, que es lo único que
   * esta pantalla puede hacer al respecto.
   */
  function renderOfferingProblem() {
    // El texto del SDK es lo que de verdad dice qué está mal, pero viene en
    // inglés y hablando de paneles que quien usa la app no administra. Va
    // detrás de "Ver detalle técnico": arriba queda una frase que cualquiera
    // entiende, y el detalle sigue a un toque para quien lo necesite.
    const detail = offering.error instanceof Error ? offering.error.message.trim() : '';
    const message = offering.isError
      ? t("Todavía no podemos mostrarte el precio. Vuelve a intentarlo en un momento.")
      : t(PROBLEM_MESSAGE[offering.data?.problem ?? 'sin-ofertas']);
    return (
      <View style={{ borderRadius: 18, borderCurve: 'continuous', backgroundColor: '#26221C', padding: 16, gap: 12 }}>
        <Text style={{ color: theme.heroMuted, fontSize: 13.5, lineHeight: 20 }}>{message}</Text>
        {detail ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => setShowDetail((previous) => !previous)} hitSlop={6}>
              <Text style={{ color: theme.yellow, fontSize: 12.5, fontWeight: '800' }}>
                {showDetail ? t("Ocultar detalle técnico") : t("Ver detalle técnico")}
              </Text>
            </Pressable>
            {showDetail ? (
              <Text selectable style={{ color: theme.heroMuted, fontSize: 11.5, lineHeight: 17, opacity: 0.85 }}>{detail}</Text>
            ) : null}
          </>
        ) : null}
        <Button loading={offering.isFetching} onPress={() => offering.refetch()}>{t("Reintentar")}</Button>
      </View>
    );
  }

  // La pantalla es un plano oscuro en los dos modos, como el diseño: el
  // amarillo de "más lejos" y del botón es lo único que brilla.
  const ink = theme.heroText;
  const soft = theme.heroMuted;
  const plate = '#26221C';
  const line = '#3A342B';

  function notice(message: string) {
    return (
      <View style={{ borderRadius: 18, borderCurve: 'continuous', backgroundColor: plate, padding: 16 }}>
        <Text style={{ color: soft, fontSize: 13.5, lineHeight: 20 }}>{message}</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.authHero }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20, gap: 22 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Cerrar")}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)', opacity: pressed ? 0.7 : 1 })}
          >
            <CloseIcon color={ink} size={16} />
          </Pressable>
        </View>

        <View style={{ gap: 10 }}>
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.yellow }}>
            <Text style={{ color: theme.onYellow, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 }}>{tier === 'pro' ? t("PLAN PRO") : t("PLAN ESENCIAL")}</Text>
          </View>
          <Text accessibilityRole="header" style={{ color: ink, fontSize: 36, fontWeight: '800', lineHeight: 38, letterSpacing: -1, marginTop: 4 }}>
            {tier === 'pro'
              ? <>{t("Recibe pedidos")}{'\n'}<Text style={{ color: theme.yellow }}>{t("y cobra.")}</Text></>
              : <>{t("Lleva tu menú")}{'\n'}<Text style={{ color: theme.yellow }}>{t("más lejos.")}</Text></>}
          </Text>
          <Text style={{ color: soft, fontSize: 15, lineHeight: 22 }}>
            {tier === 'pro'
              ? t("Tu menú completo, más pedidos, mesas, comanda y caja para operar tu restaurante.")
              : t("Desbloquea el diseño completo y quita los límites del plan gratuito.")}
          </Text>
        </View>

        <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: 14, borderCurve: 'continuous', backgroundColor: plate }}>
          {(['essential', 'pro'] as const).map((key) => {
            const on = key === tier;
            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                disabled={busy}
                onPress={() => { setTier(key); setChosenId(null); }}
                style={{ flex: 1, minHeight: 40, borderRadius: 11, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: on ? theme.yellow : 'transparent' }}
              >
                <Text style={{ color: on ? theme.onYellow : ink, fontSize: 15, fontWeight: '800' }}>{key === 'pro' ? t("Pro") : t("Esencial")}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={{ gap: 12 }}>
          {BENEFITS[tier].map(({ icon: Icon, label }) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: plate }}>
                <Icon color={theme.yellow} size={14} />
              </View>
              <Text style={{ color: ink, fontSize: 15, fontWeight: '600', lineHeight: 20, flex: 1 }}>{t(label)}</Text>
            </View>
          ))}
        </View>

        <View style={{ flex: 1, minHeight: 8 }} />

        <Feedback message={error} />

        {paysOnWeb ? (
          <View style={{ borderRadius: 18, borderCurve: 'continuous', backgroundColor: plate, padding: 16, gap: 6 }}>
            <Text style={{ color: ink, fontSize: 15, fontWeight: '800' }}>{t("Ya tienes una suscripción activa")}</Text>
            <Text style={{ color: soft, fontSize: 13.5, lineHeight: 20 }}>{t("La contrataste desde la web. Adminístrala desde ahí para no pagar dos veces.")}</Text>
          </View>
        ) : !purchasesAvailable() ? (
          notice(t("Las compras dentro de la app todavía no están disponibles. Puedes contratar tu plan desde la web."))
        ) : offering.isLoading ? (
          notice(t("Cargando el precio…"))
        ) : item ? (
          /* El precio y el periodo se toman de la tienda, nunca escritos a
             mano: es lo que de verdad se le va a cobrar y en su moneda. */
          <View accessibilityRole={items.length > 1 ? 'radiogroup' : undefined} style={{ gap: 10 }}>
            {items.map((option) => {
              const selected = option.identifier === item.identifier;
              const intro = introLabel(option, t);
              const perMonth = option.product.subscriptionPeriod === 'P1Y' ? option.product.pricePerMonthString : null;
              const yearly = option.product.subscriptionPeriod === 'P1Y';
              const sub = perMonth ? t("Equivale a {{price}} al mes", { price: perMonth }) : intro;
              return (
                <Pressable
                  key={option.identifier}
                  accessibilityRole={items.length > 1 ? 'radio' : undefined}
                  accessibilityState={items.length > 1 ? { checked: selected } : undefined}
                  disabled={items.length < 2 || busy}
                  onPress={() => setChosenId(option.identifier)}
                  style={{ minHeight: 68, borderRadius: 18, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 2, borderColor: selected ? theme.yellow : line, backgroundColor: selected ? plate : 'transparent' }}
                >
                  <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: selected ? 6 : 2, borderColor: selected ? theme.yellow : '#6E675E' }} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: ink, fontSize: 16, fontWeight: '800' }}>{yearly ? t("Anual") : t("Mensual")}</Text>
                    {sub ? <Text style={{ color: soft, fontSize: 13 }}>{sub}</Text> : null}
                  </View>
                  <Text style={{ color: ink, fontSize: 16, fontWeight: '800' }}>{option.product.priceString}<Text style={{ color: soft, fontSize: 13, fontWeight: '700' }}>{yearly ? t("/año") : t("/mes")}</Text></Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          renderOfferingProblem()
        )}

        {/* Apple exige que restaurar compras, términos y privacidad estén a la vista. */}
        <View style={{ gap: 12 }}>
          {canBuy ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => buy(item!)}
              style={({ pressed }) => ({ height: 56, borderRadius: 16, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? theme.yellowPressed : theme.yellow, opacity: busy ? 0.6 : 1 })}
            >
              {busy ? <ActivityIndicator color={theme.onYellow} /> : <Text style={{ color: theme.onYellow, fontSize: 17, fontWeight: '800' }}>{t("Suscribirme")}</Text>}
            </Pressable>
          ) : null}
          <Text style={{ color: soft, fontSize: 12, lineHeight: 18, textAlign: 'center' }}>
            {canBuy ? t("La suscripción se renueva sola hasta que la canceles desde los ajustes de tu tienda.") + ' ' : ''}
            <Text accessibilityRole="button" disabled={busy || !purchasesAvailable()} onPress={restorePurchases} style={{ color: ink, fontWeight: '700', opacity: purchasesAvailable() ? 1 : 0.5 }}>{t("Restaurar compras")}</Text>
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
            <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} hitSlop={8}>
              <Text style={{ color: soft, fontSize: 12, textDecorationLine: 'underline' }}>{t("Términos de uso")}</Text>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} hitSlop={8}>
              <Text style={{ color: soft, fontSize: 12, textDecorationLine: 'underline' }}>{t("Aviso de privacidad")}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
