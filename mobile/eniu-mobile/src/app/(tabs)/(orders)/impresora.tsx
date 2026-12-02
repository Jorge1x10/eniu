import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { Feedback } from '@/components/ui/feedback';
import { CheckIcon } from '@/components/ui/icons';
import { SegmentedControl } from '@/components/ui/segmented';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useBusiness } from '@/features/business/business-context';
import { bluetoothAvailable, forgetPrinter, printBytes, scanPrinters, type FoundPrinter } from '@/features/printing/bluetooth';
import { encode, previewLines, type Block } from '@/features/printing/escpos';
import { printerProblem } from '@/features/printing/messages';
import { savePrintSettings, usePrintSettings } from '@/features/printing/print-settings';
import { KITCHEN, stationKey } from '@/features/printing/stations';
import { ticketBlocks } from '@/features/printing/ticket';
import { api } from '@/lib/api';
import type { Order } from '@/types/models';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
// Ancho de una columna con la monoespaciada a 11 pt.
const COLUMN_WIDTH = 6.65;

/**
 * La impresora térmica de 58 mm por Bluetooth de este teléfono: buscarla,
 * imprimir una prueba, imprimir al aceptar y qué estaciones imprime. Es un
 * ajuste del teléfono, como la impresión de comandas del panel web.
 */
export default function PrinterScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { selectedBusiness } = useBusiness();
  const businessId = selectedBusiness?.id ?? '';
  const settings = usePrintSettings();
  const available = bluetoothAvailable();

  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<FoundPrinter[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const stationsQuery = useQuery({
    queryKey: ['stations', businessId],
    queryFn: () => api.get<{ stations: string[] }>(`businesses/${businessId}/stations`),
    enabled: Boolean(businessId),
  });
  const stations = stationsQuery.data?.stations ?? [];

  async function search() {
    setError(''); setNotice(''); setFound([]);
    try {
      setScanning(true);
      stopRef.current = await scanPrinters(
        (printer) => setFound((list) => (list.some((entry) => entry.id === printer.id) ? list : [...list, printer].sort((a, b) => b.rssi - a.rssi))),
        () => { setScanning(false); stopRef.current = null; },
      );
    } catch (reason) {
      setScanning(false);
      setError(printerProblem(t, reason));
    }
  }

  async function choose(printer: FoundPrinter) {
    stopRef.current?.();
    if (settings.printer && settings.printer.id !== printer.id) await forgetPrinter(settings.printer);
    await savePrintSettings({ printer: { id: printer.id, name: printer.name } });
    setFound([]);
    setNotice(t("Listo. Imprime una prueba para revisar que salga bien."));
  }

  async function forget() {
    if (settings.printer) await forgetPrinter(settings.printer);
    await savePrintSettings({ printer: null, autoPrint: false });
    setNotice('');
  }

  const firstStation = stations[0] ?? null;
  const sample = useMemo(() => sampleTicket(t, selectedBusiness?.name ?? 'Eniu', firstStation), [selectedBusiness?.name, firstStation, t]);

  async function test() {
    if (!settings.printer) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await printBytes(settings.printer, encode(sample));
      setNotice(t("Se mandó la prueba. Si no salió, revisa el papel y que la impresora esté cerca."));
    } catch (reason) {
      setError(printerProblem(t, reason));
    } finally {
      setBusy(false);
    }
  }

  // Qué estaciones imprime: todas o algunas (incluida la cocina).
  const mode = settings.stations === null ? 'all' : 'some';
  const chosen = new Set((settings.stations ?? []).map(stationKey));
  const toggleStation = (key: string) => {
    const next = new Set(chosen);
    if (next.has(key)) next.delete(key); else next.add(key);
    savePrintSettings({ stations: [KITCHEN, ...stations].filter((station) => next.has(stationKey(station))) });
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <ScreenHeader title={t("Impresora Bluetooth")} subtitle={t("Una térmica de 58 mm al lado de este teléfono imprime las comandas al aceptar los pedidos.")} />

      {!available ? (
        <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 6 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>
            {Platform.OS === 'web' ? t("Disponible en la app para Android y iPhone") : t("Actualiza la app para usar Bluetooth")}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
            {Platform.OS === 'web'
              ? t("En la computadora, las comandas se imprimen desde el panel web: Pedidos → Impresión de comandas.")
              : t("Esta versión de la app no trae Bluetooth. Actualízala desde la tienda.")}
          </Text>
        </View>
      ) : (
        <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 12 }}>
          <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' }}>{t("Impresora de este teléfono")}</Text>
          <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>{settings.printer ? settings.printer.name : t("Ninguna todavía")}</Text>
          {settings.printer ? (
            <Button onPress={test} loading={busy}>{t("Imprimir prueba")}</Button>
          ) : (
            <Button onPress={search} loading={scanning}>{t("Buscar impresoras")}</Button>
          )}
          {scanning || found.length ? (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {scanning ? <ActivityIndicator color={theme.muted} size="small" /> : null}
                <Text style={{ color: theme.muted, fontSize: 13 }}>{scanning ? t("Buscando… prende la impresora y acércala.") : t("Toca tu impresora:")}</Text>
              </View>
              {found.map((printer) => (
                <Pressable key={printer.id} accessibilityRole="button" onPress={() => choose(printer)} style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: theme.border, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.7 : 1 })}>
                  <Text numberOfLines={1} style={{ flex: 1, color: theme.text, fontSize: 16, fontWeight: '700' }}>{printer.name}</Text>
                  <Text style={{ color: theme.muted, fontSize: 13 }}>{printer.rssi > -65 ? t("Muy cerca") : printer.rssi > -80 ? t("Cerca") : t("Lejos")}</Text>
                  {settings.printer?.id === printer.id ? <CheckIcon color={theme.success} /> : null}
                </Pressable>
              ))}
              {!scanning && !found.length ? <Text style={{ color: theme.muted, fontSize: 14 }}>{t("No encontramos impresoras. Revisa que esté prendida y que no esté conectada a otro teléfono.")}</Text> : null}
            </View>
          ) : null}
          <Feedback message={error} />
          <Feedback message={notice} tone="success" />
          {settings.printer ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 8 }}>
              <Pressable accessibilityRole="button" disabled={scanning} onPress={search} hitSlop={10}>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }}>{t("Cambiar de impresora")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={forget} hitSlop={10}>
                <Text style={{ color: theme.danger, fontSize: 14, fontWeight: '700' }}>{t("Olvidar esta impresora")}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}

      {/* Sin Bluetooth en este equipo no hay nada que ajustar: sólo el aviso y la vista previa. */}
      {available ? (
        <View style={{ ...cardStyle(theme, 20), padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: settings.printer ? 1 : 0.6 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Imprimir al aceptar")}</Text>
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{t("Lo acepte quien lo acepte: este teléfono, otro o el panel. Con la app abierta.")}</Text>
          </View>
          <EniuSwitch value={settings.autoPrint} disabled={!settings.printer} onValueChange={(autoPrint) => savePrintSettings({ autoPrint })} accessibilityLabel={t("Imprimir al aceptar")} />
        </View>
      ) : null}

      {available && stations.length ? (
        <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 12 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Qué imprime este teléfono")}</Text>
          <SegmentedControl
            accessibilityLabel={t("Qué imprime este teléfono")}
            options={[{ key: 'all', label: t("Todas") }, { key: 'some', label: t("Solo algunas") }]}
            value={mode}
            onChange={(value) => savePrintSettings(value === 'all' ? { stations: null } : { stations: [KITCHEN], split: false })}
          />
          {mode === 'all' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Una comanda por estación")}</Text>
                <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{t("Cocina, barra y las demás salen por separado, para repartirlas.")}</Text>
              </View>
              <EniuSwitch value={settings.split} onValueChange={(split) => savePrintSettings({ split })} accessibilityLabel={t("Una comanda por estación")} />
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              {[KITCHEN, ...stations].map((station) => {
                const key = stationKey(station);
                const on = chosen.has(key);
                const label = station === KITCHEN ? t("Cocina") : station;
                return (
                  <Pressable key={key || 'cocina'} accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={label} onPress={() => toggleStation(station)} style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}>
                    <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: on ? 0 : 1.5, borderColor: theme.border, backgroundColor: on ? theme.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {on ? <CheckIcon color={theme.background} /> : null}
                    </View>
                    <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
                  </Pressable>
                );
              })}
              {!chosen.size ? <Feedback message={t("Sin estaciones marcadas, este teléfono no imprimirá comandas.")} /> : null}
            </View>
          )}
        </View>
      ) : null}

      <Text accessibilityRole="header" style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', paddingHorizontal: 4 }}>{t("Así sale la comanda")}</Text>
      <TicketPreview blocks={sample} />
    </ScrollView>
  );
}

/** Una línea de la primera estación del negocio y otra de cocina, como la prueba del panel. */
function sampleTicket(t: (key: string, options?: Record<string, unknown>) => string, businessName: string, station: string | null): Block[] {
  const now = new Date().toISOString();
  const order: Order = {
    id: 'prueba', status: 'received', diner_name: t("Prueba"), created_at: now, received_at: now,
    preparing_at: null, ready_at: null, cancelled_at: null, total: '0',
    items: [
      { id: '1', name: t("Café americano"), quantity: 2, unit_price: '0', line_total: '0', notes: t("Uno sin azúcar"), is_cancelled: false, station },
      { id: '2', name: t("Molletes"), quantity: 1, unit_price: '0', line_total: '0', notes: null, is_cancelled: false, station: null },
    ],
  };
  return ticketBlocks({ order, table: { number: 4, name: t("Terraza") }, businessName });
}

/** Lo que saldrá en el papel, renglón por renglón, a 32 columnas. */
function TicketPreview({ blocks }: { blocks: Block[] }) {
  const lines = previewLines(blocks);
  return (
    <View accessibilityLabel={lines.map((line) => line.text.trim()).filter(Boolean).join('. ')} style={{ alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 6, paddingVertical: 14, paddingHorizontal: 10, borderWidth: 1, borderColor: '#E5E0D0' }}>
      {lines.map((line, index) => (
        <Text
          key={index}
          numberOfLines={1}
          style={{
            fontFamily: MONO, color: line.inverse ? '#FFFFFF' : '#111111', backgroundColor: line.inverse ? '#111111' : 'transparent', textAlign: line.align,
            // Letra doble: el doble de ancho y de alto (16 columnas). Alta: sólo el doble de alto.
            fontSize: line.size === 'double' ? 22 : 11, lineHeight: line.size === 'normal' ? 15 : 28, fontWeight: line.bold ? '800' : '400',
            transform: line.size === 'tall' ? [{ scaleY: 1.8 }] : undefined,
            // El texto invertido (la estación) es un recuadro negro del ancho del texto, como en el papel.
            ...(line.inverse ? { alignSelf: 'center' as const, paddingHorizontal: COLUMN_WIDTH } : { width: COLUMN_WIDTH * 32 }),
          }}
        >
          {line.text || ' '}
        </Text>
      ))}
    </View>
  );
}
