import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AmountInput } from '@/components/cash/checkout-sheet';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { SheetModal } from '@/components/ui/sheet-modal';
import { useEniuTheme } from '@/constants/eniu-theme';
import { errorMessage, PAYMENT_METHODS, type CashReport } from '@/features/cash/cash-api';
import { formatCurrency } from '@/i18n/formats';
import { amountToCents, centsToAmount, parseCents } from '@/lib/money';

export function methodLabel(method: string) {
  return PAYMENT_METHODS.find((entry) => entry.key === method)?.label ?? 'Otro';
}

function useMoney(currency: string) {
  return (amount: string | number | null | undefined) => formatCurrency(Number(amount || 0), currency);
}

/** Sobrante, faltante o "cuadra", con su color. */
export function DifferenceText({ difference, currency, size = 15 }: { difference: string | null; currency: string; size?: number }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  if (difference === null || difference === undefined) return null;
  const value = Number(difference);
  const amount = formatCurrency(Math.abs(value), currency);
  const [text, color] = value === 0
    ? [t("Cuadra"), theme.success]
    : value > 0 ? [t("Sobran {{amount}}", { amount }), theme.text] : [t("Faltan {{amount}}", { amount }), theme.danger];
  return <Text style={{ color, fontSize: size, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{text}</Text>;
}

function Line({ label, value, strong = false, sign }: { label: string; value: string; strong?: boolean; sign?: string }) {
  const theme = useEniuTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3 }}>
      <Text style={{ color: strong ? theme.text : theme.muted, fontSize: strong ? 16 : 14, fontWeight: strong ? '900' : '500', flexShrink: 1 }}>{sign ? `${sign} ` : ''}{label}</Text>
      <Text style={{ color: theme.text, fontSize: strong ? 16 : 14, fontWeight: strong ? '900' : '700', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const theme = useEniuTheme();
  return <Text accessibilityRole="header" style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' }}>{children}</Text>;
}

/** Ventas y propinas por método de pago, sólo los que se usaron. */
export function MethodsList({ report, currency, bars = false }: { report: CashReport; currency: string; bars?: boolean }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const money = useMoney(currency);
  const used = report.by_method.filter((entry) => entry.payments > 0);
  if (!used.length) return <Text style={{ color: theme.muted, fontSize: 14 }}>{t("Todavía no hay cobros en este turno.")}</Text>;
  if (bars) {
    // Barras: qué parte de lo vendido entró por cada método.
    const total = used.reduce((sum, entry) => sum + Number(entry.amount), 0) || 1;
    return (
      <View style={{ gap: 14, paddingVertical: 6 }}>
        {used.map((entry) => (
          <View key={entry.method} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Text style={{ color: theme.text, fontSize: 15 }}>{t(methodLabel(entry.method))}</Text>
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{money(entry.amount)}</Text>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.surfaceAlt, overflow: 'hidden' }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.text, width: `${Math.round((Number(entry.amount) / total) * 100)}%` }} />
            </View>
          </View>
        ))}
      </View>
    );
  }
  return (
    <View>
      {used.map((entry, index) => (
        <View key={entry.method} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: theme.border }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t(methodLabel(entry.method))}</Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{entry.payments === 1 ? t("1 pago") : t("{{count}} pagos", { count: entry.payments })}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(entry.amount)}</Text>
            {Number(entry.tips) > 0 ? <Text style={{ color: theme.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>{t("+ {{amount}} de propina", { amount: money(entry.tips) })}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** El efectivo que debería haber: de dónde sale cada peso del esperado. */
export function CashBreakdown({ report, currency }: { report: CashReport; currency: string }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const money = useMoney(currency);
  const cash = report.by_method.find((entry) => entry.method === 'cash') ?? { amount: '0', tips: '0' };
  return (
    <View>
      <Line label={t("Fondo inicial")} value={money(report.opening_float)} />
      <Line sign="+" label={t("Ventas en efectivo")} value={money(cash.amount)} />
      <Line sign="+" label={t("Propinas en efectivo")} value={money(cash.tips)} />
      <Line sign="+" label={t("Entradas")} value={money(report.cash_in)} />
      <Line sign="−" label={t("Retiros")} value={money(report.cash_out)} />
      <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
      <Line label={t("Esperado en caja")} value={money(report.expected_cash)} strong />
    </View>
  );
}

/** El corte completo de un turno. */
export function CashReportView({ report, currency }: { report: CashReport; currency: string }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const money = useMoney(currency);
  const extras = [
    report.accounts_unpaid.length > 0 && (report.accounts_unpaid.length === 1 ? t("1 cuenta cerrada sin cobrar") : t("{{count}} cuentas cerradas sin cobrar", { count: report.accounts_unpaid.length })),
    report.accounts_cancelled > 0 && (report.accounts_cancelled === 1 ? t("1 cuenta cancelada") : t("{{count}} cuentas canceladas", { count: report.accounts_cancelled })),
  ].filter(Boolean).join(' · ');
  return (
    <View style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Figure label={t("Total vendido")} value={money(report.sales_total)} detail={report.accounts_paid === 1 ? t("1 cuenta cobrada") : t("{{count}} cuentas cobradas", { count: report.accounts_paid })} />
        <Figure label={t("Propinas")} value={money(report.tips_total)} />
      </View>
      <View style={{ gap: 6 }}>
        <SectionTitle>{t("Por método de pago")}</SectionTitle>
        <MethodsList report={report} currency={currency} />
      </View>
      <View style={{ gap: 6 }}>
        <SectionTitle>{t("Efectivo")}</SectionTitle>
        <CashBreakdown report={report} currency={currency} />
        {report.counted_cash !== null ? (
          <>
            <Line label={t("Contado")} value={money(report.counted_cash)} strong />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: '900' }}>{t("Diferencia")}</Text>
              <DifferenceText difference={report.difference} currency={currency} size={16} />
            </View>
          </>
        ) : null}
      </View>
      {extras ? <Text style={{ color: theme.text, fontSize: 14, borderRadius: 14, padding: 12, backgroundColor: theme.surfaceAlt }}>{extras}</Text> : null}
      {report.notes ? <Text style={{ color: theme.text, fontSize: 14, borderRadius: 14, padding: 12, backgroundColor: theme.surfaceAlt }}>{t("Notas")}: {report.notes}</Text> : null}
    </View>
  );
}

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  const theme = useEniuTheme();
  return (
    <View style={{ flex: 1, borderRadius: 16, padding: 12, backgroundColor: theme.surfaceAlt, gap: 2 }}>
      <Text style={{ color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: theme.text, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{value}</Text>
      {detail ? <Text style={{ color: theme.muted, fontSize: 12 }}>{detail}</Text> : null}
    </View>
  );
}

/**
 * El corte: se cuenta el efectivo del cajón y se compara con el esperado.
 * Al cerrar, la caja ya no cobra hasta abrir otro turno.
 */
export function CloseCashSheet({ report, currency, onCloseCash, onDone, onClose }: {
  report: CashReport;
  currency: string;
  onCloseCash: (counted: string, notes: string | null) => Promise<CashReport>;
  onDone: (closed: CashReport) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const countedCents = counted.trim() === '' ? null : parseCents(counted);
  const invalid = counted.trim() !== '' && countedCents === null;
  const difference = countedCents === null ? null : centsToAmount(countedCents - amountToCents(report.expected_cash));

  async function submit() {
    if (countedCents === null) {
      setError(invalid ? t("Escribe un importe válido, por ejemplo 1250.50.") : t("Escribe cuánto efectivo contaste en la caja."));
      return;
    }
    setBusy(true);
    setError('');
    try {
      onDone(await onCloseCash(centsToAmount(countedCents), notes.trim() || null));
    } catch (requestError) {
      setError(errorMessage(requestError, t("No pudimos hacer el corte.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal visible title={t("Hacer corte de caja")} onClose={onClose} busy={busy}>
      <CashBreakdown report={report} currency={currency} />
      <AmountInput label={t("Efectivo contado")} value={counted} onChangeText={(value) => { setCounted(value); setError(''); }} placeholder="0.00" invalid={invalid} />
      {difference !== null ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Diferencia")}</Text>
          <DifferenceText difference={difference} currency={currency} />
        </View>
      ) : null}
      <View style={{ gap: 6 }}>
        <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '700' }}>{t("Notas")} ({t("opcional")})</Text>
        <TextInput
          accessibilityLabel={t("Notas")}
          value={notes}
          onChangeText={setNotes}
          maxLength={500}
          multiline
          style={{ minHeight: 80, borderRadius: 13, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.field, color: theme.text, padding: 12, fontSize: 15, textAlignVertical: 'top' }}
        />
      </View>
      <Feedback message={error} />
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{t("Al cerrar la caja ya no se puede cobrar hasta abrir otro turno.")}</Text>
      <Button onPress={submit} loading={busy} size="lg">{t("Cerrar caja")}</Button>
    </SheetModal>
  );
}

/** Un corte ya hecho, para revisarlo. */
export function ReportSheet({ report, currency, onClose }: { report: CashReport; currency: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <SheetModal visible title={t("Corte de caja")} onClose={onClose}>
      <CashReportView report={report} currency={currency} />
      <Button variant="secondary" onPress={onClose}>{t("Listo")}</Button>
    </SheetModal>
  );
}
