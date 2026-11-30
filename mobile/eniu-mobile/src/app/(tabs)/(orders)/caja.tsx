import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AmountInput } from '@/components/cash/checkout-sheet';
import { CloseCashSheet, DifferenceText, methodLabel, MethodsList, ReportSheet, SectionTitle } from '@/components/cash/cash-report';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { ChevronRightIcon } from '@/components/ui/icons';
import { LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { cashApi, errorCode, errorMessage, type CashBrief, type CashReport } from '@/features/cash/cash-api';
import { orderTime, useOrders } from '@/features/orders/orders-context';
import { currentLocale, formatCurrency } from '@/i18n/formats';
import { centsToAmount, parseCents } from '@/lib/money';

type State = { loaded: boolean; error: string; open: CashReport | null; lastClosed: CashBrief | null; history: CashBrief[] };

/**
 * La caja del turno desde el teléfono: abrirla con fondo, ver lo cobrado por
 * método y las propinas, registrar entradas y retiros de efectivo y hacer el
 * corte. Los cobros se hacen en Pedidos ("Cobrar").
 */
export default function CashScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { limits } = usePlan();
  const { selectedBusiness } = useBusiness();
  const { accounts } = useOrders();
  const businessId = selectedBusiness?.id ?? '';
  const currency = selectedBusiness?.currency || 'MXN';
  const cash = useMemo(() => cashApi(businessId), [businessId]);
  const money = (amount: string | number | null | undefined) => formatCurrency(Number(amount || 0), currency);
  const locale = currentLocale();
  // Sin plan de pago no se abre la caja. Si la suscripción venció con la caja
  // abierta, se cobra lo pendiente y se hace el corte.
  const locked = !limits.allow_orders;

  const [state, setState] = useState<State>({ loaded: false, error: '', open: null, lastClosed: null, history: [] });
  const [refreshing, setRefreshing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [report, setReport] = useState<CashReport | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    try {
      const [now, past] = await Promise.all([cash.current(), cash.sessions()]);
      setState({
        loaded: true, error: '', open: now.session, lastClosed: now.last_closed,
        history: past.sessions.filter((entry) => entry.status === 'closed'),
      });
    } catch (requestError) {
      setState((previous) => ({ ...previous, loaded: true, error: errorMessage(requestError, t("No pudimos cargar la caja.")) }));
    }
  }, [businessId, cash, t]);

  // Al volver a la pantalla y con cada cambio de las cuentas (un cobro cierra
  // una), el resumen se vuelve a pedir.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return undefined;
    const task = setTimeout(load, 0);
    return () => clearTimeout(task);
  }, [focused, load, accounts]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function showReport(sessionId: string) {
    try {
      setReport((await cash.session(sessionId)).session);
    } catch (requestError) {
      setState((previous) => ({ ...previous, error: errorMessage(requestError, t("No pudimos cargar el corte.")) }));
    }
  }

  const open = state.open;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      <ScreenHeader
        title={t("Caja")}
        overline={open ? t("Abierta desde las {{time}}", { time: orderTime(open.opened_at, locale) }) : state.loaded ? t("Cerrada") : undefined}
      />
      <Feedback message={state.error} />

      {!state.loaded ? <LoadingState label={t("Cargando caja")} /> : open ? (
        <>
          {locked ? (
            <View style={{ borderRadius: 16, padding: 14, backgroundColor: theme.sand }}>
              <Text style={{ color: theme.onYellow, fontSize: 14, fontWeight: '700', lineHeight: 20 }}>{t("Tu plan ya no incluye la caja. Cobra lo pendiente y haz el corte; después no podrás abrirla de nuevo.")}</Text>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Kpi label={t("Vendido en el turno")} value={money(open.sales_total)} detail={open.accounts_paid === 1 ? t("1 cuenta cobrada") : t("{{count}} cuentas cobradas", { count: open.accounts_paid })} />
            <Kpi label={t("Propinas")} value={money(open.tips_total)} />
            <Kpi label={t("Efectivo en caja")} value={money(open.expected_cash)} detail={t("Fondo de {{amount}}", { amount: money(open.opening_float) })} dark />
            <Kpi label={t("Ticket promedio")} value={money(open.average_ticket)} />
          </View>

          {open.accounts_unpaid.length ? (
            <View style={{ borderRadius: 16, padding: 14, backgroundColor: theme.sand }}>
              <Text style={{ color: theme.onYellow, fontSize: 14, fontWeight: '700', lineHeight: 20 }}>
                {t("Se cerraron cuentas sin cobrar en este turno: {{tables}}.", {
                  tables: open.accounts_unpaid.map((entry) => `${entry.table
                    ? t("Mesa {{number}}", { number: entry.table.number })
                    : entry.channel === 'delivery' ? t("A domicilio · {{name}}", { name: entry.customer_name ?? '' }) : t("Para llevar · {{name}}", { name: entry.customer_name ?? '' })} (${money(entry.total)})`).join(', '),
                })}
              </Text>
            </View>
          ) : null}

          <Button onPress={() => setClosing(true)} size="lg">{t("Hacer corte")}</Button>

          <Card>
            <SectionTitle>{t("Por método de pago")}</SectionTitle>
            <MethodsList report={open} currency={currency} />
          </Card>

          <Movements report={open} money={money} locked={locked} onMovement={async (movement) => {
            const data = await cash.movement(movement);
            setState((previous) => ({ ...previous, open: data.session }));
          }} />

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <SectionTitle>{t("Cobros del turno")}</SectionTitle>
              <Pressable accessibilityRole="link" onPress={() => router.back()} hitSlop={10}>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Cobrar en Pedidos")}</Text>
              </Pressable>
            </View>
            {open.checkouts.length ? open.checkouts.map((checkout, index) => (
              <View key={checkout.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: theme.border }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>
                    {checkout.channel === 'delivery'
                      ? t("A domicilio · {{name}}", { name: checkout.customer_name ?? '' })
                      : checkout.channel === 'takeaway'
                        ? t("Para llevar · {{name}}", { name: checkout.customer_name ?? '' })
                        : checkout.table_number ? t("Mesa {{number}}", { number: checkout.table_number }) : t("Mesa borrada")}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 13 }}>{orderTime(checkout.paid_at, locale)} · {checkout.methods.map((method) => t(methodLabel(method))).join(' + ')}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{money(checkout.amount)}</Text>
                  {Number(checkout.tip) > 0 ? <Text style={{ color: theme.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>{t("+ {{amount}} de propina", { amount: money(checkout.tip) })}</Text> : null}
                </View>
              </View>
            )) : <Text style={{ color: theme.muted, fontSize: 14 }}>{t("Los cobros que hagas desde Pedidos aparecerán aquí.")}</Text>}
          </Card>
        </>
      ) : locked ? (
        <View style={{ ...cardStyle(theme, 20), padding: 18, gap: 10 }}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '900' }}>{t("La caja viene con Esencial")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Abre la caja con fondo, cobra con varios métodos y propina, registra entradas y retiros y haz el corte del turno.")}</Text>
          <Pressable accessibilityRole="link" onPress={() => router.push('/paywall')} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
        </View>
      ) : (
        <OpenCashCard onOpen={async (amount) => {
          try {
            await cash.open(amount);
          } catch (requestError) {
            if (errorCode(requestError) !== 'cash_already_open') throw requestError;
          }
          await load();
        }} />
      )}

      {state.loaded && state.history.length ? (
        <View style={{ gap: 8 }}>
          <SectionTitle>{t("Cortes anteriores")}</SectionTitle>
          <View style={{ ...cardStyle(theme, 20), overflow: 'hidden' }}>
            {state.history.map((entry, index) => (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                onPress={() => showReport(entry.id)}
                style={({ pressed }) => ({ minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: index ? 1 : 0, borderTopColor: theme.border, opacity: pressed ? 0.7 : 1 })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>
                    {entry.closed_at ? new Date(entry.closed_at).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                  </Text>
                  <DifferenceText difference={entry.difference} currency={currency} size={13} />
                </View>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(entry.sales_total)}</Text>
                <ChevronRightIcon color={theme.muted} size={12} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {closing && open ? (
        <CloseCashSheet
          report={open}
          currency={currency}
          onCloseCash={async (counted, notes) => (await cash.close(counted, notes)).session}
          onClose={() => setClosing(false)}
          onDone={(closed) => { setClosing(false); setReport(closed); load(); }}
        />
      ) : null}
      {report ? <ReportSheet report={report} currency={currency} onClose={() => setReport(null)} /> : null}
    </ScrollView>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const theme = useEniuTheme();
  return <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 8 }}>{children}</View>;
}

function Kpi({ label, value, detail, dark = false }: { label: string; value: string; detail?: string; dark?: boolean }) {
  const theme = useEniuTheme();
  return (
    <View style={{ ...(dark ? { backgroundColor: theme.hero, borderRadius: 18, borderCurve: 'continuous' as const } : cardStyle(theme, 18)), flexBasis: '47%', flexGrow: 1, padding: 14, gap: 2 }}>
      <Text style={{ color: dark ? theme.heroMuted : theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: dark ? theme.heroText : theme.text, fontSize: 24, fontWeight: '900', letterSpacing: -0.5, fontVariant: ['tabular-nums'] }}>{value}</Text>
      {detail ? <Text style={{ color: dark ? theme.heroMuted : theme.muted, fontSize: 12 }}>{detail}</Text> : null}
    </View>
  );
}

function OpenCashCard({ onOpen }: { onOpen: (amount: string) => Promise<void> }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    const cents = parseCents(value);
    if (cents === null) {
      setError(t("Escribe un fondo válido, por ejemplo 500 o 500.50."));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onOpen(centsToAmount(cents));
    } catch (requestError) {
      setError(errorMessage(requestError, t("No pudimos abrir la caja.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ ...cardStyle(theme, 22), padding: 18, gap: 12 }}>
      <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 20, fontWeight: '900' }}>{t("Abrir caja")}</Text>
      <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Cuenta el efectivo con el que empiezas el turno. Los cobros de Pedidos se suman a esta caja hasta el corte.")}</Text>
      <AmountInput label={t("Fondo inicial")} value={value} onChangeText={(text) => { setValue(text); setError(''); }} placeholder="0.00" invalid={Boolean(error)} />
      <Feedback message={error} />
      <Button onPress={submit} loading={busy} size="lg">{t("Abrir caja")}</Button>
    </View>
  );
}

function Movements({ report, money, locked, onMovement }: {
  report: CashReport;
  money: (amount: string | number) => string;
  locked: boolean;
  onMovement: (movement: { kind: 'in' | 'out'; amount: string; reason: string }) => Promise<void>;
}) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const [kind, setKind] = useState<'in' | 'out' | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function start(next: 'in' | 'out') {
    setKind(kind === next ? null : next);
    setAmount('');
    setReason('');
    setError('');
  }

  async function submit() {
    const cents = parseCents(amount);
    if (!cents) {
      setError(t("Escribe un importe mayor que cero."));
      return;
    }
    if (!reason.trim()) {
      setError(t("Escribe el motivo, por ejemplo “Cambio del banco” o “Pago al proveedor”."));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onMovement({ kind: kind!, amount: centsToAmount(cents), reason: reason.trim() });
      setKind(null);
    } catch (requestError) {
      setError(errorMessage(requestError, t("No pudimos registrar el movimiento.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <SectionTitle>{t("Entradas y retiros")}</SectionTitle>
      {!locked ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {(['in', 'out'] as const).map((option) => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected: kind === option }}
              onPress={() => start(option)}
              style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: kind === option ? theme.text : theme.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
            >
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{option === 'in' ? t("Entrada") : t("Retiro")}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {kind ? (
        <View style={{ gap: 10, borderRadius: 16, padding: 12, backgroundColor: theme.surfaceAlt }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{kind === 'in' ? t("Entra efectivo a la caja") : t("Sale efectivo de la caja")}</Text>
          <AmountInput label={t("Importe")} value={amount} onChangeText={setAmount} placeholder="0.00" />
          <View style={{ gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '700' }}>{t("Motivo")}</Text>
            <TextInput accessibilityLabel={t("Motivo")} value={reason} onChangeText={setReason} maxLength={120} style={{ minHeight: 48, borderRadius: 13, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.field, color: theme.text, paddingHorizontal: 14, fontSize: 15 }} />
          </View>
          <Feedback message={error} />
          <Button onPress={submit} loading={busy}>{kind === 'in' ? t("Registrar entrada") : t("Registrar retiro")}</Button>
        </View>
      ) : null}

      {report.movements.length ? report.movements.map((movement, index) => (
        <View key={movement.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: index || kind || !locked ? 1 : 0, borderTopColor: theme.border }}>
          <Text style={{ flex: 1, color: theme.text, fontSize: 14 }}>{movement.reason}</Text>
          <Text style={{ color: movement.kind === 'in' ? theme.success : theme.danger, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{movement.kind === 'in' ? '+' : '−'} {money(movement.amount)}</Text>
        </View>
      )) : <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Registra aquí el efectivo que entra o sale sin ser una venta: cambio, compras, pagos.")}</Text>}
    </Card>
  );
}
