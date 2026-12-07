import { router } from 'expo-router';
import { Pressable, Text, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ChevronLeftIcon, PlusIcon } from '@/components/ui/icons';
import { useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';

type Props = {
  title: string;
  /** Sobretítulo en mayúsculas, p. ej. el nombre del menú. */
  overline?: string;
  /** Texto de la ayuda bajo el título. */
  subtitle?: string;
  /** Píldora oscura "+ Nuevo" a la derecha. */
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
};

/**
 * Encabezado de las pantallas internas, como en el diseño v3: flecha de volver
 * sin marco junto al título, la ayuda debajo y, a la derecha, la píldora
 * oscura "+ Nuevo". El sobretítulo (p. ej. el nombre del menú) va arriba.
 */
export function ScreenHeader({ title, overline, subtitle, actionLabel, onAction, actionDisabled = false }: Props) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const topPadding = useScreenTopPadding();
  const pill = isDark ? { backgroundColor: theme.text, color: theme.background } : { backgroundColor: '#111111', color: '#FFFFFF' };
  return (
    <View style={{ paddingTop: topPadding, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Volver")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
        >
          <ChevronLeftIcon color={theme.text} size={18} />
        </Pressable>
        <View style={{ flex: 1 }}>
          {overline ? <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' }}>{overline}</Text> : null}
          <Text accessibilityRole="header" numberOfLines={2} style={{ color: theme.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 }}>{title}</Text>
        </View>
        {actionLabel ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: actionDisabled }}
            disabled={actionDisabled}
            onPress={onAction}
            style={({ pressed }) => ({ height: 36, paddingHorizontal: 12, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: pill.backgroundColor, opacity: actionDisabled ? 0.4 : pressed ? 0.8 : 1 })}
          >
            <PlusIcon color={pill.color} size={14} />
            <Text style={{ color: pill.color, fontSize: 14, fontWeight: '800' }}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
      {subtitle ? <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{subtitle}</Text> : null}
    </View>
  );
}
