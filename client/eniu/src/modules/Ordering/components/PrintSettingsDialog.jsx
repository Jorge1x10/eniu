import { useEffect, useState } from "react";
import { Printer, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { isDesktop, listPrinters } from "../../../desktop/desktop";
import AccessibleModal from "../../Catalogue/components/AccessibleModal";
import { PAPER_WIDTHS, loadPrintSettings, savePrintSettings } from "../printing/printSettings";
import { printOrderTicket } from "../printing/printTicket";
import { KITCHEN, stationKey } from "../printing/stations";
import { useOrderingService } from "../services/orderingService";

/** Un pedido de ejemplo para la impresión de prueba. */
function sampleOrder(t, stations) {
  const now = new Date().toISOString();
  return {
    id: "prueba",
    diner_name: t("Prueba"),
    created_at: now,
    received_at: now,
    items: [
      { name: t("Café americano"), quantity: 2, notes: t("Uno sin azúcar"), is_cancelled: false, station: stations[0] ?? null },
      { name: t("Pan dulce"), quantity: 1, notes: null, is_cancelled: false, station: null },
    ],
  };
}

/**
 * Impresión de comandas en **este dispositivo**: si imprime al aceptar y en
 * qué papel. Se guarda en el navegador, no en el negocio, para que sólo el
 * equipo que tiene la impresora imprima.
 */
export default function PrintSettingsDialog({ businessId, businessName, onClose, onChange }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(loadPrintSettings);
  const { stations: listStations } = useOrderingService(businessId);
  // Las estaciones de las categorías del negocio; la cocina siempre existe.
  const [stations, setStations] = useState([]);
  // En el programa de escritorio: las impresoras instaladas, para mandar directo.
  const desktop = isDesktop();
  const [printers, setPrinters] = useState(null);
  const [testResult, setTestResult] = useState("");

  useEffect(() => {
    if (!desktop) return undefined;
    let active = true;
    listPrinters().then((list) => { if (active) setPrinters(list); }, () => { if (active) setPrinters([]); });
    return () => { active = false; };
  }, [desktop]);

  async function printTest() {
    setTestResult("");
    const result = await printOrderTicket({ order: sampleOrder(t, stations), table: { number: 1, name: null }, businessName, manual: true });
    if (settings.directPrinter && result?.includes("dialog")) {
      setTestResult(t("No se pudo imprimir directo en {{printer}}: revisa que esté prendida y con papel. Salió con el diálogo de impresión.", { printer: settings.directPrinter }));
    }
  }

  useEffect(() => {
    if (!businessId) return undefined;
    const controller = new AbortController();
    listStations({ signal: controller.signal }).then((response) => {
      if (!response.aborted && response.ok) setStations(response.data?.stations || []);
    });
    return () => controller.abort();
  }, [businessId, listStations]);

  const options = [{ key: KITCHEN, label: t("Cocina") }, ...stations.map((station) => ({ key: stationKey(station), label: station }))];
  const onlySome = Array.isArray(settings.stations);
  const chosen = new Set((settings.stations || []).map(stationKey));

  function toggleStation(key) {
    const next = new Set(chosen);
    if (next.has(key)) next.delete(key); else next.add(key);
    update({ stations: [...next] });
  }

  function update(change) {
    savePrintSettings(change);
    const next = loadPrintSettings();
    setSettings(next);
    onChange?.(next);
  }

  return (
    <AccessibleModal labelledBy="print-settings-title" describedBy="print-settings-description" onClose={onClose} maxWidth="max-w-md">
      <div className="text-eniu-text">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="print-settings-title" className="text-xl font-black">{t("Impresión de comandas")}</h2>
            <p id="print-settings-description" className="mt-1 text-sm text-eniu-muted">{t("Se guarda en este dispositivo. Actívalo sólo en el equipo que tiene la impresora conectada.")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("Cerrar")} className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl hover:bg-eniu-surface-alt">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={settings.autoPrint}
          onClick={() => update({ autoPrint: !settings.autoPrint })}
          className="mt-5 flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-eniu-warm px-4 text-left"
        >
          <span>
            <span className="block font-bold">{t("Imprimir la comanda al aceptar un pedido")}</span>
            <span className="block text-xs text-eniu-muted">{t("También cuando lo acepta otro dispositivo o la app.")}</span>
          </span>
          <span aria-hidden="true" className={`relative h-7 w-[46px] shrink-0 rounded-full ${settings.autoPrint ? "bg-eniu-success" : "bg-eniu-muted/40"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[left] ${settings.autoPrint ? "left-[20px]" : "left-0.5"}`} />
          </span>
        </button>

        {desktop && (
          <div className="mt-5">
            <label htmlFor="direct-printer" className="text-sm font-bold">{t("Impresora de este equipo")}</label>
            <select
              id="direct-printer"
              value={settings.directPrinter ?? ""}
              onChange={(event) => update({ directPrinter: event.target.value || null })}
              disabled={printers === null}
              className="mt-2 min-h-12 w-full cursor-pointer rounded-xl border-2 border-eniu-warm bg-eniu-surface px-3 font-semibold"
            >
              <option value="">{t("Preguntar con el diálogo de impresión")}</option>
              {(printers || []).map((printer) => (
                <option key={printer.name} value={printer.name}>{printer.is_default ? t("{{name}} (predeterminada)", { name: printer.name }) : printer.name}</option>
              ))}
              {settings.directPrinter && printers && !printers.some((printer) => printer.name === settings.directPrinter) && (
                <option value={settings.directPrinter}>{t("{{name}} (no encontrada)", { name: settings.directPrinter })}</option>
              )}
            </select>
            <p className="mt-1 text-xs text-eniu-muted">
              {printers === null ? t("Buscando impresoras…") : printers.length ? t("Con una impresora elegida, la comanda sale directo, sin preguntar.") : t("No hay impresoras instaladas en este equipo.")}
            </p>
          </div>
        )}

        <fieldset className="mt-5">
          <legend className="text-sm font-bold">{t("Ancho del papel")}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {PAPER_WIDTHS.map((width) => (
              <label key={width} className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 font-bold ${settings.paper === width ? "border-eniu-text" : "border-eniu-warm"}`}>
                <input type="radio" name="paper" value={width} checked={settings.paper === width} onChange={() => update({ paper: width })} className="sr-only" />
                {t("{{width}} mm", { width })}
              </label>
            ))}
          </div>
        </fieldset>

        {stations.length > 0 && (
          <fieldset className="mt-5">
            <legend className="text-sm font-bold">{t("Qué comandas imprime este equipo")}</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[{ value: false, label: t("Todas") }, { value: true, label: t("Sólo algunas estaciones") }].map((option) => (
                <label key={String(option.value)} className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 px-2 text-center text-sm font-bold ${onlySome === option.value ? "border-eniu-text" : "border-eniu-warm"}`}>
                  <input type="radio" name="station-mode" checked={onlySome === option.value} onChange={() => update({ stations: option.value ? [KITCHEN] : null })} className="sr-only" />
                  {option.label}
                </label>
              ))}
            </div>
            {onlySome ? (
              <div className="mt-3 space-y-1">
                {options.map((option) => (
                  <label key={option.key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-eniu-surface-alt">
                    <input type="checkbox" checked={chosen.has(option.key)} onChange={() => toggleStation(option.key)} className="h-5 w-5 cursor-pointer accent-eniu-text" />
                    <span className="font-semibold">{option.label}</span>
                  </label>
                ))}
                {chosen.size === 0 && <p role="status" className="px-2 text-xs font-semibold text-eniu-danger">{t("Elige al menos una estación o este equipo no imprimirá comandas.")}</p>}
              </div>
            ) : (
              <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-eniu-surface-alt">
                <input type="checkbox" checked={settings.split} onChange={() => update({ split: !settings.split })} className="h-5 w-5 cursor-pointer accent-eniu-text" />
                <span>
                  <span className="block font-semibold">{t("Una comanda por estación")}</span>
                  <span className="block text-xs text-eniu-muted">{t("Sale una para cocina y otra para cada estación, para repartirlas.")}</span>
                </span>
              </label>
            )}
          </fieldset>
        )}

        <button
          type="button"
          onClick={printTest}
          className="mt-5 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-eniu-hero font-extrabold text-eniu-cream hover:bg-eniu-hero-hover"
        >
          <Printer size={18} aria-hidden="true" /> {t("Imprimir una prueba")}
        </button>

        {testResult && <p role="alert" className="mt-3 text-sm font-semibold text-eniu-danger">{testResult}</p>}

        {desktop ? (
          <p className="mt-4 rounded-xl bg-eniu-surface-alt p-3 text-xs leading-5 text-eniu-muted">
            {t("Funciona con cualquier impresora de tickets instalada en Windows (USB, red o Bluetooth).")}
          </p>
        ) : (
          <p className="mt-4 rounded-xl bg-eniu-surface-alt p-3 text-xs leading-5 text-eniu-muted">
            {t("Para que imprima sin preguntar cada vez: elige la impresora de tickets como predeterminada y abre Chrome con la opción")}{" "}
            <code className="whitespace-nowrap font-mono font-bold text-eniu-text">--kiosk-printing</code>.{" "}
            {t("Funciona con cualquier impresora de tickets instalada en el equipo (USB o de red).")}
          </p>
        )}
      </div>
    </AccessibleModal>
  );
}
