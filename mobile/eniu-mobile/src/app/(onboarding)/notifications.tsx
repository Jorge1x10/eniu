import { Redirect, router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { BrandMark } from '@/components/brand-line';
import { Button } from '@/components/ui/button';
import { useEniuTheme } from '@/constants/eniu-theme';
import { useOnboarding } from '@/features/onboarding/onboarding-context';
import { OnboardingHeader, OnboardingScreen, OnboardingTitle } from '@/features/onboarding/onboarding-header';
import { usePushToggle } from '@/features/push/use-push';
import { currentLocale } from '@/i18n/formats';
import { deviceCurrency } from '@/lib/regions';

/**
 * Antes de que el sistema pregunte, se explica para qué son los avisos: si
 * la persona dice que no en el diálogo del sistema, la app ya no puede volver
 * a preguntar. "Ahora no" no lo pide; queda en Ajustes › Avisos.
 */
export default function OnboardingNotificationsScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { draft } = useOnboarding();
  const push = usePushToggle();

  if (!draft.businessName || !draft.firstProduct) return <Redirect href="/(onboarding)/business" />;

  const total = new Intl.NumberFormat(currentLocale(), { style: 'currency', currency: deviceCurrency(), maximumFractionDigits: 0 }).format(154);

  async function activate() {
    await push.enable();
    router.push('/(onboarding)/ready');
  }

  async function later() {
    await push.dismiss();
    router.push('/(onboarding)/ready');
  }

  return (
    <OnboardingScreen>
      <OnboardingHeader step={3} onBack={() => router.back()} />

      {/* Ilustración: dos avisos como se verían en la pantalla bloqueada. */}
      <Animated.View
        entering={FadeIn.duration(360)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={t("Ejemplo de aviso: nuevo pedido en la mesa 4")}
        style={{ marginTop: 32, minHeight: 230, borderRadius: 28, borderCurve: 'continuous', backgroundColor: theme.authHero, paddingHorizontal: 18, paddingVertical: 24, justifyContent: 'center', gap: 10 }}
      >
        <View style={{ backgroundColor: theme.heroCard, borderRadius: 18, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: 0.55, transform: [{ scale: 0.94 }] }}>
          <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: theme.yellow }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.heroText, fontSize: 13, fontWeight: '700' }}>{t("Pedido listo · Mesa 2")}</Text>
            <Text style={{ color: theme.heroMuted, fontSize: 12 }}>{t("Salió de cocina hace 1 min")}</Text>
          </View>
        </View>
        <View style={{ backgroundColor: theme.ticketPaper, borderRadius: 18, borderCurve: 'continuous', padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, ...theme.heroShadow }}>
          <BrandMark size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text numberOfLines={1} style={{ flexShrink: 1, color: theme.ticketInk, fontSize: 14, fontWeight: '800' }}>{t("Nuevo pedido · Mesa 4")}</Text>
              <Text style={{ color: theme.ticketInkMuted, fontSize: 12 }}>{t("ahora")}</Text>
            </View>
            <Text style={{ color: theme.ticketInkMuted, fontSize: 13 }}>{t("David pidió 3 productos · {{total}}", { total })}</Text>
          </View>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInDown.duration(320).delay(60)}>
        <OnboardingTitle
          marginTop={30}
          title={t("Que ningún pedido se quede esperando")}
          subtitle={t("Te avisamos cuando llegue un pedido, cuando esté listo para entregar y cuando tu menú alcance una meta de vistas.")}
        />
      </Animated.View>

      <View style={{ flex: 1, minHeight: 24 }} />
      <View style={{ gap: 6 }}>
        <Button size="lg" loading={push.busy} onPress={activate}>{t("Activar avisos")}</Button>
        <Pressable accessibilityRole="button" onPress={later} style={({ pressed }) => ({ minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: theme.muted, fontSize: 15, fontWeight: '700' }}>{t("Ahora no")}</Text>
        </Pressable>
      </View>
    </OnboardingScreen>
  );
}
