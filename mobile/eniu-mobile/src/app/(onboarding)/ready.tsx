import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { DrawingBrandLine } from '@/components/brand-line';
import { Button } from '@/components/ui/button';
import { CheckIcon, PrinterIcon, ShareIcon } from '@/components/ui/icons';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useBusiness } from '@/features/business/business-context';
import { catalogueKeys } from '@/features/catalogues/catalogue-api';
import { useOnboarding } from '@/features/onboarding/onboarding-context';
import { deviceTimezone } from '@/lib/analytics-range';
import { ApiError, api } from '@/lib/api';
import { deviceCurrency } from '@/lib/regions';
import type { Business, Catalogue, Product } from '@/types/models';

type Publication = { is_published: boolean; public_url?: string | null };

const STEP_LABELS = ['Creando tu negocio…', 'Armando tu menú…', 'Publicándolo…'];
const CATALOGUE_NAME = 'Menú principal';

/**
 * Crea el recurso reutilizando el que ya exista si el nombre choca.
 *
 * Un intento anterior pudo haber creado el menú y fallado después (una
 * respuesta perdida, por ejemplo). Sin esto, "Reintentar" chocaba para siempre
 * contra el nombre único y no había forma de avanzar.
 */
async function createOrReuse<T extends { name: string }>(
  create: () => Promise<T>,
  list: () => Promise<T[]>,
  name: string,
): Promise<T> {
  try {
    return await create();
  } catch (requestError) {
    if (requestError instanceof ApiError && requestError.status === 409) {
      const existing = await list();
      const match = existing.find((item) => item.name === name) ?? existing[0];
      if (match) return match;
    }
    throw requestError;
  }
}

export default function OnboardingReadyScreen() {
  const { t } = useTranslation();

  const theme = useEniuTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { addBusiness } = useBusiness();
  const { draft, business, catalogue, setProvisioned } = useOnboarding();
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  // Evita que StrictMode o un re-render dispare el alta dos veces.
  const startedRef = useRef(false);
  // Si el alta falla a la mitad, el reintento reutiliza el negocio ya creado en
  // lugar de dejar uno duplicado por cada intento.
  const businessRef = useRef<Business | null>(null);

  const provision = useCallback(async () => {
    setError('');
    try {
      setStep(0);
      let createdBusiness = businessRef.current;
      if (!createdBusiness) {
        // Moneda y zona salen del teléfono: sin esto todo negocio nace en
        // pesos mexicanos y en el huso de Ciudad de México, que sólo acierta
        // donde nació Eniu. Ambas se cambian después en Ajustes.
        createdBusiness = (await api.post<{ business: Business }>('businesses', {
          name: draft.businessName,
          currency: deviceCurrency(),
          timezone: deviceTimezone(),
        })).business;
        businessRef.current = createdBusiness;
        addBusiness(createdBusiness);
      }

      setStep(1);
      const cataloguesPath = `businesses/${createdBusiness.id}/catalogues`;
      const createdCatalogue = await createOrReuse<Catalogue>(
        async () => (await api.post<{ catalogue: Catalogue }>(cataloguesPath, { name: CATALOGUE_NAME })).catalogue,
        async () => (await api.get<{ catalogues: Catalogue[] }>(cataloguesPath)).catalogues,
        CATALOGUE_NAME,
      );

      const first = draft.firstProduct;
      if (first && first !== 'blank') {
        // Sin categoría: el menú público lo muestra igual y las categorías se
        // arman después. Un reintento no debe duplicarlo.
        const productsPath = `${cataloguesPath}/${createdCatalogue.id}/products`;
        const existing = await api.get<{ products: Product[] }>(productsPath);
        if (!existing.products.some((product) => product.name === first.name)) {
          await api.post<{ product: Product }>(productsPath, { name: first.name, price: first.price });
        }
      }

      setStep(2);
      const published = await api.post<{ catalogue: Catalogue }>(`${cataloguesPath}/${createdCatalogue.id}/publish`);
      queryClient.setQueryData<{ catalogues: Catalogue[] }>(catalogueKeys.all(createdBusiness.id), { catalogues: [published.catalogue] });
      setProvisioned(createdBusiness, published.catalogue);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("No fue posible terminar la configuración."));
    }
  }, [addBusiness, draft.businessName, draft.firstProduct, queryClient, setProvisioned, t]);

  useEffect(() => {
    if (startedRef.current || business) return;
    startedRef.current = true;
    provision();
  }, [business, provision]);

  const query = useQuery({
    queryKey: ['onboarding-publication', business?.id, catalogue?.id],
    queryFn: () => api.get<{ publication: Publication }>(`businesses/${business!.id}/catalogues/${catalogue!.id}/publication`),
    enabled: Boolean(business && catalogue),
  });
  const publicUrl = query.data?.publication.public_url;

  if (!draft.businessName || !draft.firstProduct) return <Redirect href="/(onboarding)/business" />;

  function retry() {
    startedRef.current = true;
    provision();
  }

  async function share() {
    if (publicUrl) await Share.share({ title: t("Mi menú digital"), message: `${publicUrl}?src=share`, url: `${publicUrl}?src=share` });
  }
  // La app no imprime hojas: lleva a "Publicar y compartir", donde el QR se
  // descarga en alta calidad para imprimirlo.
  function printQr() {
    if (business && catalogue) router.replace({ pathname: '/(tabs)/(menus)/[catalogueId]/publication', params: { catalogueId: catalogue.id } });
  }

  const softButton = ({ pressed }: { pressed: boolean }) => ({
    flex: 1, minHeight: 48, borderRadius: 14, borderCurve: 'continuous' as const, flexDirection: 'row' as const, alignItems: 'center' as const,
    justifyContent: 'center' as const, gap: 8, backgroundColor: theme.surfaceAlt, opacity: pressed ? 0.7 : 1,
  });

  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16, flexGrow: 1 }}>
      {error ? (
        <>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 32, lineHeight: 35, fontWeight: '800', letterSpacing: -0.8, marginTop: 24 }}>{t("No pudimos terminar")}</Text>
          <Animated.View entering={FadeIn.duration(240)} style={{ ...cardStyle(theme, 20), marginTop: 20, padding: 18, gap: 14 }}>
            <Text selectable style={{ color: theme.text, fontSize: 15, lineHeight: 22 }}>{error}</Text>
            <Button onPress={retry}>{t("Reintentar")}</Button>
          </Animated.View>
        </>
      ) : !publicUrl ? (
        <>
          <View style={{ marginTop: 24, height: 200, borderRadius: 28, borderCurve: 'continuous', backgroundColor: theme.authHero, alignItems: 'center', justifyContent: 'center' }}>
            <DrawingBrandLine color={theme.yellow} width={150} height={140} />
          </View>
          <Animated.View entering={FadeInDown.duration(320)} style={{ gap: 8, marginTop: 28 }}>
            <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 30, lineHeight: 33, fontWeight: '800', letterSpacing: -0.8 }}>{t("Dejando todo listo")}</Text>
            <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>{t("Estamos creando tu negocio y tu primer menú. Tarda unos segundos.")}</Text>
          </Animated.View>
          <View accessibilityRole="list" style={{ gap: 14, marginTop: 24 }}>
            {STEP_LABELS.map((label, index) => {
              const done = index < step;
              const current = index === step;
              return (
                <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }} accessibilityLabel={`${t(label)} ${done ? t("Hecho") : current ? t("En curso") : t("Pendiente")}`}>
                  <View style={{ width: 28, height: 28, borderRadius: 99, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? theme.text : 'transparent', borderWidth: done ? 0 : 2, borderColor: current ? theme.text : theme.track }}>
                    {done ? <CheckIcon color={theme.background} size={13} /> : current ? <ActivityIndicator size="small" color={theme.text} /> : null}
                  </View>
                  <Text style={{ color: done || current ? theme.text : theme.muted, fontSize: 16, fontWeight: current ? '800' : '600' }}>{t(label)}</Text>
                </View>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <Animated.View entering={FadeInDown.duration(320)} style={{ gap: 0 }}>
            <View style={{ ...cardStyle(theme, 999), alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 14, paddingVertical: 8 }}>
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: theme.success, alignItems: 'center', justifyContent: 'center' }}>
                <CheckIcon color="#FFFFFF" size={14} />
              </View>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>{t("Primer logro desbloqueado: menú publicado")}</Text>
            </View>
            <Text accessibilityRole="header" style={{ marginTop: 22, color: theme.text, fontSize: 34, lineHeight: 36, fontWeight: '800', letterSpacing: -1 }}>
              {t("Tu menú ya está")} {/* Espacio que no corta: el resaltado no se parte en dos renglones. */}
              <Text style={{ backgroundColor: theme.yellow, color: theme.onYellow }}>{t("en línea").replace(/ /g, '\u00A0')}</Text>
            </Text>
            <Text style={{ marginTop: 8, color: theme.muted, fontSize: 15, lineHeight: 22 }}>{t("Imprime este código, pégalo en la mesa y tus clientes lo abren desde su teléfono.")}</Text>
          </Animated.View>

          <Animated.View entering={FadeInDown.duration(380).delay(80)} style={{ ...cardStyle(theme, 28), marginTop: 22, padding: 22, alignItems: 'center', gap: 14 }}>
            {/* Blanco en los dos modos: el QR necesita fondo claro para leerse. */}
            <View accessible accessibilityRole="image" accessibilityLabel={t("Código QR de tu menú")} style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderCurve: 'continuous', borderWidth: 1.5, borderColor: 'rgba(17,17,17,0.08)', padding: 10 }}>
              <QRCode value={`${publicUrl}?src=qr`} size={168} color="#111111" backgroundColor="#FFFFFF" />
            </View>
            <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 2 }}>
              <Text numberOfLines={1} style={{ color: theme.text, fontSize: 17, fontWeight: '800', textAlign: 'center' }}>{draft.businessName}</Text>
              <Text selectable numberOfLines={1} ellipsizeMode="middle" style={{ alignSelf: 'stretch', textAlign: 'center', color: theme.muted, fontSize: 13, fontFamily: process.env.EXPO_OS === 'ios' ? 'Menlo' : 'monospace' }}>{publicUrl.replace(/^https?:\/\//, '')}</Text>
            </View>
            <View style={{ alignSelf: 'stretch', flexDirection: 'row', gap: 10 }}>
              <Pressable accessibilityRole="button" onPress={printQr} style={softButton}><PrinterIcon color={theme.text} size={18} /><Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Imprimir QR")}</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={share} style={softButton}><ShareIcon color={theme.text} size={17} /><Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Compartir")}</Text></Pressable>
            </View>
          </Animated.View>
        </>
      )}

      <View style={{ flex: 1, minHeight: 24 }} />
      {publicUrl ? (
        <View style={{ gap: 6 }}>
          <Button size="lg" onPress={() => router.replace('/(tabs)/(home)')}>{t("Ir a mi panel")}</Button>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(publicUrl)} style={({ pressed }) => ({ minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Ver mi menú")}</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}
