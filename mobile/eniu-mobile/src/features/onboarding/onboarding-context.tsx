import { createContext, PropsWithChildren, use, useMemo, useState } from 'react';

import type { Business, Catalogue } from '@/types/models';

/** El primer producto que se captura en el paso 2. */
export type FirstProduct = { name: string; price: number };

type Draft = {
  businessName: string;
  /** `null` mientras no se ha decidido; `'blank'` si empieza el menú vacío. */
  firstProduct: FirstProduct | 'blank' | null;
};

type OnboardingContextValue = {
  /** Datos capturados en los pasos 1 y 2. Nada de esto existe todavía en el servidor. */
  draft: Draft;
  /** Resultado del alta, que sólo ocurre al llegar a "Tu menú ya está en línea". */
  business: Business | null;
  catalogue: Catalogue | null;
  setBusinessName: (businessName: string) => void;
  setFirstProduct: (product: FirstProduct | 'blank') => void;
  setProvisioned: (business: Business, catalogue: Catalogue) => void;
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

/**
 * El onboarding no toca la API hasta el final: los pasos sólo capturan datos.
 * Así, si alguien abandona a la mitad o toca "Omitir", no quedan negocios ni
 * menús huérfanos creados a medias.
 */
export function OnboardingProvider({ children }: PropsWithChildren) {
  const [draft, setDraft] = useState<Draft>({ businessName: '', firstProduct: null });
  const [business, setBusiness] = useState<Business | null>(null);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);

  const value = useMemo<OnboardingContextValue>(() => ({
    draft,
    business,
    catalogue,
    setBusinessName: (businessName) => setDraft((current) => ({ ...current, businessName })),
    setFirstProduct: (firstProduct) => setDraft((current) => ({ ...current, firstProduct })),
    setProvisioned: (nextBusiness, nextCatalogue) => { setBusiness(nextBusiness); setCatalogue(nextCatalogue); },
  }), [business, catalogue, draft]);

  return <OnboardingContext value={value}>{children}</OnboardingContext>;
}

export function useOnboarding() {
  const context = use(OnboardingContext);
  if (!context) throw new Error('useOnboarding debe usarse dentro de OnboardingProvider');
  return context;
}
