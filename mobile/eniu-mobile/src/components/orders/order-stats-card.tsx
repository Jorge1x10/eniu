import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ErrorState, LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { usePlan } from '@/features/auth/use-plan';
import { fetchOrderStats, orderStatsKeys } from '@/features/orders/order-stats';
import { currentLocale, formatCurrency } from '@/i18n/formats';
import type { Business } from '@/types/models';

/**
 * "Ventas": lo que se vendió por pedidos en el periodo, como la sección de
 * estadísticas del panel web. Es de pago; sin plan muestra qué incluye.
 */
export function OrderStatsCard({ business, days }: { business: Business; days: number }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { limits } = usePlan();
  const allowed = Boolean(limits.allow_orders);
  const stats = useQuery({
    queryKey: orderStatsKeys.range(business.id, days, business.timezone),
    queryFn: () => fetchOrderStats(business.id, days, business.timezone),
    enabled: allowed,
  });
  const money = (amount: string | number) => formatCurrency(Number(amount || 0), business.currency || 'MXN');

  if (!allowed) {
    return (
      <View style={{ ...cardStyle(theme, 22), padding: 18, gap: 10 }}>
        <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 17, fontWeight: '900' }}>{t("Las estadísticas de pedidos vienen con Esencial")}</Text>
        <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Lo más pedido, cuánto vendes y tu ticket promedio, con los pedidos que recibes desde el menú.")}</Text>
        <Pressable accessibilityRole="link" onPress={() => router.push('/paywall')} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
      </View>
    );
  }
  if (stats.isLoading) return <LoadingState label={t("Cargando estadísticas")} />;
  if (stats.isError || !stats.data) return <ErrorState message={t("No pudimos cargar las estadísticas.")} error={stats.error} onRetry={() => stats.refetch()} />;

  const { summary, top_products: top } = stats.data;
  const change = summary.revenue_change;
  const hour = summary.busiest_hour;
  const hourText = hour === null ? '—' : new Date(2000, 0, 1, hour).toLocaleTimeString(currentLocale(), { hour: 'numeric' });

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Figure label={t("Vendido")} value={money(summary.revenue)} detail={change === null ? undefined : `${change > 0 ? '+' : ''}${Math.round(change)}% ${t("vs. el periodo anterior")}`} strong />
        <Figure label={t("Pedidos")} value={summary.orders.toLocaleString(currentLocale())} />
        <Figure label={t("Ticket promedio")} value={money(summary.average_order)} />
        <Figure label={t("Hora con más pedidos")} value={hourText} />
      </View>
      {top.length ? (
        <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 12 }}>
          <Text accessibilityRole="header" style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' }}>{t("Lo más pedido")}</Text>
          {top.slice(0, 5).map((product, index) => (
            <View key={`${product.name}-${index}`} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                <Text style={{ width: 18, color: theme.muted, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{index + 1}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: '700' }}>{product.name}</Text>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{t("{{count}} pzas.", { count: product.units })}</Text>
              </View>
              <View style={{ marginLeft: 28, height: 6, borderRadius: 99, backgroundColor: theme.surfaceAlt }}>
                <View style={{ width: `${Math.max(3, product.share)}%`, height: 6, borderRadius: 99, backgroundColor: theme.yellow }} />
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Todavía no hay pedidos aceptados en este periodo.")}</Text>
      )}
    </View>
  );
}

function Figure({ label, value, detail, strong = false }: { label: string; value: string; detail?: string; strong?: boolean }) {
  const theme = useEniuTheme();
  return (
    <View style={{ ...(strong ? { backgroundColor: theme.hero, borderRadius: 18, borderCurve: 'continuous' as const } : cardStyle(theme, 18)), flexBasis: '47%', flexGrow: 1, padding: 14, gap: 2 }}>
      <Text style={{ color: strong ? theme.heroMuted : theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: strong ? theme.heroText : theme.text, fontSize: 24, fontWeight: '900', letterSpacing: -0.5, fontVariant: ['tabular-nums'] }}>{value}</Text>
      {detail ? <Text style={{ color: strong ? theme.heroMuted : theme.muted, fontSize: 12 }}>{detail}</Text> : null}
    </View>
  );
}
