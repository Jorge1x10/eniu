import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import { disablePush, dismissPushOffer, enablePush, getPushPreference, pushSupported, type PushPreference } from './push';

/**
 * El interruptor de "Avisos de pedidos": la preferencia guardada y las
 * acciones para cambiarla. Si el sistema niega el permiso, explica cómo
 * darlo desde los ajustes del teléfono (la app ya no puede volver a pedirlo).
 */
export function usePushToggle() {
  const { t } = useTranslation();
  const supported = pushSupported();
  const [preference, setPreference] = useState<PushPreference | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (supported) getPushPreference().then(setPreference);
  }, [supported]);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      const result = await enablePush();
      if (result === 'enabled') setPreference('on');
      else if (result === 'denied') {
        Alert.alert(
          t("Los avisos están bloqueados"),
          t("Actívalos para Eniu en los ajustes del teléfono y vuelve a intentarlo."),
          [{ text: t("Ahora no"), style: 'cancel' }, { text: t("Abrir ajustes"), onPress: () => Linking.openSettings() }],
        );
      }
    } catch {
      Alert.alert(t("No pudimos activar los avisos"), t("Revisa tu conexión e inténtalo de nuevo."));
    } finally {
      setBusy(false);
    }
  }, [t]);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      await disablePush();
      setPreference('off');
    } finally {
      setBusy(false);
    }
  }, []);

  const dismiss = useCallback(async () => {
    await dismissPushOffer();
    setPreference('off');
  }, []);

  return { supported, preference, busy, enable, disable, dismiss };
}
