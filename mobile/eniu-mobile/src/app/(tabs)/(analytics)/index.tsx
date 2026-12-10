import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BusinessSwitcher } from '@/components/business-switcher';
import { Button } from '@/components/ui/button';
import { LockIcon, ShareIcon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { catalogueKeys, listCatalogues } from '@/features/catalogues/catalogue-api';
import { fetchOrderStats, orderStatsKeys } from '@/features/orders/order-stats';
import { useOrders } from '@/features/orders/orders-context';
import { currentLocale, formatCurrency } from '@/i18n/formats';
import { visitsPath } from '@/lib/analytics-range';
import { api } from '@/lib/api';
import type { Analytics } from '@/types/models';

type Range = '7' | '30';


function SectionLabel({ children }: { children: string }) {
  const theme = useEniuTheme();
  return <Text accessibilityRole="header" style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' }}>{children}</Text>;
}

/**
 * Barras por día con su inicial debajo. La más alta, en amarillo. Sin visitas,
 * barras mínimas: nunca una gráfica plana que parezca rota.
 */
function DailyBars({ values, labels }: { values: number[]; labels: string[] }) {
  const theme = useEniuTheme();
  const max = Math.max(1, ...values);
  const peak = values.indexOf(Math.max(...values));
  const dense = values.length > 10;
  return (
    <View accessible={false} style={{ height: 110, flexDirection: 'row', alignItems: 'flex-end', gap: dense ? 2 : 6 }}>
      {values.map((value, index) => (
        <View key={index} style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
          <View style={{ width: '100%', height: Math.max(4, Math.round((value / max) * 84)), borderRadius: dense ? 3 : 8, backgroundColor: value === 0 ? theme.surfaceAlt : index === peak ? theme.yellow : theme.text }} />
          <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 11, fontWeight: '600', height: 14 }}>{labels[index] ?? ''}</Text>
        </View>
      ))}
    </View>
  );
}

/** Nombres cortos para la leyenda; una fuente nueva usa la etiqueta que manda el backend. */
const SOURCE_SHORT: Record<string, string> = { qr: 'QR de mesa', whatsapp: 'WhatsApp', direct: 'Enlace', social: 'Redes', web: 'Sitio web' };

export default function AnalyticsScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const topPadding = useScreenTopPadding();
  const { selectedBusiness } = useBusiness();
  const { analyticsScope, limits } = usePlan();
  const [range, setRange] = useState<Range>('7');
  // El gratuito ve el resumen de 7 días; el informe de 30 lleva candado.
  const isSummary = analyticsScope === 'summary';
  const visitsScope = isSummary ? 'summary' : 'full';
  const menus = useQuery({ queryKey: catalogueKeys.all(selectedBusiness?.id), queryFn: () => listCatalogues(selectedBusiness!.id), enabled: Boolean(selectedBusiness) });
  const selected = menus.data?.catalogues[0];
  const analytics = useQuery({ queryKey: ['analytics', visitsScope, selectedBusiness?.id, selected?.id, 30, selectedBusiness?.timezone], queryFn: () => api.get<Analytics>(visitsPath(visitsScope, selectedBusiness!.id, selected!.id, 30, selectedBusiness!.timezone)), enabled: Boolean(selectedBusiness && selected) && analyticsScope !== 'none' });
  const publication = useQuery({ queryKey: ['publication', selectedBusiness?.id, selected?.id] as const, queryFn: () => api.get<{ publication: { is_published: boolean; public_url?: string | null } }>(`businesses/${selectedBusiness?.id}/catalogues/${selected?.id}/publication`), enabled: Boolean(selectedBusiness && selected) });
  const publicUrl = publication.data?.publication.is_published ? publication.data.publication.public_url : null;
  // Con Pro en "sólo menú" no hay pedidos que contar ni nada que vender.
  const ordersAllowed = useOrders().available;
  const orderStats = useQuery({
    queryKey: orderStatsKeys.range(selectedBusiness?.id, Number(range), selectedBusiness?.timezone),
    queryFn: () => fetchOrderStats(selectedBusiness!.id, Number(range), selectedBusiness!.timezone),
    enabled: Boolean(selectedBusiness) && ordersAllowed,
  });

  const all = (analytics.data?.visits_over_time ?? []).map((point) => Number(point.views || 0));
  const days = range === '7' ? all.slice(-7) : all;
  const total = days.reduce((sum, value) => sum + value, 0);
  // Con 30 días de datos, la semana anterior sale de la misma serie; el resto
  // de los casos usa la comparación que ya calcula el backend.
  let change: number | null = null;
  if (range === '7' && !isSummary && all.length >= 14) {
    const previous = all.slice(-14, -7).reduce((sum, value) => sum + value, 0);
    change = previous > 0 ? Math.round(((total - previous) / previous) * 100) : null;
  } else {
    const fromBackend = analytics.data?.summary?.menu_views?.percentage_change;
    change = typeof fromBackend === 'number' ? Math.round(fromBackend) : null;
  }
  const changeText = change === null ? null
    : change === 0 ? (range === '7' ? t("Igual que la semana anterior") : t("Igual que el mes anterior"))
    : `${change > 0 ? '+' : ''}${change}% ${range === '7' ? t("vs. la semana anterior") : t("vs. el mes anterior")}`;

  const sources = (analytics.data?.sources ?? []).filter((source) => Number(source.views) > 0).sort((a, b) => Number(b.views) - Number(a.views));
  const sourcesTotal = Math.max(1, sources.reduce((sum, source) => sum + Number(source.views || 0), 0));
  const topProducts = (analytics.data?.top_products ?? []).filter((product) => Number(product.interactions) > 0).slice(0, 5);

  function chooseRange(next: Range) {
    if (next === '30' && isSummary) { router.push('/paywall'); return; }
    setRange(next);
  }
  function share() {
    if (publicUrl && selected) Share.share({ title: selected.name, message: publicUrl, url: publicUrl });
    else if (selected) router.push({ pathname: '/(tabs)/(menus)/[catalogueId]/publication', params: { catalogueId: selected.id } });
  }

  const locale = currentLocale();
  const series = days.length ? days : Array(range === '7' ? 7 : 30).fill(0);
  // Iniciales del día (L M M J V S D) en 7 días; en 30, una marca por semana.
  const dayLabels = series.map((_, index) => {
    const date = analytics.data?.visits_over_time?.slice(-series.length)[index]?.date;
    if (!date) return '';
    if (range === '30') return index % 7 === 0 ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`)) : '';
    return new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  });
  const stats = orderStats.data;
  const money = (amount: string | number) => formatCurrency(Number(amount || 0), selectedBusiness?.currency || 'MXN');
  const topOrdered = (stats?.top_products ?? []).slice(0, 5);
  const sourceColors = [theme.text, '#8A8378', theme.track, theme.yellowPressed, theme.muted];
  const sourceShares = sources.map((source) => Math.round((Number(source.views) * 100) / sourcesTotal));

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <BusinessSwitcher variant="inline" />
        <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.8 }}>{t("Analíticas")}</Text>
      </View>
      {selectedBusiness && analyticsScope !== 'none' ? (
        <View accessibilityRole="tablist" accessibilityLabel={t("Periodo")} style={{ flexDirection: 'row', padding: 3, borderRadius: 12, borderCurve: 'continuous', backgroundColor: theme.surfaceAlt, marginBottom: 2 }}>
          {(['7', '30'] as const).map((key) => {
            const on = range === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => chooseRange(key)}
                style={({ pressed }) => ({ height: 34, paddingHorizontal: 12, borderRadius: 9, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: on ? theme.surface : 'transparent', opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ color: on ? theme.text : theme.muted, fontSize: 13, fontWeight: '800' }}>{key === '7' ? t("7 días") : t("30 días")}</Text>
                {key === '30' && isSummary ? <LockIcon color={theme.muted} size={11} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );

  let body;
  if (!selectedBusiness) body = <EmptyState title={t("Sin negocio seleccionado")} description={t("Crea un negocio desde Inicio.")} />;
  else if (analyticsScope === 'none') body = <EmptyState title={t("Tu plan actual no incluye analíticas")} description={t("Tus visitas se siguen registrando: al activarlo no empiezas de cero.")} />;
  else if (menus.isLoading || analytics.isLoading) body = <LoadingState label={t("Calculando analíticas…")} />;
  else if (menus.isError || analytics.isError) body = <ErrorState message={t("No pudimos cargar las analíticas.")} error={menus.error ?? analytics.error} onRetry={() => { menus.refetch(); analytics.refetch(); }} />;
  else if (!selected) body = <EmptyState title={t("Sin datos todavía")} description={t("Crea un menú para comenzar a registrar visitas.")} />;
  else body = (
    <>
      <View style={{ ...cardStyle(theme, 22), padding: 16, gap: 16 }}>
        <View style={{ flexDirection: 'row', gap: 20 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '600' }}>{t("Vistas del menú")}</Text>
            <Text selectable accessibilityLabel={t("{{count}} vistas", { count: total })} style={{ color: theme.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{total.toLocaleString(locale)}</Text>
            {changeText ? <Text style={{ color: change !== null && change < 0 ? theme.danger : change ? theme.success : theme.muted, fontSize: 12, fontWeight: '700' }}>{changeText}</Text> : null}
          </View>
          {ordersAllowed && stats ? (
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '600' }}>{t("Pedidos")}</Text>
              <Text style={{ color: theme.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{stats.summary.orders.toLocaleString(locale)}</Text>
              <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 12, fontWeight: '600' }}>{t("{{amount}} vendidos", { amount: money(stats.summary.revenue) })}</Text>
            </View>
          ) : null}
        </View>
        <View accessible accessibilityRole="image" accessibilityLabel={t("Vistas por día")}>
          <DailyBars values={series} labels={dayLabels} />
        </View>
        {total === 0 ? (
          <View style={{ gap: 12 }}>
            <Text style={{ color: theme.text, fontSize: 15, lineHeight: 21 }}>{t("Aún sin visitas. Comparte tu QR para empezar a medir.")}</Text>
            <Button onPress={share} trailingIcon={<ShareIcon color={theme.onYellow} size={16} />}>{t("Compartir")}</Button>
          </View>
        ) : null}
      </View>

      {ordersAllowed && topOrdered.length ? (
        <View style={{ ...cardStyle(theme, 22), overflow: 'hidden' }}>
          <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}><SectionLabel>{t("Lo más pedido")}</SectionLabel></View>
          {topOrdered.map((product, index) => (
            <View key={`${product.name}-${index}`} style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: theme.border }}>
              <Text style={{ width: 24, color: theme.muted, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{index + 1}</Text>
              <Text numberOfLines={1} style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: '700' }}>{product.name}</Text>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{product.units.toLocaleString(locale)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {isSummary ? (
        <View style={{ ...cardStyle(theme, 22), padding: 18, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><LockIcon color={theme.text} size={15} /></View>
            <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>{t("Informe completo")}</Text>
          </View>
          {[t("Lo más visto"), t("Las horas con más visitas"), t("De dónde llegan tus clientes")].map((item) => (
            <View key={item} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 6, height: 6, borderRadius: 99, backgroundColor: theme.yellowPressed }} />
              <Text style={{ color: theme.text, fontSize: 15 }}>{item}</Text>
            </View>
          ))}
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 19 }}>{t("Tus visitas se siguen registrando: al activarlo no empiezas de cero.")}</Text>
          <Button variant="secondary" onPress={() => router.push('/paywall')}>{t("Ver planes")}</Button>
        </View>
      ) : (
        <>
          {sources.length ? (
            <View style={{ ...cardStyle(theme, 22), paddingHorizontal: 16, paddingVertical: 14, gap: 12 }}>
              <SectionLabel>{t("De dónde llegan")}</SectionLabel>
              <View accessible={false} style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 }}>
                {sources.map((source, index) => (
                  <View key={source.key} style={{ flexGrow: Math.max(1, Number(source.views)), backgroundColor: sourceColors[index % sourceColors.length] }} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
                {sources.map((source, index) => (
                  <View key={source.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: sourceColors[index % sourceColors.length] }} />
                    <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '600' }}>{SOURCE_SHORT[source.key] ? t(SOURCE_SHORT[source.key]) : source.label || source.key} {sourceShares[index]}%</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {topProducts.length ? (
            <View style={{ ...cardStyle(theme, 22), overflow: 'hidden' }}>
              <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}><SectionLabel>{t("Lo más visto")}</SectionLabel></View>
              {topProducts.map((product, index) => (
                <View key={`${product.name}-${index}`} style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: theme.border }}>
                  <Text style={{ width: 24, color: theme.muted, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{index + 1}</Text>
                  <Text numberOfLines={1} style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: '700' }}>{product.name}</Text>
                  <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{t("{{count}} vistas", { count: Number(product.interactions) })}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
      {!limits.allow_orders ? (
        <View style={{ ...cardStyle(theme, 22), padding: 16, gap: 8 }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Las estadísticas de pedidos vienen con Pro")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Lo más pedido, cuánto vendes y tu ticket promedio, con los pedidos que recibes desde el menú.")}</Text>
          <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/paywall', params: { plan: 'pro' } })} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
        </View>
      ) : null}
    </>
  );

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding, paddingBottom: 24, gap: 16 }}>
      {header}
      {body}
    </ScrollView>
  );
}
