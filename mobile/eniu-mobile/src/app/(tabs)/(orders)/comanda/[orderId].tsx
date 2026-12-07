import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { BackButton } from '@/components/auth-shell';
import { CheckoutSheet } from '@/components/cash/checkout-sheet';
import { OrderTicket } from '@/components/orders/order-ticket';
import { StatusChip } from '@/components/orders/status-chip';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { PrinterIcon } from '@/components/ui/icons';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useBusiness } from '@/features/business/business-context';
import { useOrders } from '@/features/orders/orders-context';
import { printerProblem } from '@/features/printing/messages';
import { printOrderTicket } from '@/features/printing/print-order';
import { usePrintSettings } from '@/features/printing/print-settings';
import { currentLocale } from '@/i18n/formats';
import { confirmAction } from '@/lib/confirm';
import type { OrderStatus, TableAccount } from '@/types/models';

/** El siguiente paso de un pedido ya aceptado. A domicilio, lo listo sale con el repartidor. */
function nextStep(status: OrderStatus, delivery: boolean): { status: Exclude<OrderStatus, 'pending'>; label: string } | null {
  if (status === 'received') return { status: 'preparing', label: 'Empezar a preparar' };
  if (status === 'preparing') return { status: 'ready', label: 'Marcar listo' };
  if (status === 'ready' && delivery) return { status: 'on_the_way', label: 'Salió a entregar' };
  return null;
}

/**
 * La comanda a pantalla completa: el ticket como se imprime y, abajo, lo que
 * toca hacer con el pedido. Se abre desde Pedidos y desde Inicio.
 */
export default function ComandaScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { selectedBusiness } = useBusiness();
  const { accounts, loaded, setStatus, cancelItem, closeAccount, refresh } = useOrders();
  const printSettings = usePrintSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [charging, setCharging] = useState<TableAccount | null>(null);

  const account = accounts.find((entry) => entry.orders.some((order) => order.id === orderId));
  const order = account?.orders.find((entry) => entry.id === orderId);
  // El fondo es la mesa de trabajo: arena en claro; en oscuro, el fondo de siempre.
  const backdrop = isDark ? theme.background : theme.surfaceAlt;
  const currency = new Intl.NumberFormat(currentLocale(), { style: 'currency', currency: selectedBusiness?.currency || 'MXN' });

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(orders)');
  }

  async function guarded(action: () => Promise<void>, fallback: string) {
    setError(''); setBusy(true);
    try { await action(); } catch (reason) { setError(reason instanceof Error ? reason.message : fallback); } finally { setBusy(false); }
  }

  async function print() {
    if (!order || !account) return;
    setError('');
    try {
      // Si se imprime al aceptar, lo que se pide a mano es una reimpresión.
      await printOrderTicket({ order, table: account.table, businessName: selectedBusiness?.name ?? '', currency: selectedBusiness?.currency || 'MXN', reprint: printSettings.autoPrint, manual: true });
    } catch (reason) {
      setError(printerProblem(t, reason));
    }
  }

  function reject() {
    if (!order) return;
    confirmAction({
      title: t("¿Rechazar el pedido de {{name}}?", { name: order.diner_name }),
      message: t("Se cancelan todos sus productos y no entra en la cuenta."),
      confirmLabel: t("Rechazar"),
      onConfirm: () => guarded(async () => { await setStatus(order.id, 'cancelled'); back(); }, t("No fue posible actualizar el pedido.")),
    });
  }

  const canPrint = Boolean(printSettings.printer) && order && order.status !== 'pending' && order.status !== 'cancelled';

  return (
    <View style={{ flex: 1, backgroundColor: backdrop }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <BackButton onPress={back} />
          {order ? <StatusChip status={order.status} /> : null}
          {canPrint ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Imprimir comanda")}
              onPress={print}
              style={({ pressed }) => ({ ...cardStyle(theme, 22), width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
            >
              <PrinterIcon color={theme.text} size={20} />
            </Pressable>
          ) : <View style={{ width: 44 }} />}
        </View>

        {!loaded ? (
          <ActivityIndicator style={{ marginTop: 48 }} color={theme.text} />
        ) : !order || !account ? (
          <View style={{ ...cardStyle(theme, 20), marginTop: 24, padding: 18, gap: 12 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>{t("Este pedido ya no está abierto")}</Text>
            <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Su cuenta se cobró o se cerró. Lo encuentras en el historial de la caja.")}</Text>
            <Button variant="secondary" onPress={back}>{t("Volver a Pedidos")}</Button>
          </View>
        ) : (
          <>
            <View style={{ marginTop: 22 }}>
              <OrderTicket
                variant="full"
                order={order}
                table={account.table}
                currency={currency}
                accountTotal={account.total}
                backdrop={backdrop}
                onAdvance={(status) => setStatus(order.id, status)}
                onReject={reject}
                onRemoveItem={(item) => guarded(() => cancelItem(order.id, item.id), t("No fue posible cancelar el producto."))}
              />
            </View>
            <View style={{ marginTop: 12 }}><Feedback message={error} /></View>

            <View style={{ flex: 1, minHeight: 24 }} />

            {order.status === 'pending' ? (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={reject}
                    style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: 16, borderCurve: 'continuous', borderWidth: 2, borderColor: theme.danger, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
                  >
                    <Text style={{ color: theme.danger, fontSize: 16, fontWeight: '800' }}>{t("Rechazar")}</Text>
                  </Pressable>
                  <View style={{ flex: 1.7 }}>
                    <Button size="lg" loading={busy} onPress={() => guarded(() => setStatus(order.id, 'received'), t("No fue posible actualizar el pedido."))} style={{ minHeight: 56 }}>{t("Aceptar")}</Button>
                  </View>
                </View>
                {printSettings.printer && printSettings.autoPrint ? (
                  <Text style={{ color: theme.muted, fontSize: 13, textAlign: 'center' }}>{t("Al aceptar se imprime la comanda.")}</Text>
                ) : null}
              </View>
            ) : (() => {
              const next = nextStep(order.status, Boolean(account.table.delivery));
              if (next) {
                return (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => guarded(() => setStatus(order.id, next.status), t("No fue posible actualizar el pedido."))}
                    style={({ pressed }) => ({ minHeight: 56, borderRadius: 16, borderCurve: 'continuous', backgroundColor: isDark ? theme.text : '#111111', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}
                  >
                    {busy ? <ActivityIndicator color={isDark ? theme.background : '#FFFFFF'} /> : <Text style={{ color: isDark ? theme.background : '#FFFFFF', fontSize: 17, fontWeight: '800' }}>{t(next.label)}</Text>}
                  </Pressable>
                );
              }
              // Listo en mesa o para llevar: lo que sigue es cobrar la cuenta.
              if (order.status !== 'cancelled' && !account.pending_orders) {
                return <Button size="lg" onPress={() => setCharging(account)}>{t("Cobrar la cuenta · {{amount}}", { amount: currency.format(Number(account.total)) })}</Button>;
              }
              return null;
            })()}
          </>
        )}
      </ScrollView>
      {charging && selectedBusiness ? (
        <CheckoutSheet
          businessId={selectedBusiness.id}
          account={accounts.find((entry) => entry.id === charging.id) ?? charging}
          currency={selectedBusiness.currency || 'MXN'}
          onCloseWithoutPayment={() => closeAccount(charging.id)}
          onDone={() => { setCharging(null); refresh(); back(); }}
          onClose={() => setCharging(null)}
        />
      ) : null}
    </View>
  );
}
