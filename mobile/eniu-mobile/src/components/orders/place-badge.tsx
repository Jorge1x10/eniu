import { Text, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useEniuTheme } from '@/constants/eniu-theme';
import type { TableLabel } from '@/types/models';

/**
 * El tono dice en qué va el pedido: amarillo por aceptar, oscuro en cocina,
 * verde listo; `neutral` cuando el estado ya lo dice otra cosa (una cuenta).
 * `ink` es la insignia negra con letras amarillas de la comanda.
 */
export type PlaceTone = 'pending' | 'kitchen' | 'ready' | 'neutral' | 'ink';

/** "MESA 4", "LLEVAR" o "ENVÍO" en un cuadro de 48. */
export function PlaceBadge({ table, tone = 'neutral', size = 48 }: { table: TableLabel; tone?: PlaceTone; size?: number }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  // En oscuro el "negro" de cocina se invierte a crema para no perderse.
  const dark = isDark ? { backgroundColor: theme.text, color: theme.background } : { backgroundColor: '#111111', color: '#FBF7EC' };
  const colors = {
    pending: { backgroundColor: theme.yellow, color: theme.onYellow },
    kitchen: dark,
    ready: { backgroundColor: theme.success, color: isDark ? theme.background : '#FFFFFF' },
    neutral: { backgroundColor: theme.surfaceAlt, color: theme.text },
    ink: { backgroundColor: '#111111', color: theme.yellow },
  }[tone];
  const top = table.delivery ? t("ENVÍO") : table.takeaway ? t("LLEVAR") : t("MESA");
  const label = table.delivery ? t("A domicilio") : table.takeaway ? t("Para llevar") : t("Mesa {{number}}", { number: table.number });
  const number = table.delivery || table.takeaway ? null : table.number;
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size * 0.29, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', flexShrink: 0, backgroundColor: colors.backgroundColor }}
    >
      <Text style={{ color: colors.color, fontSize: number == null ? 10 : 9, fontWeight: '800', letterSpacing: 0.6 }}>{top}</Text>
      {number != null ? <Text style={{ color: colors.color, fontSize: size * 0.4, lineHeight: size * 0.46, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{number}</Text> : null}
    </View>
  );
}
