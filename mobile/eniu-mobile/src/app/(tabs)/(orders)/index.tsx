import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CheckoutSheet } from '@/components/cash/checkout-sheet';
import { PlaceBadge, type PlaceTone } from '@/components/orders/place-badge';
import { StatusChip } from '@/components/orders/status-chip';
import { Button } from '@/components/ui/button';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { Feedback } from '@/components/ui/feedback';
import { ReceiptIcon } from '@/components/ui/icons';
import { LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
import { useBusiness } from '@/features/business/business-context';
import { elapsed, itemsSummary, LANE_OF, type Lane } from '@/features/orders/order-display';
import { useOrders } from '@/features/orders/orders-context';
import { printerProblem } from '@/features/printing/messages';
import { printOrderTicket } from '@/features/printing/print-order';
import { usePushToggle } from '@/features/push/use-push';
import { currentLocale } from '@/i18n/formats';
import type { Order, OrderStatus, TableAccount, TableLabel } from '@/types/models';

type Segment = Lane | 'accounts';
type Channel = 'all' | 'table' | 'takeaway' | 'delivery';

/** El canal de una cuenta (las de backends viejos no lo traen: se deduce del lugar). */
function channelOf(account: TableAccount): Exclude<Channel, 'all'> {
  if (account.channel) return account.channel;
  if (account.table.delivery) return 'delivery';
  return account.table.takeaway ? 'takeaway' : 'table';
}

const TONE: Record<Lane, PlaceTone> = { pending: 'pending', kitchen: 'kitchen', ready: 'ready' };

/** Lo que se hace con un pedido desde su tarjeta, sin abrir la comanda. */
function quickAction(order: Order, table: TableLabel): { status: Exclude<OrderStatus, 'pending'>; label: string } | null {
  if (order.status === 'received') return { status: 'preparing', label: 'Empezar a preparar' };
  if (order.status === 'preparing') return { status: 'ready', label: 'Marcar listo' };
  if (order.status === 'ready' && table.delivery) return { status: 'on_the_way', label: 'Salió a entregar' };
  return null;
}

/** Tarjeta de un pedido: toda ella abre la comanda; el botón de abajo, el siguiente paso. */
function OrderCard({ order, account, currency, onAdvance }: { order: Order; account: TableAccount; currency: Intl.NumberFormat; onAdvance: (status: Exclude<OrderStatus, 'pending'>) => Promise<void> }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const [busy, setBusy] = useState(false);
  const lane = LANE_OF[order.status] ?? 'pending';
  const action = quickAction(order, account.table);
  const open = () => router.push({ pathname: '/(tabs)/(orders)/comanda/[orderId]', params: { orderId: order.id } });

  async function advance() {
    if (!action) return;
    setBusy(true);
    try { await onAdvance(action.status); } finally { setBusy(false); }
  }

  const dark = isDark ? { backgroundColor: theme.text, color: theme.background } : { backgroundColor: '#111111', color: '#FFFFFF' };
  return (
    <View style={{ ...cardStyle(theme, 20), padding: 14, gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("Ver la comanda de {{name}}", { name: order.diner_name })}
        onPress={open}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}
      >
        <PlaceBadge table={account.table} tone={TONE[lane]} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{order.diner_name}</Text>
          <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>{itemsSummary(order)}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>{elapsed(order.created_at, t)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{currency.format(Number(order.total))}</Text>
          <StatusChip status={order.status} />
        </View>
      </Pressable>
      {order.status === 'pending' ? (
        <Button onPress={open} style={{ minHeight: 44, borderRadius: 12 }}>{t("Revisar y aceptar")}</Button>
      ) : action ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={advance}
          style={({ pressed }) => ({ minHeight: 44, borderRadius: 12, borderCurve: 'continuous', backgroundColor: dark.backgroundColor, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}
        >
          {busy ? <ActivityIndicator color={dark.color} /> : <Text style={{ color: dark.color, fontSize: 15, fontWeight: '800' }}>{t(action.label)}</Text>}
        </Pressable>
      ) : null}
    </View>
  );
}

/** Tarjeta de una cuenta abierta: cuánto lleva y el botón de cobrar. */
function AccountCard({ account, currency, primary, onCharge }: { account: TableAccount; currency: Intl.NumberFormat; primary: boolean; onCharge: () => void }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const live = account.orders.filter((order) => order.status !== 'cancelled').length;
  const title = account.table.delivery ? t("A domicilio · {{name}}", { name: account.table.name ?? '' })
    : account.table.takeaway ? t("Para llevar · {{name}}", { name: account.table.name ?? '' })
      : t("Cuenta de la mesa");
  const blocked = account.pending_orders > 0;
  const dark = isDark ? { backgroundColor: theme.text, color: theme.background } : { backgroundColor: '#111111', color: '#FFFFFF' };
  return (
    <View style={{ ...cardStyle(theme, 20), padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <PlaceBadge table={account.table} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{title}</Text>
          <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>
            {live === 1 ? t("1 pedido") : t("{{count}} pedidos", { count: live })} · {t("abierta {{time}}", { time: elapsed(account.opened_at, t) })}
          </Text>
        </View>
        <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{currency.format(Number(account.total))}</Text>
      </View>
      {blocked ? (
        <Text style={{ color: theme.muted, fontSize: 13, textAlign: 'center' }}>{t("Acepta o rechaza los pedidos pendientes para cobrar la cuenta.")}</Text>
      ) : primary ? (
        <Button onPress={onCharge} style={{ minHeight: 44, borderRadius: 12 }}>{t("Cobrar")}</Button>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={onCharge}
          style={({ pressed }) => ({ minHeight: 44, borderRadius: 12, borderCurve: 'continuous', backgroundColor: dark.backgroundColor, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
        >
          <Text style={{ color: dark.color, fontSize: 15, fontWeight: '800' }}>{t("Cobrar")}</Text>
        </Pressable>
      )}
    </View>
  );
}

export default function OrdersScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const topPadding = useScreenTopPadding();
  const { selectedBusiness } = useBusiness();
  const { available, loaded, offline, accounts, ordering, refresh, setOrdering, setStatus, closeAccount, printProblem, dismissPrintProblem } = useOrders();
  const push = usePushToggle();
  const [segment, setSegment] = useState<Segment>('pending');
  const [channel, setChannel] = useState<Channel>('all');
  const [error, setError] = useState('');
  // La cuenta que se cobra se busca en vivo (si llega otro pedido, el total
  // cambia); el id guardado mantiene la hoja abierta en la pantalla del cambio.
  const [charging, setCharging] = useState<string | null>(null);
  const chargingAccount = charging ? accounts.find((account) => account.id === charging) ?? null : null;
  const [chargingSnapshot, setChargingSnapshot] = useState<TableAccount | null>(null);
  const currency = new Intl.NumberFormat(currentLocale(), { style: 'currency', currency: selectedBusiness?.currency || 'MXN' });

  // Filtro por tipo de pedido, como en el panel: sólo aparece si hay algo más
  // que mesas. Cada opción dice cuántas cuentas tiene y si alguna espera.
  const channelOptions = (['all', 'table', 'takeaway', 'delivery'] as const).map((key) => {
    const list = key === 'all' ? accounts : accounts.filter((account) => channelOf(account) === key);
    return { key, count: list.length, pending: list.some((account) => account.pending_orders > 0) };
  }).filter((option) => option.key === 'all' || option.key === 'table'
    || (option.key === 'takeaway' && (ordering?.takeaway || option.count > 0))
    || (option.key === 'delivery' && (ordering?.delivery || option.count > 0)));
  const showChannels = channelOptions.length > 2;
  const activeChannel = showChannels && channelOptions.some((option) => option.key === channel) ? channel : 'all';
  const shown = activeChannel === 'all' ? accounts : accounts.filter((account) => channelOf(account) === activeChannel);
  const channelLabel: Record<Channel, string> = { all: t("Todos"), table: t("Mesas"), takeaway: t("Para llevar"), delivery: t("A domicilio") };

  const entries = shown.flatMap((account) => account.orders.map((order) => ({ order, account })));
  const byLane = (target: Lane) => entries.filter(({ order }) => LANE_OF[order.status] === target);
  const counts: Record<Segment, number> = { pending: byLane('pending').length, kitchen: byLane('kitchen').length, ready: byLane('ready').length, accounts: shown.length };
  // Por aceptar, lo más viejo primero; en las demás, lo más reciente arriba.
  const visible = segment === 'accounts' ? [] : byLane(segment).sort((a, b) => (segment === 'pending' ? 1 : -1) * a.order.created_at.localeCompare(b.order.created_at));
  // Cuentas: la que lleva más tiempo abierta, primero.
  const openAccounts = [...shown].sort((a, b) => a.opened_at.localeCompare(b.opened_at));

  const placeName = (table: TableLabel) => table.delivery ? t("A domicilio") : table.takeaway ? t("Para llevar") : t("Mesa {{number}}", { number: table.number });

  async function retryPrint() {
    if (!printProblem) return;
    const account = accounts.find((entry) => entry.orders.some((order) => order.id === printProblem.orderId));
    const order = account?.orders.find((entry) => entry.id === printProblem.orderId);
    dismissPrintProblem();
    if (!account || !order) return;
    setError('');
    try {
      await printOrderTicket({ order, table: account.table, businessName: selectedBusiness?.name ?? '', currency: selectedBusiness?.currency || 'MXN', reprint: false, manual: true });
    } catch (reason) {
      setError(printerProblem(t, reason));
    }
  }

  async function guarded(action: () => Promise<void>, fallback: string) {
    setError('');
    try { await action(); } catch (requestError) { setError(requestError instanceof Error ? requestError.message : fallback); }
  }

  const segments: { key: Segment; label: string }[] = [
    { key: 'pending', label: t("Por aceptar") },
    { key: 'kitchen', label: t("En cocina") },
    { key: 'ready', label: t("Listos") },
    { key: 'accounts', label: t("Cuentas") },
  ];
  const empty: Record<Segment, string> = {
    pending: t("Nada por aceptar. Te avisamos con un sonido cuando llegue un pedido."),
    kitchen: t("Nada en cocina ahora."),
    ready: t("Aún no hay pedidos listos."),
    accounts: t("No hay cuentas abiertas."),
  };

  const planOff = ordering?.reason === 'plan' || !available;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding + 8, paddingBottom: 24, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.8 }}>{t("Pedidos")}</Text>
        {available ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push('/(tabs)/(orders)/caja')}
            style={({ pressed }) => ({ ...cardStyle(theme, 20), minHeight: 40, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}
          >
            <ReceiptIcon color={theme.text} size={17} />
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>{t("Caja")}</Text>
          </Pressable>
        ) : null}
      </View>

      {ordering && !planOff ? (
        <View style={{ ...cardStyle(theme, 16), paddingVertical: 10, paddingLeft: 14, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ordering.enabled ? theme.success : theme.danger }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{ordering.enabled ? t("Recibiendo pedidos") : t("Pedidos en pausa")}</Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{ordering.enabled ? t("Tus clientes pueden pedir desde la mesa") : t("Tus clientes ven el menú, pero no pueden pedir")}</Text>
          </View>
          <EniuSwitch value={ordering.enabled} onValueChange={(value) => guarded(() => setOrdering(value), t("No fue posible actualizar los pedidos."))} accessibilityLabel={t("Recibir pedidos")} />
        </View>
      ) : null}

      {printProblem ? (
        <View accessibilityRole="alert" style={{ ...cardStyle(theme, 20), padding: 16, gap: 10, borderWidth: 1.5, borderColor: theme.danger }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("La comanda de {{place}} no se imprimió", { place: placeName(printProblem.place) })}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Revisa que la impresora esté prendida, con papel y cerca del teléfono.")}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button onPress={retryPrint}>{t("Reintentar")}</Button></View>
            <View style={{ flex: 1 }}><Button variant="secondary" onPress={dismissPrintProblem}>{t("Cerrar")}</Button></View>
          </View>
        </View>
      ) : null}

      {planOff ? (
        <View style={{ ...cardStyle(theme, 20), padding: 18, gap: 12 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Pedidos, mesas y caja vienen con Pro")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Tus clientes siguen viendo el menú, pero no pueden pedir desde la mesa.")}</Text>
          <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/paywall', params: { plan: 'pro' } })} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
        </View>
      ) : null}
      {/* Se ofrece una vez; después queda en Ajustes › Avisos. */}
      {!planOff && push.supported && push.preference === null ? (
        <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 12 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Recibe un aviso con cada pedido")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Te avisamos en el teléfono aunque la app esté cerrada o la pantalla bloqueada.")}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button variant="secondary" onPress={push.dismiss} disabled={push.busy} style={{ flex: 1 }}>{t("Ahora no")}</Button>
            <Button onPress={push.enable} loading={push.busy} style={{ flex: 1 }}>{t("Activar avisos")}</Button>
          </View>
        </View>
      ) : null}
      {offline ? <Feedback message={t("Sin conexión con el servidor. Reintentando…")} /> : null}
      <Feedback message={error} />

      {!planOff && showChannels ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("Filtrar por tipo de pedido")} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -20 }}>
          <View style={{ width: 12 }} />
          {channelOptions.map((option) => {
            const on = option.key === activeChannel;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${channelLabel[option.key]}, ${option.count}${option.pending && option.key !== 'all' ? `, ${t("con pedidos por aceptar")}` : ''}`}
                onPress={() => setChannel(option.key)}
                style={({ pressed }) => ({ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 99, backgroundColor: on ? theme.text : theme.surface, borderWidth: on ? 0 : 1, borderColor: theme.border, opacity: pressed ? 0.75 : 1 })}
              >
                <Text style={{ color: on ? theme.background : theme.text, fontSize: 14, fontWeight: on ? '800' : '600' }}>{channelLabel[option.key]}</Text>
                <Text style={{ color: on ? theme.background : theme.muted, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{option.count}</Text>
                {option.pending && option.key !== 'all' ? <View style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: theme.yellow }} /> : null}
              </Pressable>
            );
          })}
          <View style={{ width: 12 }} />
        </ScrollView>
      ) : null}

      {/* Cada segmento mide lo que su texto; el sobrante se reparte, así "Por aceptar" no se corta. */}
      {!planOff ? (
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 2, padding: 4, borderRadius: 14, borderCurve: 'continuous', backgroundColor: theme.surfaceAlt }}>
          {segments.map((item) => {
            const selected = item.key === segment;
            const urgent = item.key === 'pending' && counts.pending > 0;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={`${item.label}, ${counts[item.key]}`}
                onPress={() => setSegment(item.key)}
                style={({ pressed }) => ({
                  flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minHeight: 40, borderRadius: 11, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4,
                  backgroundColor: selected ? theme.surface : 'transparent',
                  ...(selected ? { shadowColor: '#54460F', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 } : null),
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Text numberOfLines={1} style={{ flexShrink: 1, color: selected ? theme.text : theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: -0.2 }}>{item.label}</Text>
                <View style={{ minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: urgent ? theme.yellow : theme.border }}>
                  <Text style={{ color: urgent ? theme.onYellow : theme.text, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{counts[item.key]}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {planOff ? null : !loaded ? <LoadingState label={t("Cargando pedidos")} /> : segment === 'accounts' ? (
        openAccounts.length ? (
          <View style={{ gap: 12 }}>
            {openAccounts.map((account, index) => (
              <AccountCard
                key={account.id}
                account={account}
                currency={currency}
                // Amarillo sólo en la primera: un amarillo por pantalla.
                primary={index === 0}
                onCharge={() => { setChargingSnapshot(account); setCharging(account.id); }}
              />
            ))}
          </View>
        ) : <EmptyLane text={empty.accounts} />
      ) : visible.length ? (
        <View style={{ gap: 12 }}>
          {visible.map(({ order, account }) => (
            <OrderCard
              key={order.id}
              order={order}
              account={account}
              currency={currency}
              onAdvance={(status) => guarded(() => setStatus(order.id, status), t("No fue posible actualizar el pedido."))}
            />
          ))}
        </View>
      ) : <EmptyLane text={empty[segment]} />}

      {charging && selectedBusiness && (chargingAccount ?? chargingSnapshot) ? (
        <CheckoutSheet
          key={charging}
          businessId={selectedBusiness.id}
          account={(chargingAccount ?? chargingSnapshot)!}
          currency={selectedBusiness.currency || 'MXN'}
          onCloseWithoutPayment={() => closeAccount(charging)}
          onDone={() => { setCharging(null); setChargingSnapshot(null); refresh(); }}
          onClose={() => { setCharging(null); setChargingSnapshot(null); }}
        />
      ) : null}
    </ScrollView>
  );
}

function EmptyLane({ text }: { text: string }) {
  const theme = useEniuTheme();
  return (
    <View style={{ borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.fieldBorder, padding: 24, alignItems: 'center' }}>
      <Text style={{ color: theme.muted, fontSize: 15, textAlign: 'center', lineHeight: 21 }}>{text}</Text>
    </View>
  );
}
