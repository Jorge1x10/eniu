import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { EniuSwitch } from '@/components/ui/eniu-switch';
import { Feedback } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { SegmentedControl } from '@/components/ui/segmented';
import { SheetModal } from '@/components/ui/sheet-modal';
import { useEniuTheme } from '@/constants/eniu-theme';
import { MAX_BULK_TABLES, parseTableNumber, type TableFields } from '@/features/tables/tables-api';
import { errorCode, errorMessage } from '@/lib/api-errors';
import type { Catalogue, DiningTable } from '@/types/models';

type Mode = 'single' | 'range';

/**
 * Alta y edición de mesas. Al crear se puede dar de alta una sola o un rango
 * ("de la 1 a la 12"), que es como un restaurante las tiene en realidad. El
 * rango se crea una por una y al final se dice cuáles ya existían.
 */
export function TableFormSheet({ table, catalogues, suggestedNumber, onCreate, onUpdate, onSaved, onClose }: {
  table: DiningTable | null;
  catalogues: Catalogue[];
  suggestedNumber: number;
  onCreate: (data: TableFields) => Promise<unknown>;
  onUpdate: (tableId: string, data: Partial<TableFields>) => Promise<unknown>;
  onSaved: (result: { created: number; skipped: number[]; keepOpen?: boolean }) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const editing = Boolean(table);
  const [mode, setMode] = useState<Mode>('single');
  const [number, setNumber] = useState(String(table?.number ?? suggestedNumber));
  const [from, setFrom] = useState(String(suggestedNumber));
  const [to, setTo] = useState(String(suggestedNumber + 9));
  const [name, setName] = useState(table?.name ?? '');
  const [catalogueId, setCatalogueId] = useState(table?.catalogue_id ?? catalogues[0]?.id ?? '');
  const [active, setActive] = useState(table?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    if (!catalogueId) {
      setError(t("Elige qué menú abre el QR de la mesa."));
      return;
    }
    if (editing || mode === 'single') {
      const parsed = parseTableNumber(number);
      if (!parsed) {
        setError(t("El número de mesa debe ser de 1 a 9999."));
        return;
      }
      const data: TableFields = { number: parsed, name: name.trim() || null, catalogue_id: catalogueId };
      if (editing) data.is_active = active;
      setBusy(true);
      try {
        if (table) await onUpdate(table.id, data);
        else await onCreate(data);
        onSaved({ created: editing ? 0 : 1, skipped: [] });
      } catch (requestError) {
        setError(errorMessage(requestError, t("No pudimos guardar la mesa.")));
      } finally {
        setBusy(false);
      }
      return;
    }

    const first = parseTableNumber(from);
    const last = parseTableNumber(to);
    if (!first || !last || last < first) {
      setError(t("Revisa el rango: la primera mesa no puede ser mayor que la última."));
      return;
    }
    if (last - first + 1 > MAX_BULK_TABLES) {
      setError(t("Puedes crear hasta {{limit}} mesas a la vez.", { limit: MAX_BULK_TABLES }));
      return;
    }
    setBusy(true);
    let created = 0;
    const skipped: number[] = [];
    for (let current = first; current <= last; current += 1) {
      try {
        await onCreate({ number: current, catalogue_id: catalogueId });
        created += 1;
      } catch (requestError) {
        if (errorCode(requestError) === 'duplicate_number') {
          skipped.push(current);
          continue;
        }
        setBusy(false);
        setError(errorMessage(requestError, t("No pudimos crear la mesa {{number}}.", { number: current })));
        if (created) onSaved({ created, skipped, keepOpen: true });
        return;
      }
    }
    setBusy(false);
    onSaved({ created, skipped });
  }

  return (
    <SheetModal visible title={editing ? t("Editar mesa {{number}}", { number: table?.number }) : t("Agregar mesas")} onClose={onClose} busy={busy}>
      {!editing ? (
        <SegmentedControl<Mode>
          accessibilityLabel={t("Cuántas mesas")}
          options={[{ key: 'single', label: t("Una mesa") }, { key: 'range', label: t("Varias mesas") }]}
          value={mode}
          onChange={setMode}
        />
      ) : null}

      {editing || mode === 'single' ? (
        <>
          <FormField label={t("Número de mesa")} accessibilityLabel={t("Número de mesa")} value={number} onChangeText={setNumber} keyboardType="number-pad" inputMode="numeric" maxLength={4} />
          <FormField label={t("Nombre (opcional)")} accessibilityLabel={t("Nombre (opcional)")} value={name} onChangeText={setName} maxLength={40} placeholder={t("Ej. Terraza")} />
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><FormField label={t("Desde la mesa")} accessibilityLabel={t("Desde la mesa")} value={from} onChangeText={setFrom} keyboardType="number-pad" inputMode="numeric" maxLength={4} /></View>
          <View style={{ flex: 1 }}><FormField label={t("Hasta la mesa")} accessibilityLabel={t("Hasta la mesa")} value={to} onChangeText={setTo} keyboardType="number-pad" inputMode="numeric" maxLength={4} /></View>
        </View>
      )}

      <View style={{ gap: 8 }}>
        <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>{t("Menú que abre el QR")}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={t("Menú que abre el QR")} style={{ gap: 8 }}>
          {catalogues.map((catalogue) => {
            const selected = catalogue.id === catalogueId;
            return (
              <Pressable
                key={catalogue.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => setCatalogueId(catalogue.id)}
                style={({ pressed }) => ({
                  minHeight: 48, paddingHorizontal: 14, borderRadius: 13, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 10,
                  borderWidth: 1.5, borderColor: selected ? theme.text : theme.border, backgroundColor: theme.field, opacity: pressed ? 0.75 : 1,
                })}
              >
                <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: selected ? theme.text : theme.muted, alignItems: 'center', justifyContent: 'center' }}>
                  {selected ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.text }} /> : null}
                </View>
                <Text style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: '700' }}>{catalogue.name}</Text>
                {!catalogue.is_published ? <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '700' }}>{t("Sin publicar")}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {editing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
          <Text style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Mesa activa (su QR funciona)")}</Text>
          <EniuSwitch value={active} onValueChange={setActive} accessibilityLabel={t("Mesa activa (su QR funciona)")} />
        </View>
      ) : null}

      <Feedback message={error} />
      <Button onPress={save} loading={busy} size="lg">
        {editing ? t("Guardar cambios") : mode === 'range' ? t("Crear mesas") : t("Crear mesa")}
      </Button>
    </SheetModal>
  );
}
