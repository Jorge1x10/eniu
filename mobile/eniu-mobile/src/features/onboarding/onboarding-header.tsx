import { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { ChevronLeftIcon } from '@/components/ui/icons';
import { useEniuTheme } from '@/constants/eniu-theme';

export const ONBOARDING_STEPS = 3;

/**
 * "Configura tu menú · 1 de 3" con Volver a la izquierda u Omitir a la
 * derecha, y debajo una barra por paso: los hechos y el actual en negro, los
 * que faltan en el riel. Que se vea cuánto falta ayuda a terminar.
 */
export function OnboardingHeader({ step, onBack, onSkip }: { step: number; onBack?: () => void; onSkip?: () => void }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const label = t("Configura tu menú · {{current}} de {{total}}", { current: step, total: ONBOARDING_STEPS });
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Volver")}
            onPress={onBack}
            style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
          >
            <ChevronLeftIcon color={theme.text} size={16} />
          </Pressable>
        ) : null}
        <Text style={{ flex: 1, color: theme.muted, fontSize: 13, fontWeight: '700' }}>{label}</Text>
        {onSkip ? (
          <Pressable accessibilityRole="button" onPress={onSkip} style={({ pressed }) => ({ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: theme.muted, fontWeight: '600', fontSize: 15 }}>{t("Omitir")}</Text>
          </Pressable>
        ) : null}
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t("Paso {{current}} de {{total}}", { current: step, total: ONBOARDING_STEPS })}
        accessibilityValue={{ min: 1, max: ONBOARDING_STEPS, now: step }}
        style={{ flexDirection: 'row', gap: 6 }}
      >
        {Array.from({ length: ONBOARDING_STEPS }, (_, index) => (
          <View key={index} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: index < step ? theme.text : theme.track }} />
        ))}
      </View>
    </View>
  );
}

/**
 * Marco de cada paso: fondo crema, márgenes de 20 y el contenido en columna.
 * Cada pantalla pone un `<View style={{ flex: 1 }} />` antes de sus botones
 * para que queden abajo.
 */
export function OnboardingScreen({ children }: PropsWithChildren) {
  const theme = useEniuTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Título y bajada de cada paso. */
export function OnboardingTitle({ title, subtitle, marginTop = 32 }: { title: string; subtitle: string; marginTop?: number }) {
  const theme = useEniuTheme();
  return (
    <View style={{ marginTop, gap: 8 }}>
      <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 30, lineHeight: 33, fontWeight: '800', letterSpacing: -0.8 }}>{title}</Text>
      <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>{subtitle}</Text>
    </View>
  );
}
