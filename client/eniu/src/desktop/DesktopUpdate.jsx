import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { isDesktop } from "./desktop";
import { checkForUpdate } from "./updates";

/** Cada cuánto vuelve a preguntar con el programa abierto todo el día. */
export const UPDATE_CHECK_MS = 6 * 60 * 60 * 1000;

/**
 * Aviso de versión nueva del programa de escritorio. Nunca se instala solo:
 * reiniciar a media hora de la comida dejaría de imprimir comandas, así que
 * quien está en el mostrador elige el momento.
 */
export default function DesktopUpdate() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState(null);
  const [dismissed, setDismissed] = useState(null);
  const [progress, setProgress] = useState(null);
  const [installing, setInstalling] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isDesktop()) return undefined;
    let active = true;
    const look = () => checkForUpdate().then((found) => { if (active && found) setUpdate(found); });
    look();
    const timer = window.setInterval(look, UPDATE_CHECK_MS);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  if (!update || dismissed === update.version) return null;

  async function install() {
    setInstalling(true);
    setFailed(false);
    try {
      await update.install(setProgress);
    } catch {
      setFailed(true);
      setInstalling(false);
      setProgress(null);
    }
  }

  return (
    <section
      aria-labelledby="desktop-update-title"
      className="fixed bottom-4 left-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-eniu-surface p-4 text-eniu-text shadow-[0_12px_32px_rgba(17,17,17,0.18)]"
    >
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-eniu-yellow text-eniu-ink">
          <Download size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="desktop-update-title" className="font-black">{t("Hay una versión nueva de Eniu")}</h2>
          <p className="mt-0.5 text-sm text-eniu-muted">
            {installing
              ? (progress === null ? t("Descargando…") : t("Descargando… {{percent}}%", { percent: Math.round(progress * 100) }))
              : t("Versión {{version}}. Tarda un minuto y el programa se reinicia: hazlo cuando no haya pedidos en curso.", { version: update.version })}
          </p>
          {failed && <p role="alert" className="mt-1 text-sm font-semibold text-eniu-danger">{t("No se pudo actualizar. Revisa el internet e inténtalo otra vez.")}</p>}
        </div>
        {!installing && (
          <button type="button" onClick={() => setDismissed(update.version)} aria-label={t("Más tarde")} className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-eniu-surface-alt">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {installing && progress !== null && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-eniu-surface-alt" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label={t("Descarga de la actualización")}>
          <div className="h-full bg-eniu-success" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {!installing && (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={install} className="min-h-11 flex-1 cursor-pointer rounded-xl bg-eniu-hero px-3 font-extrabold text-eniu-cream hover:bg-eniu-hero-hover">
            {t("Actualizar y reiniciar")}
          </button>
          <button type="button" onClick={() => setDismissed(update.version)} className="min-h-11 cursor-pointer rounded-xl border border-eniu-warm px-3 font-bold hover:bg-eniu-surface-alt">
            {t("Más tarde")}
          </button>
        </div>
      )}
    </section>
  );
}
