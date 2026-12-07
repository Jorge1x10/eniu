import { useTranslation } from "react-i18next";

const DAY_NAMES = { mon: "el lunes", tue: "el martes", wed: "el miércoles", thu: "el jueves", fri: "el viernes", sat: "el sábado", sun: "el domingo" };

/** "Abierto · Cierra a las 23:00", "Cerrado · Abre mañana a las 09:00", etc. */
export function openStatusLabel(status, t) {
  if (!status) return null;
  if (status.is_open) return t("Abierto · Cierra a las {{time}}", { time: status.closes_at });
  if (!status.opens_at) return t("Cerrado");
  if (status.opens_in_days === 0) return t("Cerrado · Abre hoy a las {{time}}", { time: status.opens_at });
  if (status.opens_in_days === 1) return t("Cerrado · Abre mañana a las {{time}}", { time: status.opens_at });
  return t("Cerrado · Abre {{day}} a las {{time}}", { day: t(DAY_NAMES[status.opens_day] || ""), time: status.opens_at });
}

/**
 * Si el negocio está abierto ahora, según su horario (el backend lo calcula
 * en la zona horaria del negocio). Sin horario no se muestra. Es informativo:
 * no impide pedir; el negocio pausa los pedidos a mano.
 */
export default function OpenStatus({ status, palette }) {
  const { t } = useTranslation();
  const label = openStatusLabel(status, t);
  if (!label) return null;
  return (
    <p
      className="flex min-h-9 items-center justify-center gap-2 px-4 text-center text-sm font-bold"
      style={{ backgroundColor: palette?.background, color: palette?.text, fontFamily: palette?.font }}
    >
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${status.is_open ? "bg-[#16803A]" : "bg-[#C62828]"}`} />
      {label}
    </p>
  );
}
