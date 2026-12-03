import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CheckoutSheet } from '@/components/cash/checkout-sheet';
import { MesaBadge } from '@/components/orders/mesa-badge';
import { OrderTicket } from '@/components/orders/order-ticket';
import { Button } from '@/components/ui/button';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { ChevronRightIcon } from '@/components/ui/icons';
import { Feedback } from '@/components/ui/feedback';
import { LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
import { useBusiness } from '@/features/business/business-context';
import { useOrders } from '@/features/orders/orders-context';
import { printerProblem } from '@/features/printing/messages';
import { printOrderTicket } from '@/features/printing/print-order';
import { usePrintSettings } from '@/features/printing/print-settings';
import { usePushToggle } from '@/features/push/use-push';
import { currentLocale } from '@/i18n/formats';
import { confirmAction } from '@/lib/confirm';
import type { Order, TableAccount, TableLabel } from '@/types/models';

type Lane = 'pending' | 'kitchen' | 'ready';
type Channel = 'all' | 'table' | 'takeaway' | 'delivery';

/** El canal de una cuenta (las de backends viejos no lo traen: se deduce del lugar). */
function channelOf(account: TableAccount): Exclude<Channel, 'all'> {
  if (account.channel) return account.channel;
  if (account.table.delivery) return 'delivery';
  return account.table.takeaway ? 'takeaway' : 'table';
}

const LANE_OF: Record<Order['status'], Lane | null> = { pending: 'pending', received: 'kitchen', preparing: 'kitchen', ready: 'ready', on_the_way: 'ready', cancelled: null };

export default function OrdersScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const topPadding = useScreenTopPadding();
  const { selectedBusiness } = useBusiness();
  const { available, loaded, offline, accounts, ordering, refresh, setOrdering, setStatus, cancelItem, closeAccount, printProblem, dismissPrintProblem } = useOrders();
  const printSettings = usePrintSettings();
  const push = usePushToggle();
  const [lane, setLane] = useState<Lane>('pending');
  const [channel, setChannel] = useState<Channel>('all');
  const [error, setError] = useState('');
  // La cuenta que se cobra se busca en vivo (si llega otro pedido, el total
  // cambia); el id guardado mantiene la hoja abierta en la pantalla del cambio.
  const [charging, setCharging] = useState<string | null>(null);
  const chargingAccount = charging ? accounts.find((account) => account.id === charging) ?? null : null;
  const [chargingSnapshot, setChargingSnapshot] = useState<typeof accounts[number] | null>(null);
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
  const counts = { pending: byLane('pending').length, kitchen: byLane('kitchen').length, ready: byLane('ready').length };
  // Por aceptar, lo más viejo primero; en las demás, lo más reciente arriba.
  const visible = byLane(lane).sort((a, b) => (lane === 'pending' ? 1 : -1) * a.order.created_at.localeCompare(b.order.created_at));

  const placeName = (table: TableLabel) => table.delivery ? t("A domicilio") : table.takeaway ? t("Para llevar") : t("Mesa {{number}}", { number: table.number });

  // Imprimir a mano: con el filtro de estaciones vacío, sale el pedido completo.
  async function printTicket(order: Order, table: TableLabel, reprint: boolean) {
    setError('');
    try {
      await printOrderTicket({ order, table, businessName: selectedBusiness?.name ?? '', currency: selectedBusiness?.currency || 'MXN', reprint, manual: true });
    } catch (reason) {
      setError(printerProblem(t, reason));
    }
  }

  async function retryPrint() {
    if (!printProblem) return;
    const account = accounts.find((entry) => entry.orders.some((order) => order.id === printProblem.orderId));
    const order = account?.orders.find((entry) => entry.id === printProblem.orderId);
    dismissPrintProblem();
    if (account && order) await printTicket(order, account.table, false);
  }

  async function guarded(action: () => Promise<void>, fallback: string) {
    setError('');
    try { await action(); } catch (requestError) { setError(requestError instanceof Error ? requestError.message : fallback); }
  }

  function reject(order: Order) {
    confirmAction({
      title: t("¿Rechazar el pedido de {{name}}?", { name: order.diner_name }),
      message: t("Se cancelan todos sus productos y no entra en la cuenta."),
      confirmLabel: t("Rechazar"),
      onConfirm: () => guarded(() => setStatus(order.id, 'cancelled'), t("No fue posible actualizar el pedido.")),
    });
  }


  const lanes: { key: Lane; label: string }[] = [
    { key: 'pending', label: t("Por aceptar") },
    { key: 'kitchen', label: t("En cocina") },
    { key: 'ready', label: t("Listos") },
  ];
  const empty: Record<Lane, string> = {
    pending: t("Nada por aceptar. Te avisamos con un sonido cuando llegue un pedido."),
    kitchen: t("Nada en cocina ahora."),
    ready: t("Aún no hay pedidos listos."),
  };

  const planOff = ordering?.reason === 'plan' || !available;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding, paddingBottom: 24, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 34, fontWeight: '900', letterSpacing: -1.2 }}>{t("Pedidos")}</Text>
        {ordering && !planOff ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ color: ordering.enabled ? theme.success : theme.muted, fontSize: 14, fontWeight: '800' }}>{ordering.enabled ? t("Recibiendo") : t("En pausa")}</Text>
            <EniuSwitch value={ordering.enabled} onValueChange={(value) => guarded(() => setOrdering(value), t("No fue posible actualizar los pedidos."))} accessibilityLabel={t("Recibir pedidos")} />
          </View>
        ) : null}
      </View>

      {available ? (
        <View style={{ ...cardStyle(theme, 16), overflow: 'hidden' }}>
          {([
            { href: '/(tabs)/(orders)/caja', title: t("Caja"), detail: t("Abrir, entradas y retiros, corte") },
            { href: '/(tabs)/(orders)/mesas', title: t("Mesas y QR"), detail: t("Crear mesas y compartir su QR") },
            { href: '/(tabs)/(orders)/para-llevar', title: t("Para llevar y a domicilio"), detail: ordering?.takeaway || ordering?.delivery ? t("Activados") : t("Desactivados") },
            { href: '/(tabs)/(orders)/impresora', title: t("Impresora"), detail: printSettings.printer ? (printSettings.autoPrint ? t("Imprime al aceptar") : printSettings.printer.name) : t("Sin conectar") },
          ] as const).map((entry, index) => (
            <Pressable
              key={entry.href}
              accessibilityRole="link"
              onPress={() => router.push(entry.href)}
              style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: index ? 1 : 0, borderTopColor: theme.border, opacity: pressed ? 0.75 : 1 })}
            >
              <Text style={{ flexShrink: 0, maxWidth: '62%', color: theme.text, fontSize: 16, fontWeight: '800' }}>{entry.title}</Text>
              <Text numberOfLines={1} style={{ flex: 1, textAlign: 'right', color: theme.muted, fontSize: 14 }}>{entry.detail}</Text>
              <ChevronRightIcon color={theme.muted} size={12} />
            </Pressable>
          ))}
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
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Pedidos, mesas y caja vienen con Esencial")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Tus clientes siguen viendo el menú, pero no pueden pedir desde la mesa.")}</Text>
          <Pressable accessibilityRole="link" onPress={() => router.push('/paywall')} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
        </View>
      ) : null}
      {/* Se ofrece una vez; después queda el interruptor en Ajustes. */}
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
      {ordering && !ordering.enabled && ordering.reason === 'paused' ? (
        <View style={{ borderRadius: 16, padding: 14, backgroundColor: 'rgba(198,40,40,0.1)' }}>
          <Text style={{ color: theme.danger, fontSize: 14, fontWeight: '700', lineHeight: 20 }}>{t("En pausa: tus clientes ven el menú, pero no pueden pedir.")}</Text>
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

      {!planOff ? (
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
          {lanes.map((item) => {
            const selected = item.key === lane;
            const attention = item.key === 'pending' && counts.pending > 0;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={`${item.label}, ${counts[item.key]}`}
                onPress={() => setLane(item.key)}
                style={({ pressed }) => ({
                  flex: 1, height: 62, borderRadius: 16, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
                  backgroundColor: selected ? theme.text : theme.surface,
                  borderWidth: attention ? 2 : 1, borderColor: attention ? theme.yellow : theme.border,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Text style={{ color: selected ? theme.background : theme.text, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{counts[item.key]}</Text>
                <Text style={{ color: selected ? theme.background : theme.muted, fontSize: 12, fontWeight: '700' }}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {planOff ? null : !loaded ? <LoadingState label={t("Cargando pedidos")} /> : visible.length ? (
        <View style={{ gap: 14 }}>
          {visible.map(({ order, account }) => (
            <OrderTicket
              key={order.id}
              order={order}
              table={account.table}
              currency={currency}
              onAdvance={(status) => guarded(() => setStatus(order.id, status), t("No fue posible actualizar el pedido."))}
              onReject={() => reject(order)}
              onRemoveItem={(item) => guarded(() => cancelItem(order.id, item.id), t("No fue posible cancelar el producto."))}
              // Si se imprime al aceptar, lo que se pide a mano es una reimpresión.
              onPrint={printSettings.printer ? () => printTicket(order, account.table, printSettings.autoPrint) : undefined}
            />
          ))}
        </View>
      ) : (
        <View style={{ borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.border, padding: 24, alignItems: 'center' }}>
          <Text style={{ color: theme.muted, fontSize: 15, textAlign: 'center', lineHeight: 21 }}>{empty[lane]}</Text>
        </View>
      )}

      {/* Fuera del diseño: sin esto, desde el teléfono no había forma de cerrar
          una cuenta y la siguiente mesa se sumaría a la anterior. */}
      {!planOff && lane === 'ready' && shown.length ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Text accessibilityRole="header" style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', paddingHorizontal: 4 }}>{t("Cuentas abiertas")}</Text>
          <View style={{ ...cardStyle(theme, 20), overflow: 'hidden' }}>
            {shown.map((account, index) => (
              <View key={account.id} style={{ minHeight: 68, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: index ? 1 : 0, borderTopColor: theme.border }}>
                <MesaBadge number={account.table.number} takeaway={account.table.takeaway} delivery={Boolean(account.table.delivery)} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{currency.format(Number(account.total))}</Text>
                  <Text style={{ color: theme.muted, fontSize: 13 }}>{account.pending_orders ? t("Tiene pedidos por aceptar") : account.table.delivery ? t("A domicilio · {{name}}", { name: account.table.name ?? '' }) : account.table.takeaway ? t("Para llevar · {{name}}", { name: account.table.name ?? '' }) : t("Cuenta de la mesa")}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint={account.pending_orders ? t("Acepta o rechaza los pedidos pendientes para cobrar la cuenta.") : undefined}
                  disabled={account.pending_orders > 0}
                  onPress={() => { setChargingSnapshot(account); setCharging(account.id); }}
                  style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: theme.text, justifyContent: 'center', opacity: account.pending_orders ? 0.35 : pressed ? 0.75 : 1 })}
                >
                  <Text style={{ color: theme.background, fontSize: 15, fontWeight: '800' }}>{t("Cobrar")}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      ) : null}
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
