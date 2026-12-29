import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AppleAuthButton } from '@/components/apple-auth-button';
import { reveal } from '@/components/auth-shell';
import { BrandLine, BrandMark } from '@/components/brand-line';
import { Button } from '@/components/ui/button';
import { useEniuTheme } from '@/constants/eniu-theme';

/**
 * Primera pantalla sin sesión: la promesa de Eniu en el bloque oscuro y,
 * abajo, las tres salidas. Apple va aquí porque crea la cuenta en un toque;
 * Google está en Iniciar sesión (en Android, donde no hay Apple, sirve igual
 * para entrar que para registrarse).
 */
export default function WelcomeScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: theme.authHero, overflow: 'hidden' }}>
      <BrandLine color={theme.yellow} width={420} height={390} strokeWidth={1.6} style={{ position: 'absolute', right: -150, top: insets.top + 6, opacity: 0.9 }} />

      <View style={{ paddingTop: insets.top + 16, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <BrandMark />
        <Text aria-hidden style={{ color: theme.heroText, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 }}>eniu</Text>
      </View>

      <View style={{ flex: 1 }} />

      <Animated.View entering={reveal()} style={{ paddingHorizontal: 24, gap: 14 }}>
        <Text accessibilityRole="header" style={{ color: theme.heroText, fontSize: 40, lineHeight: 41, fontWeight: '800', letterSpacing: -1.2 }}>
          {t("Tu carta digital,")} <Text style={{ color: theme.yellow }}>{t("lista hoy.")}</Text>
        </Text>
        <Text style={{ color: theme.heroMuted, fontSize: 16, lineHeight: 23 }}>
          {t("Menú con QR, pedidos desde la mesa y caja con corte. Todo desde tu teléfono.")}
        </Text>
      </Animated.View>

      <View style={{ marginTop: 32, backgroundColor: theme.background, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous', paddingTop: 24, paddingHorizontal: 20, paddingBottom: insets.bottom + 20, gap: 12 }}>
        <Button size="lg" onPress={() => router.push('/(auth)/register')}>{t("Crear mi cuenta")}</Button>
        <AppleAuthButton mode="register" height={56} />
        <Pressable accessibilityRole="link" onPress={() => router.push('/(auth)/login')} style={({ pressed }) => ({ minHeight: 48, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>
            {t("Ya tengo cuenta")} · <Text style={{ fontWeight: '800' }}>{t("Iniciar sesión")}</Text>
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
