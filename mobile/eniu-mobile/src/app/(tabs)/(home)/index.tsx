import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, Text, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BrandLine } from '@/components/brand-line';
import { BusinessSwitcher } from '@/components/business-switcher';
import { CreateBusinessCard } from '@/components/create-business-card';
import { MilestoneSheet } from '@/components/milestone-sheet';
import { PlaceBadge } from '@/components/orders/place-badge';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { ImageIcon, QrIcon } from '@/components/ui/icons';
import { ErrorState, LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
import { useAuth } from '@/features/auth/auth-context';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { catalogueKeys, listCatalogues } from '@/features/catalogues/catalogue-api';
import { useProductQuickActions } from '@/features/catalogues/product-quick-actions';
import { getLastCelebratedMilestone, getMilestoneNotificationsEnabled, nextUncelebratedMilestone, setLastCelebratedMilestone } from '@/features/milestones/milestone-store';
import { elapsed, liveUnits, tableState, type TableState } from '@/features/orders/order-display';
import { businessDate, fetchOrderStats, orderStatsKeys } from '@/features/orders/order-stats';
import { useOrders } from '@/features/orders/orders-context';
import { currentLocale } from '@/i18n/formats';
import { visitsPath } from '@/lib/analytics-range';
import { api } from '@/lib/api';
import { defaultPictureUrl } from '@/lib/product-image';
import type { Analytics, Catalogue, DiningTable, Product, TableAccount } from '@/types/models';

/** Con cuántos productos un menú deja de verse a medias. */
const ENOUGH_PRODUCTS = 5;
/** Mesas que caben en "Mesas ahora" antes de mandar a Pedidos. */
const TABLES_SHOWN = 12;

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const theme = useEniuTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 }}>
      <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>{title}</Text>
      {action ? (
        <Pressable accessibilityRole="link" onPress={onAction} hitSlop={12} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '700' }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Una cifra del día: etiqueta, número grande y una línea de contexto. */
function StatCard({ label, value, note, noteTone = 'muted' }: { label: string; value: string; note?: string | null; noteTone?: 'muted' | 'up' | 'down' }) {
  const theme = useEniuTheme();
  const noteColor = noteTone === 'up' ? theme.success : noteTone === 'down' ? theme.danger : theme.muted;
  return (
    <View style={{ ...cardStyle(theme, 20), flex: 1, padding: 16, gap: 6 }}>
      <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: theme.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{value}</Text>
      {note ? <Text style={{ color: noteColor, fontSize: 12, fontWeight: noteTone === 'muted' ? '600' : '700' }}>{note}</Text> : null}
    </View>
  );
}

/** Fila de "Cambio rápido": la disponibilidad se cambia con un toque. */
function QuickProductRow({ product, currency, businessId, catalogueId, divider }: { product: Product; currency: Intl.NumberFormat; businessId: string; catalogueId: string; divider: boolean }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { toggleAvailable } = useProductQuickActions(businessId, catalogueId);
  const uri = defaultPictureUrl(product);
  return (
    <View style={{ minHeight: 64, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: divider ? 1 : 0, borderTopColor: theme.border }}>
      {uri ? (
        <Image source={{ uri }} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: theme.surfaceAlt }} contentFit="cover" transition={150} />
      ) : (
        <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><ImageIcon color={theme.muted} size={17} /></View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2, opacity: product.is_available ? 1 : 0.55 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{product.name}</Text>
        <Text style={{ color: product.is_available ? theme.muted : theme.danger, fontSize: 13, fontWeight: '600' }}>
          {product.price == null ? t("Sin precio") : currency.format(Number(product.price))} · {product.is_available ? t("Disponible") : t("Agotado")}
        </Text>
      </View>
      <EniuSwitch value={product.is_available} onValueChange={() => toggleAvailable(product)} accessibilityLabel={t("{{name}} disponible", { name: product.name })} />
    </View>
  );
}

/** Bloque oscuro "N pedidos por aceptar" con el más viejo listo para aceptar. */
function PendingCard({ accounts, currency, onAccept }: { accounts: TableAccount[]; currency: Intl.NumberFormat; onAccept: (orderId: string) => Promise<void> }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const [busy, setBusy] = useState(false);
  const pending = accounts.flatMap((account) => account.orders.filter((order) => order.status === 'pending').map((order) => ({ order, account })))
    .sort((a, b) => a.order.created_at.localeCompare(b.order.created_at));
  if (!pending.length) {
    return (
      <View style={{ ...cardStyle(theme, 22), padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.success }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Todo al día")}</Text>
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{t("Te avisamos con un sonido cuando llegue otro pedido.")}</Text>
        </View>
      </View>
    );
  }
  const { order, account } = pending[0];
  const units = liveUnits(order);
  async function accept() {
    setBusy(true);
    try { await onAccept(order.id); } finally { setBusy(false); }
  }
  return (
    <View style={{ borderRadius: 26, borderCurve: 'continuous', backgroundColor: theme.authHero, padding: 18, gap: 14, overflow: 'hidden', ...theme.heroShadow }}>
      <BrandLine color="#3A342B" width={190} height={180} strokeWidth={2.4} withTail={false} style={{ position: 'absolute', right: -50, top: -30 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.yellow }} />
        <Text style={{ flex: 1, color: theme.heroText, fontSize: 14, fontWeight: '700' }}>{pending.length === 1 ? t("1 pedido por aceptar") : t("{{count}} pedidos por aceptar", { count: pending.length })}</Text>
      </View>
      <View style={{ backgroundColor: theme.heroCard, borderRadius: 18, borderCurve: 'continuous', padding: 14, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <PlaceBadge table={account.table} tone="pending" />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text numberOfLines={1} style={{ color: theme.heroText, fontSize: 16, fontWeight: '800' }}>{order.diner_name}</Text>
            <Text numberOfLines={1} style={{ color: theme.heroMuted, fontSize: 13 }}>
              {units === 1 ? t("1 producto") : t("{{count}} productos", { count: units })} · {elapsed(order.created_at, t)}
            </Text>
          </View>
          <Text style={{ color: theme.heroText, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{currency.format(Number(order.total))}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/(tabs)/(orders)/comanda/[orderId]', params: { orderId: order.id } })}
            style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 12, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
          >
            <Text style={{ color: theme.heroText, fontSize: 15, fontWeight: '700' }}>{t("Ver comanda")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Aceptar el pedido de {{name}}", { name: order.diner_name })}
            disabled={busy}
            onPress={accept}
            style={({ pressed }) => ({ flex: 1.4, minHeight: 44, borderRadius: 12, borderCurve: 'continuous', backgroundColor: theme.yellow, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}
          >
            <Text style={{ color: theme.onYellow, fontSize: 15, fontWeight: '800' }}>{t("Aceptar")}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** "Mesas ahora": cuatro por fila, cada una con su número y su estado. */
function TablesNow({ tables, accounts }: { tables: DiningTable[]; accounts: TableAccount[] }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const byTable = new Map(accounts.filter((account) => account.table.id).map((account) => [account.table.id, account]));
  const active = tables.filter((table) => table.is_active).sort((a, b) => a.number - b.number).slice(0, TABLES_SHOWN);
  const styles: Record<TableState, { backgroundColor: string; color: string; borderWidth?: number; borderColor?: string; label: string }> = {
    pending: { backgroundColor: theme.yellow, color: theme.onYellow, label: t("Pedido") },
    kitchen: { backgroundColor: theme.surface, color: theme.text, borderWidth: 1.5, borderColor: theme.text, label: t("Cocina") },
    ready: { backgroundColor: theme.success, color: isDark ? theme.background : '#FFFFFF', label: t("Lista") },
    open: { backgroundColor: theme.surface, color: theme.text, borderWidth: 1.5, borderColor: theme.fieldBorder, label: t("Abierta") },
    free: { backgroundColor: theme.surfaceAlt, color: theme.muted, label: t("Libre") },
  };
  const rows: (DiningTable | null)[][] = [];
  for (let index = 0; index < active.length; index += 4) {
    const row: (DiningTable | null)[] = active.slice(index, index + 4);
    while (row.length < 4) row.push(null);
    rows.push(row);
  }
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title={t("Mesas ahora")} action={t("Ver pedidos")} onAction={() => router.push('/(tabs)/(orders)')} />
      <View style={{ gap: 8 }}>
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map((table, index) => {
              if (!table) return <View key={`empty-${index}`} style={{ flex: 1 }} />;
              const style = styles[tableState(byTable.get(table.id))];
              return (
                <View
                  key={table.id}
                  accessible
                  accessibilityLabel={`${t("Mesa {{number}}", { number: table.number })}, ${style.label}`}
                  style={{ flex: 1, height: 62, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', gap: 1, backgroundColor: style.backgroundColor, borderWidth: style.borderWidth ?? 0, borderColor: style.borderColor }}
                >
                  <Text style={{ color: style.color, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{table.number}</Text>
                  <Text style={{ color: style.color, fontSize: 11, fontWeight: '700' }}>{style.label}</Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

/** "Siguiente paso": el primer pendiente para dejar el menú listo. */
function NextStepCard({ label, action, icon, onPress, progress }: { label: string; action: string; icon: ReactNode; onPress: () => void; progress: string }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("Siguiente paso")}: ${label}. ${progress}`}
      onPress={onPress}
      style={({ pressed }) => ({ ...cardStyle(theme, 20), padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.8 : 1 })}
    >
      <View style={{ width: 44, height: 44, borderRadius: 12, borderCurve: 'continuous', backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '700' }}>{t("Siguiente paso")}</Text>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{label}</Text>
      </View>
      <View style={{ minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: theme.surfaceAlt, justifyContent: 'center' }}>
        <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>{action}</Text>
      </View>
    </Pressable>
  );
}

/** Lo vendido un día, de `by_day`. */
function dayOf(byDay: { date: string; orders: number; revenue: string }[] | undefined, date: string) {
  const day = byDay?.find((entry) => entry.date === date);
  return day ? { orders: day.orders, revenue: Number(day.revenue) } : null;
}

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const topPadding = useScreenTopPadding();
  const { user } = useAuth();
  const { analyticsScope } = usePlan();
  const { selectedBusiness, isLoading: loadingBusinesses } = useBusiness();
  const orders = useOrders();
  const timezone = selectedBusiness?.timezone;
  const tablesQuery = useQuery({ queryKey: ['tables', selectedBusiness?.id] as const, queryFn: () => api.get<{ tables: DiningTable[] }>(`businesses/${selectedBusiness?.id}/tables`), enabled: Boolean(selectedBusiness) && orders.available });
  // "Con pedidos": el negocio los tiene activos o tiene mesas atendiéndose.
  const withOrders = orders.available && orders.loaded && (Boolean(orders.ordering?.enabled) || orders.accounts.length > 0);
  // Ocho días: hoy y el mismo día de la semana pasada, para comparar martes
  // con martes (un martes contra un lunes engaña).
  const weekStats = useQuery({
    queryKey: orderStatsKeys.range(selectedBusiness?.id, 8, timezone),
    queryFn: () => fetchOrderStats(selectedBusiness!.id, 8, timezone),
    enabled: Boolean(selectedBusiness) && orders.available,
  });
  const refetchStats = weekStats.refetch;
  // Aceptar un pedido lo suma a "Pedidos hoy".
  useEffect(() => { if (orders.available && orders.loaded) refetchStats(); }, [orders.accounts, orders.available, orders.loaded, refetchStats]);
  const catalogues = useQuery({ queryKey: catalogueKeys.all(selectedBusiness?.id), queryFn: () => listCatalogues(selectedBusiness!.id), enabled: Boolean(selectedBusiness) });
  const selectedCatalogue: Catalogue | undefined = catalogues.data?.catalogues[0];
  // El gratuito lee el resumen de 7 días; el de pago, el informe de 30.
  const isSummary = analyticsScope !== 'full';
  const visitsScope = isSummary ? 'summary' : 'full';
  const analytics = useQuery({ queryKey: ['analytics', visitsScope, selectedBusiness?.id, selectedCatalogue?.id, 30, timezone], queryFn: () => api.get<Analytics>(visitsPath(visitsScope, selectedBusiness!.id, selectedCatalogue!.id, 30, selectedBusiness!.timezone)), enabled: Boolean(selectedBusiness && selectedCatalogue) && analyticsScope !== 'none' });
  const products = useQuery({ queryKey: ['products', selectedBusiness?.id, selectedCatalogue?.id] as const, queryFn: () => api.get<{ products: Product[] }>(`businesses/${selectedBusiness?.id}/catalogues/${selectedCatalogue?.id}/products`), enabled: Boolean(selectedBusiness && selectedCatalogue) });
  const publication = useQuery({ queryKey: ['publication', selectedBusiness?.id, selectedCatalogue?.id] as const, queryFn: () => api.get<{ publication: { is_published: boolean; public_url?: string | null } }>(`businesses/${selectedBusiness?.id}/catalogues/${selectedCatalogue?.id}/publication`), enabled: Boolean(selectedBusiness && selectedCatalogue) });

  const locale = currentLocale();
  const series = (analytics.data?.visits_over_time ?? []).map((point) => Number(point.views || 0));
  const viewsToday = series.length ? series[series.length - 1] : 0;
  const viewsYesterday = series.length > 1 ? series[series.length - 2] : 0;
  const weekViews = series.slice(-7).reduce((total, value) => total + value, 0);
  const periodViews = series.reduce((total, value) => total + value, 0);
  const qrViews = analytics.data?.sources?.find((source) => source.key === 'qr')?.views ?? 0;
  const productList = products.data?.products ?? [];
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: selectedBusiness?.currency || 'MXN' });
  const wholeCurrency = new Intl.NumberFormat(locale, { style: 'currency', currency: selectedBusiness?.currency || 'MXN', maximumFractionDigits: 0 });
  const publicUrl = publication.data?.publication.is_published ? publication.data.publication.public_url : null;
  const number = (value: number) => value.toLocaleString(locale);

  const today = dayOf(weekStats.data?.by_day, businessDate(timezone));
  const lastWeekDate = businessDate(timezone, 7);
  const lastWeek = dayOf(weekStats.data?.by_day, lastWeekDate);
  // El día de la semana sale de la fecha del negocio (mediodía UTC: sin saltos de zona).
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${lastWeekDate}T12:00:00Z`));
  const ordersDelta = today && lastWeek ? today.orders - lastWeek.orders : null;
  const ordersNote = ordersDelta === null ? null
    : ordersDelta === 0 ? t("Igual que el {{day}} pasado", { day: weekday })
      : t("{{delta}} vs. el {{day}} pasado", { delta: `${ordersDelta > 0 ? '+' : '−'}${Math.abs(ordersDelta)}`, day: weekday });
  const average = today && today.orders ? today.revenue / today.orders : null;
  const viewsDelta = viewsYesterday > 0 ? Math.round(((viewsToday - viewsYesterday) / viewsYesterday) * 100) : null;

  // "Siguiente paso": cuatro hitos que se calculan con lo que la app ya sabe.
  const steps = [
    { done: Boolean(publicUrl), label: t("Publica tu menú"), action: t("Publicar"), icon: <QrIcon color={theme.text} size={20} />, go: goToPublication },
    { done: productList.length >= ENOUGH_PRODUCTS, label: t("Agrega al menos {{count}} productos", { count: ENOUGH_PRODUCTS }), action: t("Agregar"), icon: <ImageIcon color={theme.text} size={20} />, go: goToProducts },
    { done: productList.some((product) => Boolean(defaultPictureUrl(product))), label: t("Ponle foto a un producto"), action: t("Agregar"), icon: <ImageIcon color={theme.text} size={20} />, go: goToProducts },
    { done: periodViews > 0, label: t("Recibe tus primeras visitas"), action: t("Compartir"), icon: <QrIcon color={theme.text} size={20} />, go: share },
  ];
  const doneSteps = steps.filter((step) => step.done).length;
  const nextStep = steps.find((step) => !step.done);

  const [milestone, setMilestone] = useState<number | null>(null);
  useEffect(() => {
    if (!selectedCatalogue || analytics.isLoading) return;
    let active = true;
    (async () => {
      const enabled = await getMilestoneNotificationsEnabled();
      if (!enabled) return;
      const last = await getLastCelebratedMilestone(selectedCatalogue.id);
      const reached = nextUncelebratedMilestone(periodViews, last);
      if (reached && active) setMilestone(reached);
    })();
    return () => { active = false; };
  }, [selectedCatalogue, periodViews, analytics.isLoading]);

  async function dismissMilestone() {
    if (selectedCatalogue && milestone) await setLastCelebratedMilestone(selectedCatalogue.id, milestone);
    setMilestone(null);
  }

  function goToPublication() {
    if (selectedCatalogue) router.push({ pathname: '/(tabs)/(menus)/[catalogueId]/publication', params: { catalogueId: selectedCatalogue.id } });
    else router.push('/(tabs)/(menus)');
  }
  function goToProducts() {
    if (selectedCatalogue) router.push({ pathname: '/(tabs)/(menus)/[catalogueId]/products', params: { catalogueId: selectedCatalogue.id } });
  }
  function share() {
    if (publicUrl && selectedCatalogue) Share.share({ title: selectedCatalogue.name, message: `${publicUrl}?src=share`, url: `${publicUrl}?src=share` });
    else goToPublication();
  }

  const firstName = (user?.name || user?.username || '').trim().split(/\s+/)[0];

  if (loadingBusinesses || !selectedBusiness || catalogues.isLoading || catalogues.isError) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, paddingHorizontal: 20, paddingTop: topPadding + 8, gap: 16 }}>
        {loadingBusinesses ? <LoadingState label={t("Cargando tus negocios…")} />
          : !selectedBusiness ? (
            <>
              <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.8 }}>{t("Hola,")} {firstName}</Text>
              <View style={{ alignItems: 'center', gap: 16, paddingVertical: 24 }}>
                <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>{t("Crea tu primer negocio")}</Text>
                <Text style={{ color: theme.muted, textAlign: 'center', lineHeight: 21 }}>{t("Necesitas un negocio para comenzar a crear menús.")}</Text>
                <CreateBusinessCard />
              </View>
            </>
          ) : catalogues.isLoading ? <LoadingState label={t("Preparando resumen…")} />
          : <ErrorState message={t("No pudimos cargar el resumen de tu negocio.")} error={catalogues.error} onRetry={() => catalogues.refetch()} />}
      </View>
    );
  }

  return (
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1, backgroundColor: theme.background }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding + 8, paddingBottom: 24, gap: 18 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {firstName ? <Text style={{ color: theme.muted, fontSize: 14 }}>{t("Hola, {{name}}", { name: firstName })}</Text> : null}
            <BusinessSwitcher variant="title" />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Ver el QR y el enlace")}
            onPress={goToPublication}
            style={({ pressed }) => ({ ...cardStyle(theme, 22), width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
          >
            <QrIcon color={theme.text} size={20} />
          </Pressable>
        </View>

        {withOrders ? <PendingCard accounts={orders.accounts} currency={wholeCurrency} onAccept={(orderId) => orders.setStatus(orderId, 'received')} /> : null}

        {withOrders ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <StatCard
              label={t("Pedidos hoy")}
              value={today ? number(today.orders) : '—'}
              note={ordersNote}
              noteTone={ordersDelta && ordersDelta > 0 ? 'up' : 'muted'}
            />
            <StatCard
              label={t("Vendido hoy")}
              value={today ? wholeCurrency.format(today.revenue) : '—'}
              note={average !== null ? t("Ticket promedio {{amount}}", { amount: wholeCurrency.format(average) }) : null}
            />
          </View>
        ) : analyticsScope !== 'none' ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <StatCard
              label={t("Vistas hoy")}
              value={number(viewsToday)}
              note={viewsDelta !== null ? `${viewsDelta >= 0 ? '+' : '−'}${Math.abs(viewsDelta)}% ${t("vs. ayer")}` : periodViews === 0 && !analytics.isLoading ? t("Comparte tu QR") : null}
              noteTone={viewsDelta !== null && viewsDelta > 0 ? 'up' : 'muted'}
            />
            <StatCard label={t("Últimos 7 días")} value={number(weekViews)} note={t("vistas del menú")} />
          </View>
        ) : null}

        {withOrders && tablesQuery.data?.tables.some((table) => table.is_active) ? (
          <TablesNow tables={tablesQuery.data.tables} accounts={orders.accounts} />
        ) : null}

        {selectedCatalogue && nextStep && !products.isLoading ? (
          <NextStepCard
            label={nextStep.label}
            action={nextStep.action}
            icon={nextStep.icon}
            onPress={nextStep.go}
            progress={t("{{done}} de {{total}} pasos para dejar tu menú listo", { done: doneSteps, total: steps.length })}
          />
        ) : null}

        {!selectedCatalogue ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/(menus)')} style={({ pressed }) => ({ ...cardStyle(theme), padding: 20, alignItems: 'center', gap: 8, opacity: pressed ? 0.8 : 1 })}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>{t("Crea tu primer menú")}</Text>
            <Text style={{ color: theme.muted, fontSize: 14, textAlign: 'center' }}>{t("Necesitas un menú para empezar a compartirlo con tus clientes.")}</Text>
          </Pressable>
        ) : null}

        {/* Sin pedidos, lo que más se usa desde Inicio es marcar algo agotado. */}
        {!withOrders && selectedCatalogue && productList.length ? (
          <View style={{ gap: 10 }}>
            <SectionTitle title={t("Cambio rápido")} action={productList.length > 3 ? t("Ver los {{count}}", { count: productList.length }) : undefined} onAction={goToProducts} />
            <View style={{ ...cardStyle(theme, 20), overflow: 'hidden' }}>
              {productList.slice(0, 3).map((product, index) => (
                <QuickProductRow key={product.id} product={product} currency={currency} businessId={selectedBusiness.id} catalogueId={selectedCatalogue.id} divider={index > 0} />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
      {selectedCatalogue && milestone ? (
        <MilestoneSheet
          visible
          milestone={milestone}
          catalogueName={selectedCatalogue.name}
          isPublished={selectedCatalogue.is_published}
          // El resumen del gratuito no dice de dónde llegan las visitas.
          hasScans={isSummary ? null : qrViews > 0}
          onDismiss={dismissMilestone}
        />
      ) : null}
    </>
  );
}

