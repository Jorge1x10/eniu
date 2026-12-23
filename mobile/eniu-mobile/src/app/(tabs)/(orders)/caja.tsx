import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AmountInput } from '@/components/cash/checkout-sheet';
import { CloseCashSheet, DifferenceText, methodLabel, MethodsList, ReportSheet, SectionTitle } from '@/components/cash/cash-report';
import { BackButton } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { ChevronRightIcon, MinusIcon, PlusIcon } from '@/components/ui/icons';
import { LoadingState } from '@/components/ui/screen-state';
import { SheetModal } from '@/components/ui/sheet-modal';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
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
  const isDark = useColorScheme() === 'dark';
  const topPadding = useScreenTopPadding();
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
  const [movement, setMovement] = useState<'in' | 'out' | null>(null);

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
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/(orders)'));

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding, paddingBottom: 32, gap: 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <BackButton onPress={back} />
          <Text accessibilityRole="header" style={{ flex: 1, color: theme.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.6 }}>{t("Caja")}</Text>
          {state.loaded ? (
            <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: open ? `${theme.success}1F` : theme.surfaceAlt }}>
              <Text style={{ color: open ? theme.success : theme.muted, fontSize: 12, fontWeight: '800' }}>
                {open ? t("Abierta desde las {{time}}", { time: orderTime(open.opened_at, locale) }) : t("Cerrada")}
              </Text>
            </View>
          ) : null}
        </View>
        <Feedback message={state.error} />

        {!state.loaded ? <LoadingState label={t("Cargando caja")} /> : open ? (
          <>
            {locked ? (
              <View style={{ borderRadius: 16, padding: 14, backgroundColor: theme.sand }}>
                <Text style={{ color: theme.onYellow, fontSize: 14, fontWeight: '700', lineHeight: 20 }}>{t("Tu plan ya no incluye la caja. Cobra lo pendiente y haz el corte; después no podrás abrirla de nuevo.")}</Text>
              </View>
            ) : null}

            <View style={{ backgroundColor: theme.hero, borderRadius: 26, borderCurve: 'continuous', padding: 20, gap: 16 }}>
              <View style={{ gap: 4 }}>
                <Text style={{ color: theme.heroMuted, fontSize: 13, fontWeight: '600' }}>{t("Efectivo en caja")}</Text>
                <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: theme.heroText, fontSize: 40, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'] }}>{money(open.expected_cash)}</Text>
                <Text style={{ color: theme.heroMuted, fontSize: 13 }}>
                  {t("Fondo de {{amount}}", { amount: money(open.opening_float) })} · {open.accounts_paid === 1 ? t("1 cuenta cobrada") : t("{{count}} cuentas cobradas", { count: open.accounts_paid })}
                </Text>
              </View>
              {!locked ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {(['in', 'out'] as const).map((kind) => (
                    <Pressable
                      key={kind}
                      accessibilityRole="button"
                      onPress={() => setMovement(kind)}
                      style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: 12, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.08)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.7 : 1 })}
                    >
                      {kind === 'in' ? <PlusIcon color={theme.heroText} size={16} /> : <MinusIcon color={theme.heroText} size={16} />}
                      <Text style={{ color: theme.heroText, fontSize: 14, fontWeight: '800' }}>{kind === 'in' ? t("Entrada") : t("Retiro")}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Kpi label={t("Vendido en el turno")} value={money(open.sales_total)} detail={open.accounts_paid ? t("Ticket promedio {{amount}}", { amount: money(open.average_ticket) }) : undefined} />
              <Kpi label={t("Propinas")} value={money(open.tips_total)} />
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

            <Card title={t("Por método de pago")}>
              <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}><MethodsList report={open} currency={currency} bars /></View>
            </Card>

            <Card title={t("Entradas y retiros")}>
              {open.movements.length ? open.movements.map((entry) => (
                <View key={entry.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: theme.border }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: theme.text, fontSize: 15 }}>{entry.reason}</Text>
                    <Text style={{ color: theme.muted, fontSize: 12 }}>{entry.kind === 'in' ? t("Entrada") : t("Retiro")} · {orderTime(entry.created_at, locale)}</Text>
                  </View>
                  <Text style={{ color: entry.kind === 'in' ? theme.success : theme.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{entry.kind === 'in' ? '+' : '−'}{money(entry.amount)}</Text>
                </View>
              )) : <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 16, paddingBottom: 14 }}>{t("Registra aquí el efectivo que entra o sale sin ser una venta: cambio, compras, pagos.")}</Text>}
            </Card>

            <Card
              title={t("Cobros del turno")}
              action={(
                <Pressable accessibilityRole="link" onPress={back} hitSlop={10}>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Cobrar en Pedidos")}</Text>
                </Pressable>
              )}
            >
              {open.checkouts.length ? open.checkouts.map((checkout) => (
                <View key={checkout.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: theme.border }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>
                      {checkout.channel === 'delivery'
                        ? t("A domicilio · {{name}}", { name: checkout.customer_name ?? '' })
                        : checkout.channel === 'takeaway'
                          ? t("Para llevar · {{name}}", { name: checkout.customer_name ?? '' })
                          : checkout.table_number ? t("Mesa {{number}}", { number: checkout.table_number }) : t("Mesa borrada")}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 12 }}>{orderTime(checkout.paid_at, locale)} · {checkout.methods.map((method) => t(methodLabel(method))).join(' + ')}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(checkout.amount)}</Text>
                    {Number(checkout.tip) > 0 ? <Text style={{ color: theme.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>{t("+ {{amount}} de propina", { amount: money(checkout.tip) })}</Text> : null}
                  </View>
                </View>
              )) : <Text style={{ color: theme.muted, fontSize: 14, paddingHorizontal: 16, paddingBottom: 14 }}>{t("Los cobros que hagas desde Pedidos aparecerán aquí.")}</Text>}
            </Card>
          </>
        ) : locked ? (
          <View style={{ ...cardStyle(theme, 20), padding: 18, gap: 10 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '900' }}>{t("La caja viene con Pro")}</Text>
            <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Abre la caja con fondo, cobra con varios métodos y propina, registra entradas y retiros y haz el corte del turno.")}</Text>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/paywall', params: { plan: 'pro' } })} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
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
          <Card title={t("Cortes anteriores")}>
            {state.history.map((entry) => (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                onPress={() => showReport(entry.id)}
                style={({ pressed }) => ({ minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: theme.border, opacity: pressed ? 0.7 : 1 })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>
                    {entry.closed_at ? new Date(entry.closed_at).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                  </Text>
                  <DifferenceText difference={entry.difference} currency={currency} size={13} />
                </View>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(entry.sales_total)}</Text>
                <ChevronRightIcon color={theme.muted} size={12} />
              </Pressable>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      {open ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, backgroundColor: theme.background, borderTopWidth: 1, borderTopColor: theme.border }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setClosing(true)}
            style={({ pressed }) => ({ height: 56, borderRadius: 16, borderCurve: 'continuous', backgroundColor: isDark ? theme.text : '#111111', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
          >
            <Text style={{ color: isDark ? theme.background : '#FFFFFF', fontSize: 17, fontWeight: '800' }}>{t("Hacer corte")}</Text>
          </Pressable>
        </View>
      ) : null}

      {movement && open ? (
        <MovementSheet
          kind={movement}
          onClose={() => setMovement(null)}
          onSubmit={async (entry) => {
            const data = await cash.movement(entry);
            setState((previous) => ({ ...previous, open: data.session }));
            setMovement(null);
          }}
        />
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
    </View>
  );
}

/** Tarjeta blanca con su título en versalitas, como en el diseño. */
function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  const theme = useEniuTheme();
  return (
    <View style={{ ...cardStyle(theme, 20), overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}>
        <SectionTitle>{title}</SectionTitle>
        {action}
      </View>
      {children}
    </View>
  );
}

function Kpi({ label, value, detail }: { label: string; value: string; detail?: string }) {
  const theme = useEniuTheme();
  return (
    <View style={{ ...cardStyle(theme, 18), flex: 1, padding: 14, gap: 4 }}>
      <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: theme.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
      {detail ? <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 12 }}>{detail}</Text> : null}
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

function MovementSheet({ kind, onClose, onSubmit }: {
  kind: 'in' | 'out';
  onClose: () => void;
  onSubmit: (movement: { kind: 'in' | 'out'; amount: string; reason: string }) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
      await onSubmit({ kind, amount: centsToAmount(cents), reason: reason.trim() });
    } catch (requestError) {
      setError(errorMessage(requestError, t("No pudimos registrar el movimiento.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal visible eyebrow={t("Caja")} title={kind === 'in' ? t("Entra efectivo") : t("Sale efectivo")} onClose={onClose} busy={busy}>
      <AmountInput label={t("Importe")} value={amount} onChangeText={(value) => { setAmount(value); setError(''); }} placeholder="0.00" />
      <FormField label={t("Motivo")} value={reason} onChangeText={(value) => { setReason(value); setError(''); }} maxLength={120} placeholder={kind === 'in' ? t("Cambio del banco") : t("Pago al proveedor")} />
      <Feedback message={error} />
      <Button onPress={submit} loading={busy} size="lg">{kind === 'in' ? t("Registrar entrada") : t("Registrar retiro")}</Button>
    </SheetModal>
  );
}
