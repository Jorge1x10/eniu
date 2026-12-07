import { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { BrandLine } from '@/components/brand-line';
import { ChevronLeftIcon } from '@/components/ui/icons';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';

/**
 * Entrada de las pantallas de acceso: el contenido aparece subiendo desde
 * 25 pt más abajo en 0.5 s. El bloque de abajo sale 80 ms después del de
 * arriba para que se lea como una secuencia. Reanimated respeta por defecto
 * la opción de reducir movimiento del sistema. El builder se crea en cada uso
 * porque `.delay()` modifica la instancia.
 */
const REVEAL_MS = 500;
const REVEAL_STAGGER_MS = 80;
export const reveal = (delay = 0) => FadeInDown.duration(REVEAL_MS).delay(delay);

/**
 * Volver: círculo de 44. `light` es blanco con sombra (sobre la crema);
 * `dark`, translúcido sobre el bloque oscuro.
 */
export function BackButton({ onPress, tone = 'light' }: { onPress: () => void; tone?: 'light' | 'dark' }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const dark = tone === 'dark';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("Volver")}
      onPress={onPress}
      style={({ pressed }) => ({
        ...(dark ? { backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 22 } : cardStyle(theme, 22)),
        width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1,
      })}
    >
      <ChevronLeftIcon color={dark ? theme.heroText : theme.text} size={16} />
    </Pressable>
  );
}

type HeroProps = PropsWithChildren<{
  variant?: 'hero';
  headline: ReactNode;
  onBack?: () => void;
}>;

type CompactProps = PropsWithChildren<{
  variant: 'compact';
  title: string;
  subtitle: string;
  onBack?: () => void;
  /** A la derecha de Volver, p. ej. el enlace "Iniciar sesión". */
  headerRight?: ReactNode;
}>;

function Frame({ children, backgroundColor, contentStyle }: PropsWithChildren<{ backgroundColor: string; contentStyle?: object }>) {
  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor }}
        contentContainerStyle={[{ flexGrow: 1 }, contentStyle]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Bloque oscuro con el titular y, debajo, la hoja crema con el formulario. */
function HeroShell({ headline, onBack, children }: HeroProps) {
  const theme = useEniuTheme();
  const insets = useSafeAreaInsets();
  return (
    <Frame backgroundColor={theme.authHero}>
      <View style={{ backgroundColor: theme.authHero, overflow: 'hidden', paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
        {/* Más a la derecha y más arriba que en Bienvenida: aquí el titular es
            más ancho y la línea no debe cruzarlo. */}
        <BrandLine color={theme.yellow} width={260} height={240} strokeWidth={1.8} style={{ position: 'absolute', right: -130, top: insets.top - 70 }} />
        <View style={{ minHeight: 44 }}>{onBack ? <BackButton tone="dark" onPress={onBack} /> : null}</View>
        <Animated.View entering={reveal()} style={{ paddingTop: 64, paddingBottom: 32, paddingHorizontal: 4 }}>
          <Text accessibilityRole="header" style={{ color: theme.heroText, fontSize: 40, lineHeight: 42, fontWeight: '800', letterSpacing: -1.2 }}>
            {headline}
          </Text>
        </Animated.View>
      </View>
      <View
        style={{
          flex: 1, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous',
          backgroundColor: theme.background, paddingTop: 28, paddingHorizontal: 20, paddingBottom: insets.bottom + 16,
        }}
      >
        {/* La hoja se queda quieta (si se moviera dejaría ver el bloque oscuro
            por sus esquinas); lo que entra es su contenido. */}
        <Animated.View entering={reveal(REVEAL_STAGGER_MS)} style={{ flex: 1, gap: 18 }}>{children}</Animated.View>
      </View>
    </Frame>
  );
}

/** Pantalla clara: Volver, título grande y el formulario. */
function CompactShell({ title, subtitle, onBack, headerRight, children }: CompactProps) {
  const theme = useEniuTheme();
  const insets = useSafeAreaInsets();
  return (
    <Frame backgroundColor={theme.background} contentStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: insets.bottom + 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }}>
        {onBack ? <BackButton onPress={onBack} /> : <View />}
        {headerRight}
      </View>
      <Animated.View entering={reveal()} style={{ marginTop: 24, gap: 8 }}>
        <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 32, lineHeight: 35, fontWeight: '800', letterSpacing: -0.8 }}>{title}</Text>
        <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>{subtitle}</Text>
      </Animated.View>
      {/* Cada pantalla pone un `<View style={{ flex: 1 }} />` antes de su CTA
          para que quede abajo. */}
      <Animated.View entering={reveal(REVEAL_STAGGER_MS)} style={{ flex: 1, marginTop: 28, gap: 18 }}>{children}</Animated.View>
    </Frame>
  );
}

export function AuthShell(props: HeroProps | CompactProps) {
  return props.variant === 'compact' ? <CompactShell {...props} /> : <HeroShell {...props} />;
}

/** Separador "o" entre el formulario y los botones de Apple y Google. */
export function AuthDivider() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
      <Text style={{ color: theme.muted, fontSize: 13 }}>{t("o")}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
    </View>
  );
}
