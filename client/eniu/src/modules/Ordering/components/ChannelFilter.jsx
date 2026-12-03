import { useTranslation } from "react-i18next";

/**
 * Mesas, para llevar o a domicilio. Cada opción dice cuántas cuentas tiene
 * abiertas y marca en amarillo las que tienen pedidos por aceptar, para que
 * filtrar no esconda un pedido nuevo de otro canal.
 */
export default function ChannelFilter({ options, value, onChange }) {
  const { t } = useTranslation();
  if (!options.length) return null;
  return (
    <div role="group" aria-label={t("Filtrar por tipo de pedido")} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.key)}
            className={`relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-bold ${
              active
                ? "border-eniu-text bg-eniu-text text-eniu-bg"
                : "border-eniu-warm bg-eniu-surface text-eniu-text hover:bg-eniu-surface-alt"
            }`}
          >
            {t(option.label)}
            <span className={`tabular-nums ${active ? "opacity-80" : "text-eniu-muted"}`}>{option.count}</span>
            {option.pending && option.key !== "all" && (
              <>
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-eniu-yellow ring-2 ring-eniu-ink/20" />
                <span className="sr-only">{t("con pedidos por aceptar")}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
