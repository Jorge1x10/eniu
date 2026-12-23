import { useQueries, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useTranslation } from 'react-i18next';

import { AmountInput } from '@/components/cash/checkout-sheet';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { Feedback } from '@/components/ui/feedback';
import { LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { catalogueKeys, listCatalogues } from '@/features/catalogues/catalogue-api';
import { useOrders } from '@/features/orders/orders-context';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-errors';
import { centsToAmount, parseCents } from '@/lib/money';

type DeliverySettings = { enabled: boolean; fee: string; min_order: string | null; zones: string[] };

/**
 * Para llevar y a domicilio desde el teléfono, igual que el ajuste del panel:
 * recibir pedidos para llevar, entregar a domicilio con los repartidores del
 * restaurante (el mismo costo para todas las colonias, pedido mínimo
 * opcional y la lista de colonias) y el enlace de cada menú para compartir.
 */
export default function TakeawayScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { limits } = usePlan();
  const { selectedBusiness } = useBusiness();
  const { ordering, refresh } = useOrders();
  const businessId = selectedBusiness?.id ?? '';
  // Sin plan de pago no se encienden; apagar lo que estaba encendido, sí.
  const locked = !limits.allow_orders;

  const [takeawayBusy, setTakeawayBusy] = useState(false);
  const [takeawayError, setTakeawayError] = useState('');
  const takeaway = Boolean(ordering?.takeaway);

  async function toggleTakeaway(value: boolean) {
    setTakeawayBusy(true);
    setTakeawayError('');
    try {
      await api.patch(`businesses/${businessId}/ordering`, { takeaway: value });
      await refresh();
    } catch (requestError) {
      setTakeawayError(errorMessage(requestError, t("No pudimos cambiar los pedidos para llevar.")));
    } finally {
      setTakeawayBusy(false);
    }
  }

  const catalogues = useQuery({ queryKey: catalogueKeys.all(businessId), queryFn: () => listCatalogues(businessId), enabled: Boolean(businessId) });
  const published = (catalogues.data?.catalogues ?? []).filter((catalogue) => catalogue.is_published && catalogue.public_slug);
  const publications = useQueries({
    queries: published.map((catalogue) => ({
      queryKey: ['publication', businessId, catalogue.id] as const,
      queryFn: () => api.get<{ publication: { is_published: boolean; public_url?: string | null } }>(`businesses/${businessId}/catalogues/${catalogue.id}/publication`),
    })),
  });
  const links = published.map((catalogue, index) => {
    const base = publications[index]?.data?.publication.public_url;
    return { id: catalogue.id, name: catalogue.name, url: base ? `${base.replace(/\/$/, '')}/para-llevar` : null };
  });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <ScreenHeader title={t("Para llevar y a domicilio")} subtitle={t("Tus clientes piden desde el enlace del menú, sin QR de mesa, y pagan al recoger o al recibir, en efectivo o con terminal.")} />

      {locked ? (
        <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 8 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Pedidos, mesas y caja vienen con Pro")}</Text>
          <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/paywall', params: { plan: 'pro' } })} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
        </View>
      ) : null}

      <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Recibir pedidos para llevar")}</Text>
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{ordering?.enabled ? t("Llegan a Pedidos junto con los de las mesas.") : t("Los pedidos están en pausa: tampoco llegarán los para llevar.")}</Text>
          </View>
          <EniuSwitch value={takeaway} disabled={takeawayBusy || (locked && !takeaway)} onValueChange={toggleTakeaway} accessibilityLabel={t("Recibir pedidos para llevar")} />
        </View>
        <Feedback message={takeawayError} />
      </View>

      <Text accessibilityRole="header" style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', paddingHorizontal: 4 }}>{t("A domicilio")}</Text>
      {businessId ? <DeliveryForm businessId={businessId} locked={locked} onSaved={refresh} /> : null}

      <Text accessibilityRole="header" style={{ color: theme.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', paddingHorizontal: 4 }}>{t("Enlace para compartir")}</Text>
      {catalogues.isLoading ? <LoadingState /> : links.length ? links.map((link) => (
        <View key={link.id} style={{ ...cardStyle(theme, 20), padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: 8 }}>
            {link.url ? <QRCode value={link.url} size={84} color="#111111" backgroundColor="#FFFFFF" /> : <View style={{ width: 84, height: 84 }} />}
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{link.name}</Text>
            {link.url ? <Text selectable numberOfLines={2} style={{ color: theme.muted, fontSize: 12 }}>{link.url}</Text> : null}
            {link.url ? (
              <Pressable accessibilityRole="button" onPress={() => Share.share({ title: link.name, message: link.url!, url: link.url! })} style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.border, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>{t("Compartir enlace")}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )) : <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Publica un menú para tener su enlace de pedidos para llevar.")}</Text>}
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{t("Tu menú público también muestra un botón para pedir mientras alguno de los dos esté activo.")}</Text>
    </ScrollView>
  );
}

function DeliveryForm({ businessId, locked, onSaved }: { businessId: string; locked: boolean; onSaved: () => Promise<void> }) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const query = useQuery({ queryKey: ['delivery', businessId], queryFn: () => api.get<{ delivery: DeliverySettings }>(`businesses/${businessId}/delivery`) });
  const [form, setForm] = useState<{ enabled: boolean; fee: string; minOrder: string; zones: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const data = query.data?.delivery;
    if (!data || form) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se llena una vez con lo que guardó el negocio
    setForm({ enabled: data.enabled, fee: data.fee && data.fee !== '0.00' ? data.fee : '', minOrder: data.min_order ?? '', zones: data.zones.join('\n') });
  }, [form, query.data]);

  const zones = useMemo(() => (form?.zones ?? '').split('\n').map((zone) => zone.trim()).filter(Boolean), [form?.zones]);
  if (!form) return query.isError ? <Feedback message={t("No pudimos cargar la entrega a domicilio.")} /> : <LoadingState />;

  const feeCents = form.fee.trim() === '' ? 0 : parseCents(form.fee);
  const minCents = form.minOrder.trim() === '' ? null : parseCents(form.minOrder);
  const update = (patch: Partial<NonNullable<typeof form>>) => { setForm({ ...form, ...patch }); setSaved(false); setError(''); };

  async function save() {
    if (feeCents === null || (form!.minOrder.trim() !== '' && minCents === null)) {
      setError(t("Revisa los importes: por ejemplo 35 o 35.50."));
      return;
    }
    if (form!.enabled && !zones.length) {
      setError(t("Agrega al menos una colonia para entregar a domicilio."));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.patch(`businesses/${businessId}/delivery`, {
        enabled: form!.enabled,
        fee: centsToAmount(feeCents),
        min_order: minCents === null ? null : centsToAmount(minCents),
        zones,
      });
      setSaved(true);
      await onSaved();
    } catch (requestError) {
      setError(errorMessage(requestError, t("No pudimos guardar la entrega a domicilio.")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{t("Entregar a domicilio")}</Text>
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{t("Con tus repartidores. El cliente paga al recibir, en efectivo o con terminal.")}</Text>
        </View>
        <EniuSwitch value={form.enabled} disabled={locked && !form.enabled} onValueChange={(enabled) => update({ enabled })} accessibilityLabel={t("Entregar a domicilio")} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        <View style={{ flex: 1 }}><AmountInput label={t("Costo de envío")} value={form.fee} onChangeText={(fee) => update({ fee })} placeholder="0.00" invalid={feeCents === null} /></View>
        <View style={{ flex: 1 }}><AmountInput label={t("Pedido mínimo (opcional)")} value={form.minOrder} onChangeText={(minOrder) => update({ minOrder })} placeholder={t("Sin mínimo")} invalid={form.minOrder.trim() !== '' && minCents === null} /></View>
      </View>
      <Text style={{ color: theme.muted, fontSize: 12, marginTop: -6 }}>{t("El mismo costo para todas las colonias. El mínimo no cuenta el envío.")}</Text>
      <View style={{ gap: 6 }}>
        <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '700' }}>{t("Colonias a las que entregas")}</Text>
        <TextInput
          accessibilityLabel={t("Colonias a las que entregas")}
          value={form.zones}
          onChangeText={(value) => update({ zones: value })}
          multiline
          placeholder={t("Una por renglón, por ejemplo:\nRoma Norte\nCondesa")}
          placeholderTextColor={theme.muted}
          style={{ minHeight: 110, borderRadius: 13, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.field, color: theme.text, padding: 12, fontSize: 15, textAlignVertical: 'top' }}
        />
        <Text style={{ color: theme.muted, fontSize: 12 }}>{zones.length === 1 ? t("1 colonia. El cliente elige la suya de esta lista.") : t("{{count}} colonias. El cliente elige la suya de esta lista.", { count: zones.length })}</Text>
      </View>
      <Feedback message={error} />
      <Feedback message={saved ? t("Guardado.") : ''} tone="success" />
      <Button onPress={save} loading={busy}>{t("Guardar entrega a domicilio")}</Button>
    </View>
  );
}
