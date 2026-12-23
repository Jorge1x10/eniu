import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { ChoiceField } from '@/components/ui/choice-field';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { Feedback } from '@/components/ui/feedback';
import { ChevronLeftIcon, CloseIcon, PlusIcon } from '@/components/ui/icons';
import { EmptyState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
import { useBusiness } from '@/features/business/business-context';
import { currentLocale } from '@/i18n/formats';
import { deviceTimezone } from '@/lib/analytics-range';
import { api } from '@/lib/api';
import { currencyChoices, timezoneChoices } from '@/lib/regions';
import type { Business, OpeningHours, Shift, Weekday } from '@/types/models';

const DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const MAX_SHIFTS = 2;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_SHIFT: Shift = { open: '09:00', close: '22:00' };

function defaultHours(): OpeningHours {
  return Object.fromEntries(DAYS.map((day) => [day, [{ ...DEFAULT_SHIFT }]])) as OpeningHours;
}

/** "9" → "09", "930" → "09:30", "2130" → "21:30": se escribe sin buscar los dos puntos. */
function maskTime(raw: string) {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, digits.length - 2).padStart(2, '0')}:${digits.slice(-2)}`;
}

/** Nombre del día en el idioma de la app (2024-01-01 fue lunes). */
function dayName(day: Weekday, locale: string) {
  const date = new Date(Date.UTC(2024, 0, 1 + DAYS.indexOf(day), 12));
  const name = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(date);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Moneda, zona horaria y horario de atención del negocio. El horario es
 * informativo: el menú dice "Abierto · Cierra a las 23:00"; no pausa pedidos.
 */
export default function RegionalScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const topPadding = useScreenTopPadding();
  const { selectedBusiness, updateBusiness } = useBusiness();
  const [currency, setCurrency] = useState(selectedBusiness?.currency || 'MXN');
  const [timezone, setTimezone] = useState(selectedBusiness?.timezone || deviceTimezone());
  const [hours, setHours] = useState<OpeningHours | null>(selectedBusiness?.opening_hours ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const locale = currentLocale();
  const currencies = useMemo(() => currencyChoices(locale), [locale]);
  const timezones = useMemo(() => timezoneChoices(), []);

  useEffect(() => {
    const task = setTimeout(() => {
      setCurrency(selectedBusiness?.currency || 'MXN');
      setTimezone(selectedBusiness?.timezone || deviceTimezone());
      setHours(selectedBusiness?.opening_hours ?? null);
    }, 0);
    return () => clearTimeout(task);
  }, [selectedBusiness]);

  function changeDay(day: Weekday, shifts: Shift[]) {
    setHours((current) => (current ? { ...current, [day]: shifts } : current));
    setSuccess(''); setError('');
  }

  const invalid = hours ? DAYS.some((day) => hours[day].some((shift) => !TIME.test(shift.open) || !TIME.test(shift.close))) : false;

  async function save() {
    if (!selectedBusiness) return;
    if (invalid) { setError(t("Revisa las horas: van como 09:00 o 21:30.")); return; }
    setSaving(true); setError(''); setSuccess('');
    try {
      const data = await api.patch<{ business: Business }>(`businesses/${selectedBusiness.id}`, { currency: currency.trim().toUpperCase(), timezone, opening_hours: hours });
      updateBusiness(data.business);
      setSuccess(t("Los datos del negocio se actualizaron correctamente."));
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : t("No fue posible guardar el negocio.")); }
    finally { setSaving(false); }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding, paddingBottom: 24, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Volver")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/(settings)'))} style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <ChevronLeftIcon color={theme.text} size={18} />
          </Pressable>
          <Text accessibilityRole="header" style={{ flex: 1, color: theme.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 }}>{t("Moneda y horario")}</Text>
        </View>
        {!selectedBusiness ? <EmptyState title={t("Sin negocio")} description={t("Crea un negocio desde Inicio para configurarlo.")} /> : (
          <>
            <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 16 }}>
              <ChoiceField label={t("Moneda")} hint={t("En esta moneda ven los precios tus clientes.")} value={currency} options={currencies} searchLabel={t("Buscar moneda")} onChange={(value) => { setCurrency(value); setSuccess(''); }} />
              <ChoiceField label={t("Zona horaria")} hint={t("Decide dónde empieza y termina el día en tus analíticas.")} value={timezone} options={timezones} searchLabel={t("Buscar zona horaria")} onChange={(value) => { setTimezone(value); setSuccess(''); }} />
            </View>

            <View style={{ ...cardStyle(theme, 20), paddingVertical: 12, paddingRight: 12, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Horario de atención")}</Text>
                <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>{hours ? t("Tu menú dice si estás abierto y a qué hora cierras") : t("Tu menú no muestra horario")}</Text>
              </View>
              <EniuSwitch value={Boolean(hours)} onValueChange={(value) => { setHours(value ? selectedBusiness.opening_hours ?? defaultHours() : null); setSuccess(''); }} accessibilityLabel={t("Horario de atención")} />
            </View>

            {hours ? (
              <View style={{ ...cardStyle(theme, 20), overflow: 'hidden' }}>
                {DAYS.map((day, index) => (
                  <DayRow key={day} label={dayName(day, locale)} shifts={hours[day]} divider={index > 0} onChange={(shifts) => changeDay(day, shifts)} />
                ))}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => { setHours(Object.fromEntries(DAYS.map((day) => [day, hours.mon.map((shift) => ({ ...shift }))])) as OpeningHours); setSuccess(''); }}
                  style={({ pressed }) => ({ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: theme.border, opacity: pressed ? 0.6 : 1 })}
                >
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }}>{t("Usar el horario del lunes en todos los días")}</Text>
                </Pressable>
              </View>
            ) : null}
            {hours ? <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, marginTop: -6, paddingHorizontal: 4 }}>{t("Si cierras después de medianoche, pon la hora del día siguiente: de 19:00 a 02:00. El horario no pausa los pedidos; eso se hace en Pedidos.")}</Text> : null}
            <Feedback message={error} /><Feedback message={success} tone="success" />
          </>
        )}
      </ScrollView>
      {selectedBusiness ? (
        <View style={{ paddingHorizontal: 20, paddingVertical: 12, backgroundColor: theme.background, borderTopWidth: 1, borderTopColor: theme.border }}>
          <Button size="lg" loading={saving} onPress={save}>{t("Guardar cambios")}</Button>
        </View>
      ) : null}
    </View>
  );
}

function DayRow({ label, shifts, divider, onChange }: { label: string; shifts: Shift[]; divider: boolean; onChange: (shifts: Shift[]) => void }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const open = shifts.length > 0;
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10, borderTopWidth: divider ? 1 : 0, borderTopColor: theme.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: '700' }}>{label}</Text>
        {!open ? <Text style={{ color: theme.muted, fontSize: 14 }}>{t("Cerrado")}</Text> : null}
        <EniuSwitch value={open} onValueChange={(value) => onChange(value ? [{ ...DEFAULT_SHIFT }] : [])} accessibilityLabel={t("{{day}} abierto", { day: label })} />
      </View>
      {shifts.map((shift, index) => (
        <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TimeInput label={t("{{day}}, abre", { day: label })} value={shift.open} onChange={(value) => onChange(shifts.map((entry, position) => (position === index ? { ...entry, open: value } : entry)))} />
          <Text style={{ color: theme.muted, fontSize: 15 }}>–</Text>
          <TimeInput label={t("{{day}}, cierra", { day: label })} value={shift.close} onChange={(value) => onChange(shifts.map((entry, position) => (position === index ? { ...entry, close: value } : entry)))} />
          <View style={{ flex: 1 }} />
          {index === shifts.length - 1 && shifts.length < MAX_SHIFTS ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("Agregar un turno el {{day}}", { day: label })} onPress={() => onChange([...shifts, { open: '18:00', close: '23:00' }])} hitSlop={6} style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
              <PlusIcon color={theme.text} size={14} />
            </Pressable>
          ) : null}
          {shifts.length > 1 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("Quitar este turno")} onPress={() => onChange(shifts.filter((_, position) => position !== index))} hitSlop={6} style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
              <CloseIcon color={theme.muted} size={14} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function TimeInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const theme = useEniuTheme();
  const [focused, setFocused] = useState(false);
  const invalid = !focused && !TIME.test(value);
  return (
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={(text) => onChange(maskTime(text))}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      keyboardType="number-pad"
      inputMode="numeric"
      maxLength={5}
      placeholder="09:00"
      placeholderTextColor={theme.muted}
      style={{ width: 84, height: 44, borderRadius: 12, borderCurve: 'continuous', borderWidth: 1.5, borderColor: invalid ? theme.danger : focused ? theme.text : theme.fieldBorder, backgroundColor: theme.surface, color: theme.text, fontSize: 16, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] }}
    />
  );
}
