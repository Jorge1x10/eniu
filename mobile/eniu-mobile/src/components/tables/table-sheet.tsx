import { useState } from 'react';
import { Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { SheetModal } from '@/components/ui/sheet-modal';
import { useEniuTheme } from '@/constants/eniu-theme';
import { tableTitle } from '@/features/tables/tables-api';
import { errorMessage } from '@/lib/api-errors';
import { confirmAction } from '@/lib/confirm';
import type { DiningTable } from '@/types/models';

/**
 * Una mesa: su QR en grande para escanearlo o hacerle captura, compartir el
 * enlace, editarla, cambiar el QR (el impreso deja de funcionar) o borrarla.
 * Sin plan de pago sólo se ve, se comparte y se borra.
 */
export function TableSheet({ table, menuName, locked, onEdit, onRegenerate, onDelete, onClose }: {
  table: DiningTable;
  menuName: string;
  locked: boolean;
  onEdit: () => void;
  onRegenerate: () => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const title = tableTitle(table, t);

  async function run(action: () => Promise<unknown>, fallback: string, done?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      if (done) setNotice(done);
    } catch (requestError) {
      setError(errorMessage(requestError, fallback));
    } finally {
      setBusy(false);
    }
  }

  function regenerate() {
    confirmAction({
      title: t("¿Cambiar el QR de {{table}}?", { table: title }),
      message: t("El QR impreso dejará de funcionar y tendrás que imprimir el nuevo. Úsalo si el QR de esta mesa se compartió fuera del local."),
      confirmLabel: t("Cambiar QR"),
      onConfirm: () => run(onRegenerate, t("No pudimos cambiar el QR."), t("El QR de la mesa cambió. Imprime el nuevo.")),
    });
  }

  function remove() {
    confirmAction({
      title: t("¿Eliminar {{table}}?", { table: title }),
      message: t("Su QR dejará de funcionar. Esta acción no se puede deshacer."),
      confirmLabel: t("Eliminar mesa"),
      onConfirm: () => run(async () => { await onDelete(); onClose(); }, t("No pudimos eliminar la mesa.")),
    });
  }

  return (
    <SheetModal visible title={title} onClose={onClose} busy={busy}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text style={{ color: theme.muted, fontSize: 14 }}>{t("Abre el menú {{name}}", { name: menuName })}</Text>
        {!table.is_active ? <Text style={{ color: theme.danger, fontSize: 14, fontWeight: '800' }}>{t("Inactiva: su QR no funciona")}</Text> : null}
      </View>

      {table.qr_url ? (
        <View style={{ alignItems: 'center', gap: 10 }}>
          {/* Blanco y negro en los dos modos: es lo que mejor escanea una cámara. */}
          <View accessible accessibilityRole="image" accessibilityLabel={t("QR de {{table}}", { table: title })} style={{ backgroundColor: '#FFFFFF', borderRadius: 18, borderCurve: 'continuous', padding: 18 }}>
            <QRCode value={table.qr_url} size={220} color="#111111" backgroundColor="#FFFFFF" />
          </View>
          <Text selectable numberOfLines={2} style={{ color: theme.muted, fontSize: 12, textAlign: 'center' }}>{table.qr_url}</Text>
        </View>
      ) : (
        <View style={{ borderRadius: 16, padding: 14, backgroundColor: theme.sand }}>
          <Text style={{ color: theme.onYellow, fontSize: 14, fontWeight: '700', lineHeight: 20 }}>{t("Publica su menú para que el QR funcione.")}</Text>
        </View>
      )}

      <Feedback message={error} />
      <Feedback message={notice} tone="success" />

      {table.qr_url ? (
        <Button onPress={() => Share.share({ title, message: table.qr_url!, url: table.qr_url! })}>{t("Compartir enlace del QR")}</Button>
      ) : null}
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>{t("Para imprimir todos los QR en una hoja, usa Mesas en el panel web.")}</Text>

      {!locked ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button variant="secondary" onPress={onEdit} disabled={busy} style={{ flex: 1 }}>{t("Editar")}</Button>
          <Button variant="secondary" onPress={regenerate} disabled={busy} style={{ flex: 1 }}>{t("Cambiar QR")}</Button>
        </View>
      ) : null}
      <Button variant="danger" onPress={remove} disabled={busy}>{t("Eliminar mesa")}</Button>
    </SheetModal>
  );
}
