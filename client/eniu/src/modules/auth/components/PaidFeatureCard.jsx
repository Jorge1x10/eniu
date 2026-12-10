import { Lock } from "lucide-react";

import PlanBadge from "./PlanBadge";

/**
 * Lo gratis es el menú: pedidos, mesas, caja y sus estadísticas son de Pro.
 * Esta tarjeta ocupa el lugar de la función en las pantallas que la ofrecen.
 */
export default function PaidFeatureCard({ title, description, plan = "pro", className = "" }) {
  return (
    <div className={`rounded-3xl border border-dashed border-eniu-warm bg-eniu-surface px-6 py-10 text-center text-eniu-text ${className}`}>
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-eniu-yellow text-eniu-ink">
        <Lock size={24} aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-xl font-black">{title}</h2>
      {description && <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-eniu-muted">{description}</p>}
      <div className="mt-5 flex justify-center"><PlanBadge plan={plan} /></div>
    </div>
  );
}
