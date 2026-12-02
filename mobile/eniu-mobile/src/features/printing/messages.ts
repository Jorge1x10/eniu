import type { TFunction } from 'i18next';

import { PrinterError } from './bluetooth';

/** Qué pasó con la impresora, dicho para quien está en el mostrador, con qué hacer. */
export function printerProblem(t: TFunction, reason: unknown) {
  const code = reason instanceof PrinterError ? reason.code : 'write';
  return {
    unavailable: t("Esta versión de la app no trae Bluetooth. Actualízala desde la tienda."),
    off: t("Prende el Bluetooth del teléfono e inténtalo de nuevo."),
    permission: t("Eniu necesita permiso de Bluetooth. Dalo en los ajustes del teléfono."),
    connect: t("No pudimos conectar con la impresora. Revisa que esté prendida y cerca."),
    'no-channel': t("Ese equipo no recibe impresiones. Elige tu impresora térmica."),
    write: t("La impresora no recibió la comanda. Revisa que esté prendida, con papel y cerca."),
  }[code];
}
