import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useTranslation } from 'react-i18next';

import { TableFormSheet } from '@/components/tables/table-form-sheet';
import { TableSheet } from '@/components/tables/table-sheet';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { ChevronRightIcon } from '@/components/ui/icons';
import { LoadingState } from '@/components/ui/screen-state';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { catalogueKeys, listCatalogues } from '@/features/catalogues/catalogue-api';
import { tableKeys, tablesApi, tableTitle, type TableFields } from '@/features/tables/tables-api';
import { errorMessage } from '@/lib/api-errors';
import type { DiningTable } from '@/types/models';

/**
 * Mesas y QR desde el teléfono: cada mesa tiene su propio QR, y el primer
 * pedido de una mesa abre su cuenta. Se crean una por una o en rango, se ve
 * el QR en grande, se comparte su enlace, se editan, se les cambia el QR o
 * se borran. Imprimir todos en una hoja sigue en el panel web.
 */
export default function TablesScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const queryClient = useQueryClient();
  const { limits } = usePlan();
  const { selectedBusiness } = useBusiness();
  const businessId = selectedBusiness?.id ?? '';
  const api = useMemo(() => tablesApi(businessId), [businessId]);
  // Mesas y QR son de pago. Sin plan se ven, se comparten y se borran las que
  // ya había (una suscripción que venció), pero no se crean ni se editan.
  const locked = !limits.allow_orders;

  const tablesQuery = useQuery({ queryKey: tableKeys.all(businessId), queryFn: api.list, enabled: Boolean(businessId) });
  const cataloguesQuery = useQuery({ queryKey: catalogueKeys.all(businessId), queryFn: () => listCatalogues(businessId), enabled: Boolean(businessId) });
  const tables = useMemo(() => [...(tablesQuery.data?.tables ?? [])].sort((a, b) => a.number - b.number), [tablesQuery.data]);
  const catalogues = cataloguesQuery.data?.catalogues ?? [];
  const menuName = (id: string) => catalogues.find((catalogue) => catalogue.id === id)?.name ?? '';

  const [form, setForm] = useState<{ table: DiningTable | null } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const open = openId ? tables.find((table) => table.id === openId) ?? null : null;
  const suggestedNumber = tables.length ? Math.max(...tables.map((table) => table.number)) + 1 : 1;

  const refresh = () => queryClient.invalidateQueries({ queryKey: tableKeys.all(businessId) });
  const create = useMutation({ mutationFn: (data: TableFields) => api.create(data) });
  const update = useMutation({ mutationFn: ({ id, data }: { id: string; data: Partial<TableFields> }) => api.update(id, data), onSuccess: refresh });

  function saved({ created, skipped, keepOpen }: { created: number; skipped: number[]; keepOpen?: boolean }) {
    const wasEditing = Boolean(form?.table);
    if (!keepOpen) setForm(null);
    refresh();
    if (wasEditing && !created) setNotice(t("La mesa se actualizó."));
    else if (skipped.length) {
      const numbers = skipped.join(', ');
      setNotice(created === 0
        ? t("No se creó ninguna mesa: ya existían {{numbers}}.", { numbers })
        : created === 1
          ? t("Se creó 1 mesa. Ya existían: {{numbers}}.", { numbers })
          : t("Se crearon {{count}} mesas. Ya existían: {{numbers}}.", { count: created, numbers }));
    }
    else setNotice(created === 1 ? t("La mesa se creó.") : t("Se crearon {{count}} mesas.", { count: created }));
  }

  const loading = tablesQuery.isLoading || cataloguesQuery.isLoading;
  const loadError = tablesQuery.error ? errorMessage(tablesQuery.error, t("No pudimos cargar las mesas. Intenta nuevamente.")) : '';
  const canCreate = !locked && catalogues.length > 0;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}
      refreshControl={<RefreshControl refreshing={tablesQuery.isRefetching} onRefresh={refresh} />}
    >
      <ScreenHeader
        title={t("Mesas")}
        subtitle={t("Cada mesa tiene su propio QR. El primer pedido de una mesa abre su cuenta.")}
        actionLabel={canCreate && tables.length ? t("Agregar") : undefined}
        onAction={() => setForm({ table: null })}
      />
      <Feedback message={notice} tone="success" />
      <Feedback message={loadError} />

      {loading ? <LoadingState label={t("Cargando mesas")} /> : locked && !tables.length ? (
        <View style={{ ...cardStyle(theme, 20), padding: 18, gap: 10 }}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '900' }}>{t("Las mesas vienen con Pro")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Cada mesa tiene su QR para que tus clientes pidan desde su celular; los pedidos llegan a Pedidos y se cobran en la Caja.")}</Text>
          <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/paywall', params: { plan: 'pro' } })} hitSlop={10}><Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Ver planes")}</Text></Pressable>
        </View>
      ) : !catalogues.length && !tables.length ? (
        <EmptyState title={t("Primero crea un menú")} description={t("El QR de cada mesa abre uno de tus menús.")} action={<Button onPress={() => router.push('/(tabs)/(menus)')}>{t("Ir a mis menús")}</Button>} />
      ) : !tables.length ? (
        <EmptyState title={t("Todavía no tienes mesas")} description={t("Agrega tus mesas para imprimir su QR. Puedes crear varias a la vez.")} action={<Button onPress={() => setForm({ table: null })}>{t("Agregar mesas")}</Button>} />
      ) : (
        <View style={{ ...cardStyle(theme, 20), overflow: 'hidden' }}>
          {tables.map((table, index) => (
            <Pressable
              key={table.id}
              accessibilityRole="button"
              accessibilityHint={t("Ver el QR y las opciones de la mesa")}
              onPress={() => { setNotice(''); setOpenId(table.id); }}
              style={({ pressed }) => ({ minHeight: 72, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: index ? 1 : 0, borderTopColor: theme.border, opacity: pressed ? 0.7 : table.is_active ? 1 : 0.6 })}
            >
              <View style={{ backgroundColor: '#FFFFFF', borderRadius: 8, padding: 4 }}>
                {table.qr_url ? <QRCode value={table.qr_url} size={44} color="#111111" backgroundColor="#FFFFFF" /> : <View style={{ width: 44, height: 44 }} />}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{tableTitle(table, t)}</Text>
                <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>
                  {!table.is_active ? t("Inactiva") : !table.qr_url ? t("Menú sin publicar") : menuName(table.catalogue_id)}
                </Text>
              </View>
              <ChevronRightIcon color={theme.muted} size={12} />
            </Pressable>
          ))}
        </View>
      )}

      {open ? (
        <TableSheet
          key={open.id}
          table={open}
          menuName={menuName(open.catalogue_id)}
          locked={locked}
          onEdit={() => { setOpenId(null); setForm({ table: open }); }}
          onRegenerate={async () => { await api.regenerateQr(open.id); await refresh(); }}
          onDelete={async () => { await api.remove(open.id); await refresh(); setNotice(t("La mesa se eliminó.")); }}
          onClose={() => setOpenId(null)}
        />
      ) : null}
      {form ? (
        <TableFormSheet
          table={form.table}
          catalogues={catalogues}
          suggestedNumber={suggestedNumber}
          onCreate={(data) => create.mutateAsync(data)}
          onUpdate={(id, data) => update.mutateAsync({ id, data })}
          onSaved={saved}
          onClose={() => setForm(null)}
        />
      ) : null}
    </ScrollView>
  );
}

function EmptyState({ title, description, action }: { title: string; description: string; action: React.ReactNode }) {
  const theme = useEniuTheme();
  return (
    <View style={{ borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.border, padding: 24, alignItems: 'center', gap: 10 }}>
      <Text style={{ color: theme.text, fontSize: 18, fontWeight: '900', textAlign: 'center' }}>{title}</Text>
      <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 21, textAlign: 'center' }}>{description}</Text>
      <View style={{ alignSelf: 'stretch', marginTop: 6 }}>{action}</View>
    </View>
  );
}
