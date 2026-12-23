import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { PlusIcon, TrashIcon } from '@/components/ui/icons';
import { LoadingState } from '@/components/ui/screen-state';
import { SheetModal } from '@/components/ui/sheet-modal';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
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

  const who = account.table.delivery
    ? t("A domicilio · {{name}}", { name: account.table.name ?? '' })
    : account.table.takeaway
      ? t("Para llevar · {{name}}", { name: account.table.name ?? '' })
      : t("Mesa {{number}}", { number: account.table.number });
  const live = account.orders.filter((order) => order.status !== 'cancelled').length;
  const eyebrow = `${who} · ${live === 1 ? t("1 pedido") : t("{{count}} pedidos", { count: live })}`;

  if (change !== null) {
    return (
      <SheetModal visible eyebrow={who} title={t("Cuenta cobrada")} onClose={onDone}>
        <View style={{ alignItems: 'center', gap: 6, paddingVertical: 24 }}>
          <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>{t("Cambio")}</Text>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 48, fontWeight: '900', letterSpacing: -1.5, fontVariant: ['tabular-nums'] }}>{money(change)}</Text>
        </View>
        <Button onPress={onDone} size="lg">{t("Listo")}</Button>
      </SheetModal>
    );
  }

  const single = rows.length === 1 ? parsed[0] : null;
  // La propina se nombra por su porcentaje cuando coincide con uno sugerido.
  const tipPercent = single && single.cents ? TIP_PERCENTS.find((percent) => percentOf(single.cents ?? 0, percent) === single.tipCents && single.tipCents! > 0) : undefined;
  const ready = session.loaded && session.open && totalCents > 0;

  return (
    <SheetModal visible eyebrow={eyebrow} title={t("Cobrar cuenta")} onClose={onClose} busy={busy}>
      <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 8 }}>
        <SummaryLine label={t("Total de la cuenta")} value={money(totalCents)} />
        {ready ? <SummaryLine label={tipPercent ? t("Propina ({{percent}}%)", { percent: tipPercent }) : t("Propina")} value={money(tipCents)} /> : null}
        {ready ? (
          <>
            <View style={{ borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: theme.fieldBorder, marginVertical: 4 }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("A cobrar")}</Text>
              <Text style={{ color: theme.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{money(totalCents + tipCents)}</Text>
            </View>
            {rows.length > 1 ? (
              <Text accessibilityLiveRegion="polite" style={{ textAlign: 'right', fontSize: 14, fontWeight: '800', color: remaining === 0 ? theme.success : theme.danger }}>
                {remaining === 0
                  ? t("La cuenta está cubierta")
                  : remaining > 0
                    ? t("Faltan {{amount}} por cubrir", { amount: money(remaining) })
                    : t("Los pagos pasan la cuenta por {{amount}}", { amount: money(-remaining) })}
              </Text>
            ) : null}
          </>
        ) : null}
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
      ) : single ? (
        <>
          <PaymentFields row={single} money={money} onChange={(patch) => update(single.id, patch)} />
          <AddPaymentLink onPress={addRow} />
          <Button onPress={charge} loading={busy} disabled={!canCharge} size="lg">
            {t("Cobrar {{amount}} y cerrar", { amount: money(totalCents + tipCents) })}
          </Button>
        </>
      ) : (
        <>
          {parsed.map((row, index) => (
            <View key={row.id} accessibilityLabel={t("Pago {{number}}", { number: index + 1 })} style={{ ...cardStyle(theme, 20), padding: 14, gap: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Pago {{number}}", { number: index + 1 })}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Quitar este pago")}
                  onPress={() => setRows((current) => current.filter((entry) => entry.id !== row.id))}
                  style={({ pressed }) => ({ minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}
                >
                  <TrashIcon color={theme.muted} size={14} />
                  <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '700' }}>{t("Quitar")}</Text>
                </Pressable>
              </View>
              <AmountInput label={t("Importe")} value={row.amount} invalid={row.cents === null} onChangeText={(amount) => update(row.id, { amount })} />
              <PaymentFields row={row} money={money} onChange={(patch) => update(row.id, patch)} />
            </View>
          ))}
          {rows.length < MAX_ROWS ? <AddPaymentLink onPress={addRow} /> : null}
          <Button onPress={charge} loading={busy} disabled={!canCharge} size="lg">
            {t("Cobrar {{amount}} y cerrar", { amount: money(totalCents + tipCents) })}
          </Button>
        </>
      )}

      {session.loaded && totalCents > 0 ? (
        <View style={{ alignItems: 'center', gap: 10 }}>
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

function AddPaymentLink({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}>
      <PlusIcon color={theme.text} size={16} />
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Pagar una parte con otro método")}</Text>
    </Pressable>
  );
}

/** Rejilla de cuatro opciones iguales (método o propina), como en el diseño. */
function Pills<K extends string | number>({ label, options, selected, onPick, disabled = false }: {
  label: string;
  options: { key: K; label: string; accessibilityLabel?: string }[];
  selected: K | undefined;
  onPick: (key: K) => void;
  disabled?: boolean;
}) {
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const on = isDark ? { backgroundColor: theme.text, color: theme.background } : { backgroundColor: '#111111', color: '#FFFFFF' };
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 8 }}>
        {options.map((option) => {
          const active = option.key === selected;
          return (
            <Pressable
              key={String(option.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, disabled }}
              accessibilityLabel={option.accessibilityLabel ?? option.label}
              disabled={disabled}
              onPress={() => onPick(option.key)}
              style={({ pressed }) => ({
                flex: 1, height: 46, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
                backgroundColor: active ? on.backgroundColor : theme.surface, borderWidth: active ? 0 : 1.5, borderColor: theme.fieldBorder,
                opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
              })}
            >
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: active ? on.color : theme.text, fontSize: 13, fontWeight: '800' }}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Método, propina y, en efectivo, con cuánto paga y el cambio. */
function PaymentFields({ row, money, onChange }: { row: ParsedRow; money: (cents: number) => string; onChange: (patch: Partial<Row>) => void }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const base = row.cents ?? 0;
  const presetTip = [0, ...TIP_PERCENTS].find((percent) => percentOf(base, percent) === (row.tipCents ?? -1) && (percent === 0 ? row.tip.trim() === '' || row.tipCents === 0 : true));
  // Una propina escrita a mano que no es 10/15/20 % abre el campo libre.
  const [customTip, setCustomTip] = useState(() => row.tip.trim() !== '' && presetTip === undefined);
  const tenderedInvalid = row.method === 'cash' && row.tendered.trim() !== '' && (row.tenderedCents === null || (row.change ?? 0) < 0);
  const short: Record<PaymentMethod, string> = { cash: t("Efectivo"), card: t("Tarjeta"), transfer: t("Transf."), other: t("Otro") };
  return (
    <>
      <Pills
        label={t("Método de pago")}
        options={PAYMENT_METHODS.map((method) => ({ key: method.key, label: short[method.key], accessibilityLabel: t(method.label) }))}
        selected={row.method}
        onPick={(method) => onChange({ method })}
      />
      <Pills
        label={t("Propina sugerida")}
        options={[0, ...TIP_PERCENTS].map((percent) => ({
          key: percent,
          label: percent === 0 ? t("Sin") : `${percent}%`,
          accessibilityLabel: percent === 0 ? t("Sin propina") : t("Propina de {{percent}}%: {{amount}}", { percent, amount: money(percentOf(base, percent)) }),
        }))}
        selected={customTip ? undefined : presetTip}
        disabled={!base}
        onPick={(percent) => { setCustomTip(false); onChange({ tip: percent === 0 ? '' : centsToAmount(percentOf(base, percent)) }); }}
      />
      {customTip ? (
        <AmountInput label={t("Propina")} value={row.tip} placeholder="0.00" invalid={row.tipCents === null} onChangeText={(tip) => onChange({ tip })} />
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setCustomTip(true)} style={({ pressed }) => ({ minHeight: 32, alignSelf: 'flex-start', justifyContent: 'center', marginTop: -6, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }}>{t("Otra cantidad de propina")}</Text>
        </Pressable>
      )}
      {row.method === 'cash' ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <AmountInput label={t("Con cuánto paga")} value={row.tendered} placeholder="0.00" invalid={tenderedInvalid} onChangeText={(tendered) => onChange({ tendered })} />
            </View>
            <View accessibilityLiveRegion="polite" style={{ flex: 1, height: 52, borderRadius: 14, borderCurve: 'continuous', backgroundColor: theme.surfaceAlt, justifyContent: 'center', paddingHorizontal: 14 }}>
              <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '700' }}>{t("Cambio")}</Text>
              <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{row.change !== null && row.change >= 0 ? money(row.change) : '—'}</Text>
            </View>
          </View>
          {tenderedInvalid ? <Text style={{ color: theme.danger, fontSize: 13, fontWeight: '700' }}>{t("No alcanza para el importe y la propina.")}</Text> : null}
        </View>
      ) : null}
    </>
  );
}

type ParsedRow = Row & { cents: number | null; tipCents: number | null; tenderedCents: number | null; change: number | null };

export function AmountInput({ label, value, onChangeText, placeholder, invalid = false }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  const theme = useEniuTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        keyboardType="decimal-pad"
        inputMode="decimal"
        style={{
          height: 52, borderRadius: 14, borderCurve: 'continuous', borderWidth: 1.5, borderColor: invalid ? theme.danger : focused ? theme.text : theme.fieldBorder,
          backgroundColor: theme.surface, color: theme.text, paddingHorizontal: 16, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'],
        }}
      />
    </View>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  const theme = useEniuTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: theme.muted, fontSize: 15 }}>{label}</Text>
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}
