import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { PlusIcon, TrashIcon } from '@/components/ui/icons';
import { LoadingState } from '@/components/ui/screen-state';
import { SheetModal } from '@/components/ui/sheet-modal';
import { useEniuTheme } from '@/constants/eniu-theme';
import { cashApi, errorCode, errorMessage, PAYMENT_METHODS, type CashReport, type PaymentMethod } from '@/features/cash/cash-api';
import { formatCurrency } from '@/i18n/formats';
import { centsToAmount, parseCents, percentOf } from '@/lib/money';
import type { TableAccount } from '@/types/models';

const TIP_PERCENTS = [10, 15, 20];
const MAX_ROWS = 4;

type Row = { id: string; method: PaymentMethod; amount: string; tip: string; tendered: string };

let rowSeed = 0;
function newRow(method: PaymentMethod = 'cash', amount = ''): Row {
  rowSeed += 1;
  return { id: `pago-${rowSeed}`, method, amount, tip: '', tendered: '' };
}

type Props = {
  businessId: string;
  account: TableAccount;
  currency: string;
  onCloseWithoutPayment: () => Promise<void>;
  /** Cobrada o cerrada: la lista de cuentas se vuelve a pedir. */
  onDone: () => void;
  onClose: () => void;
};

/**
 * Cobrar una cuenta desde el teléfono, con las mismas reglas que el panel web:
 * uno o varios métodos, propina por pago y, en efectivo, con cuánto pagan para
 * calcular el cambio. Cobrar cierra la cuenta. Si la caja está cerrada, se
 * abre aquí mismo.
 *
 * El primer pago se llena solo con lo que falte: con un método, basta con
 * elegirlo y cobrar.
 */
export function CheckoutSheet({ businessId, account, currency, onCloseWithoutPayment, onDone, onClose }: Props) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const cash = useMemo(() => cashApi(businessId), [businessId]);
  const money = (cents: number) => formatCurrency(cents / 100, currency);
  const totalCents = parseCents(account.total) ?? 0;

  const [session, setSession] = useState<{ loaded: boolean; open: CashReport | null }>({ loaded: false, open: null });
  // A domicilio, el cobro arranca como dijo el cliente que iba a pagar.
  const [rows, setRows] = useState<Row[]>(() => {
    const delivery = account.table.delivery;
    if (delivery?.pay_with === 'card') return [newRow('card')];
    const row = newRow();
    if (delivery?.cash_tendered) row.tendered = delivery.cash_tendered;
    return [row];
  });
  // El primer importe sigue al total hasta que alguien lo escribe a mano.
  const [firstEdited, setFirstEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [change, setChange] = useState<number | null>(null);
  const [confirmUnpaid, setConfirmUnpaid] = useState(false);
  const [openingFloat, setOpeningFloat] = useState('');

  const loadCash = useCallback(async () => {
    try {
      const data = await cash.current();
      setSession({ loaded: true, open: data.session });
    } catch (requestError) {
      setSession({ loaded: true, open: null });
      setError(errorMessage(requestError, t("No pudimos cargar la caja.")));
    }
  }, [cash, t]);

  useEffect(() => {
    const task = setTimeout(loadCash, 0);
    return () => clearTimeout(task);
  }, [loadCash]);

  const othersCents = rows.slice(1).reduce((sum, row) => sum + (parseCents(row.amount) ?? 0), 0);
  const effective = rows.map((row, index) => (
    index === 0 && !firstEdited ? { ...row, amount: centsToAmount(Math.max(totalCents - othersCents, 0)) } : row
  ));
  const parsed = effective.map((row) => {
    const cents = parseCents(row.amount);
    const tipCents = parseCents(row.tip);
    const tenderedCents = row.method === 'cash' && row.tendered.trim() !== '' ? parseCents(row.tendered) : null;
    const rowChange = tenderedCents !== null && cents !== null && tipCents !== null ? tenderedCents - cents - tipCents : null;
    return { ...row, cents, tipCents, tenderedCents, change: rowChange };
  });
  const paidCents = parsed.reduce((sum, row) => sum + (row.cents ?? 0), 0);
  const tipCents = parsed.reduce((sum, row) => sum + (row.tipCents ?? 0), 0);
  const remaining = totalCents - paidCents;
  const invalid = parsed.some((row) =>
    row.cents === null || row.tipCents === null
    || (row.method === 'cash' && row.tendered.trim() !== '' && (row.tenderedCents === null || (row.change ?? 0) < 0))
    || row.cents + (row.tipCents ?? 0) === 0
  );
  const canCharge = Boolean(session.open) && !busy && !invalid && remaining === 0;

  function update(id: string, patch: Partial<Row>) {
    if (rows[0].id === id && 'amount' in patch) setFirstEdited(true);
    setRows((current) => current.map((row, index) => {
      if (row.id !== id) return row;
      // Al tocar el primer pago se fija su importe actual, para que no siga
      // moviéndose solo mientras se llena otro campo.
      const base = index === 0 && !firstEdited ? { ...row, amount: effective[0].amount } : row;
      return { ...base, ...patch };
    }));
    setError('');
  }

  function addRow() {
    const used = new Set(rows.map((row) => row.method));
    const method = PAYMENT_METHODS.find((entry) => !used.has(entry.key))?.key ?? 'card';
    if (!firstEdited) {
      // El primero se queda con lo que ya cubría; el nuevo arranca en cero.
      setFirstEdited(true);
      setRows((current) => [{ ...current[0], amount: effective[0].amount }, ...current.slice(1), newRow(method)]);
      return;
    }
    setRows((current) => [...current, newRow(method, remaining > 0 ? centsToAmount(remaining) : '')]);
  }

  async function openCash() {
    const cents = parseCents(openingFloat);
    if (cents === null) {
      setError(t("Escribe un fondo válido, por ejemplo 500 o 500.50."));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await cash.open(centsToAmount(cents));
    } catch (requestError) {
      if (errorCode(requestError) !== 'cash_already_open') setError(errorMessage(requestError, t("No pudimos abrir la caja.")));
    } finally {
      setBusy(false);
    }
    await loadCash();
  }

  async function charge() {
    if (!canCharge) return;
    setBusy(true);
    setError('');
    try {
      await cash.checkout(account.id, parsed.map((row) => ({
        method: row.method,
        amount: centsToAmount(row.cents ?? 0),
        tip: centsToAmount(row.tipCents ?? 0),
        ...(row.tenderedCents !== null ? { tendered: centsToAmount(row.tenderedCents) } : {}),
      })));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const totalChange = parsed.reduce((sum, row) => sum + Math.max(row.change ?? 0, 0), 0);
      if (totalChange > 0) setChange(totalChange);
      else onDone();
    } catch (requestError) {
      if (errorCode(requestError) === 'cash_closed') await loadCash();
      setError(errorMessage(requestError, t("No pudimos cobrar la cuenta.")));
    } finally {
      setBusy(false);
    }
  }

  async function closeUnpaid() {
    setBusy(true);
    setError('');
    try {
      await onCloseWithoutPayment();
      onDone();
    } catch (requestError) {
      setError(errorMessage(requestError, t("No pudimos cerrar la cuenta.")));
    } finally {
      setBusy(false);
    }
  }

  // El título de la hoja va corto: uno largo se encimaba con "Cancelar".
  const who = account.table.delivery
    ? t("A domicilio · {{name}}", { name: account.table.name ?? '' })
    : account.table.takeaway
      ? t("Para llevar · {{name}}", { name: account.table.name ?? '' })
      : t("Mesa {{number}}", { number: account.table.number });

  if (change !== null) {
    return (
      <SheetModal visible title={t("Cuenta cobrada")} onClose={onDone}>
        <View style={{ alignItems: 'center', gap: 6, paddingVertical: 24 }}>
          <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>{t("Cambio")}</Text>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 48, fontWeight: '900', letterSpacing: -1.5, fontVariant: ['tabular-nums'] }}>{money(change)}</Text>
        </View>
        <Button onPress={onDone} size="lg">{t("Listo")}</Button>
      </SheetModal>
    );
  }

  return (
    <SheetModal visible title={t("Cobrar")} onClose={onClose} busy={busy}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
        <View style={{ flexShrink: 1 }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 18, fontWeight: '900' }}>{who}</Text>
          <Text style={{ color: theme.muted, fontSize: 14 }}>{t("Total de la cuenta")}</Text>
        </View>
        <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{money(totalCents)}</Text>
      </View>
      <Feedback message={error} />

      {!session.loaded ? <LoadingState label={t("Cargando caja")} /> : totalCents === 0 ? (
        <View style={{ gap: 12, borderRadius: 18, padding: 16, backgroundColor: theme.surfaceAlt }}>
          <Text style={{ color: theme.text, fontSize: 15, lineHeight: 21 }}>{t("Esta cuenta no tiene consumo: todo se canceló. Ciérrala para liberar la mesa.")}</Text>
          <Button onPress={closeUnpaid} loading={busy}>{t("Cerrar cuenta")}</Button>
        </View>
      ) : !session.open ? (
        <View style={{ gap: 12, borderRadius: 18, padding: 16, backgroundColor: theme.surfaceAlt }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("La caja está cerrada")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Ábrela con el efectivo que hay en el cajón para registrar los cobros del turno.")}</Text>
          <AmountInput label={t("Fondo inicial")} value={openingFloat} onChangeText={setOpeningFloat} placeholder="0.00" />
          <Button onPress={openCash} loading={busy}>{t("Abrir caja")}</Button>
        </View>
      ) : (
        <>
          {parsed.map((row, index) => (
            <PaymentRow
              key={row.id}
              row={row}
              index={index}
              canRemove={rows.length > 1}
              money={money}
              onChange={(patch) => update(row.id, patch)}
              onRemove={() => setRows((current) => current.filter((entry) => entry.id !== row.id))}
            />
          ))}
          {rows.length < MAX_ROWS ? (
            <Pressable accessibilityRole="button" onPress={addRow} style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}>
              <PlusIcon color={theme.text} size={14} />
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Pagar una parte con otro método")}</Text>
            </Pressable>
          ) : null}

          <View style={{ gap: 6, borderRadius: 18, padding: 16, backgroundColor: theme.surfaceAlt }}>
            <SummaryLine label={t("Cuenta")} value={money(totalCents)} />
            {tipCents > 0 ? <SummaryLine label={t("Propina")} value={money(tipCents)} /> : null}
            <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
            <SummaryLine label={t("A cobrar")} value={money(totalCents + tipCents)} strong />
            <Text accessibilityLiveRegion="polite" style={{ textAlign: 'right', fontSize: 14, fontWeight: '800', color: remaining === 0 ? theme.success : theme.danger }}>
              {remaining === 0
                ? t("La cuenta está cubierta")
                : remaining > 0
                  ? t("Faltan {{amount}} por cubrir", { amount: money(remaining) })
                  : t("Los pagos pasan la cuenta por {{amount}}", { amount: money(-remaining) })}
            </Text>
          </View>

          <Button onPress={charge} loading={busy} disabled={!canCharge} size="lg">
            {t("Cobrar {{amount}} y cerrar", { amount: money(totalCents + tipCents) })}
          </Button>
        </>
      )}

      {session.loaded && totalCents > 0 ? (
        <View style={{ alignItems: 'center', gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border }}>
          {confirmUnpaid ? (
            <>
              <Text style={{ color: theme.text, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>{t("La cuenta se cierra sin registrar ningún pago y aparecerá como “sin cobrar” en el corte.")}</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button variant="secondary" onPress={() => setConfirmUnpaid(false)} style={{ flex: 1 }}>{t("Volver")}</Button>
                <Button variant="danger" onPress={closeUnpaid} loading={busy} style={{ flex: 1 }}>{t("Cerrar sin cobrar")}</Button>
              </View>
            </>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setConfirmUnpaid(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }}>{t("Cerrar sin cobrar")}</Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </SheetModal>
  );
}

type ParsedRow = Row & { cents: number | null; tipCents: number | null; tenderedCents: number | null; change: number | null };

function PaymentRow({ row, index, canRemove, money, onChange, onRemove }: {
  row: ParsedRow;
  index: number;
  canRemove: boolean;
  money: (cents: number) => string;
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const tenderedInvalid = row.method === 'cash' && row.tendered.trim() !== '' && (row.tenderedCents === null || (row.change ?? 0) < 0);
  return (
    <View accessibilityLabel={t("Pago {{number}}", { number: index + 1 })} style={{ gap: 12, borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, padding: 14 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("Método de pago")} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {PAYMENT_METHODS.map((method) => {
          const selected = row.method === method.key;
          return (
            <Pressable
              key={method.key}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange({ method: method.key })}
              style={({ pressed }) => ({
                flexBasis: '47%', flexGrow: 1, minHeight: 44, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
                borderWidth: 1.5, borderColor: selected ? theme.text : theme.border, backgroundColor: selected ? theme.text : 'transparent', opacity: pressed ? 0.75 : 1,
              })}
            >
              <Text style={{ color: selected ? theme.background : theme.text, fontSize: 15, fontWeight: '800' }}>{t(method.label)}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><AmountInput label={t("Importe")} value={row.amount} invalid={row.cents === null} onChangeText={(amount) => onChange({ amount })} /></View>
        <View style={{ flex: 1 }}><AmountInput label={t("Propina")} value={row.tip} placeholder="0.00" invalid={row.tipCents === null} onChangeText={(tip) => onChange({ tip })} /></View>
      </View>
      <View accessibilityLabel={t("Propina sugerida")} style={{ flexDirection: 'row', gap: 8 }}>
        {TIP_PERCENTS.map((percent) => {
          const tip = percentOf(row.cents ?? 0, percent);
          const active = row.tipCents === tip && tip > 0;
          return (
            <Pressable
              key={percent}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t("Propina de {{percent}}%: {{amount}}", { percent, amount: money(tip) })}
              disabled={!row.cents}
              onPress={() => onChange({ tip: active ? '' : centsToAmount(tip) })}
              style={({ pressed }) => ({
                flex: 1, minHeight: 44, borderRadius: 99, alignItems: 'center', justifyContent: 'center',
                borderWidth: 1, borderColor: active ? theme.text : theme.border, backgroundColor: active ? theme.surfaceAlt : 'transparent',
                opacity: !row.cents ? 0.4 : pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>{percent}%</Text>
            </Pressable>
          );
        })}
      </View>

      {row.method === 'cash' ? (
        <View style={{ gap: 6 }}>
          <AmountInput label={t("Con cuánto paga (opcional)")} value={row.tendered} placeholder="0.00" invalid={tenderedInvalid} onChangeText={(tendered) => onChange({ tendered })} />
          {row.change !== null && row.change >= 0 ? (
            <Text style={{ color: theme.success, fontSize: 15, fontWeight: '800' }}>{t("Cambio: {{amount}}", { amount: money(row.change) })}</Text>
          ) : tenderedInvalid ? (
            <Text style={{ color: theme.danger, fontSize: 13, fontWeight: '700' }}>{t("No alcanza para el importe y la propina.")}</Text>
          ) : null}
        </View>
      ) : null}

      {canRemove ? (
        <Pressable accessibilityRole="button" onPress={onRemove} style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}>
          <TrashIcon color={theme.muted} size={14} />
          <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '700' }}>{t("Quitar este pago")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function AmountInput({ label, value, onChangeText, placeholder, invalid = false }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  const theme = useEniuTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '700' }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        keyboardType="decimal-pad"
        inputMode="decimal"
        style={{
          minHeight: 48, borderRadius: 13, borderCurve: 'continuous', borderWidth: 1, borderColor: invalid ? theme.danger : theme.border,
          backgroundColor: theme.field, color: theme.text, paddingHorizontal: 14, fontSize: 18, fontWeight: '800', textAlign: 'right', fontVariant: ['tabular-nums'],
        }}
      />
    </View>
  );
}

function SummaryLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const theme = useEniuTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: theme.text, fontSize: strong ? 17 : 15, fontWeight: strong ? '900' : '500' }}>{label}</Text>
      <Text style={{ color: theme.text, fontSize: strong ? 17 : 15, fontWeight: strong ? '900' : '700', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}
