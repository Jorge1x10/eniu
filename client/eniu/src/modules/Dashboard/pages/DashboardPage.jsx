import { useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import { useLocation } from 'react-router';

import DashboardNav from '../components/DashboardLayout'
import MotionDiv from '../hooks/MotionDiv';
import { BusinessProvider } from '../../Business/services/BusinessProvider';
import { useBusiness } from '../../Business/services/useBusiness';
import { usePlan } from '../../auth/hooks/usePlan';
import OrderNotifications from '../../Ordering/components/OrderNotifications';
import DesktopUpdate from '../../../desktop/DesktopUpdate';
import { LiveOrdersProvider, useLiveOrdersContext } from '../../Ordering/context/LiveOrdersContext';
import mobileLogo from '../../../assets/Images/eniu-logo-dark.webp';
import { useTranslation } from "react-i18next";

export default function DashboardPage() {
  return (
    <BusinessProvider>
      <BusinessLiveOrders>
        <DashboardShell />
      </BusinessLiveOrders>
    </BusinessProvider>
  )
}

// Los pedidos en vivo se consultan una sola vez para todo el panel: el
// contador de la barra lateral, Inicio y Pedidos leen la misma consulta. La
// clave la reinicia al cambiar de negocio.
function BusinessLiveOrders({ children }) {
  const { selectedBusiness } = useBusiness();
  const { limits } = usePlan();
  // Sin Pro, o con un negocio que eligió "solo menú", no hay pedidos que
  // consultar: tampoco avisos de pedidos que no se podrían atender.
  const ordersOn = Boolean(limits.allow_orders) && selectedBusiness && !selectedBusiness.menu_only;
  const businessId = ordersOn ? selectedBusiness.id : null;
  return <LiveOrdersProvider key={businessId || "none"} businessId={businessId} businessName={selectedBusiness?.name || ""}>{children}</LiveOrdersProvider>;
}

function DashboardShell() {
  const { t } = useTranslation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { pendingCount } = useLiveOrdersContext();
  const { pathname } = useLocation();

  // Los pedidos por aceptar se ven en el título de la pestaña desde cualquier
  // pantalla del panel, no sólo desde Pedidos.
  useEffect(() => {
    const base = pathname.startsWith('/dashboard/pedidos') ? `${t("Pedidos")} · Eniu` : 'Eniu';
    document.title = pendingCount ? `(${pendingCount}) ${base}` : base;
    return () => { document.title = 'Eniu'; };
  }, [pendingCount, pathname, t]);

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-eniu-bg lg:flex-row">
      <header className="flex h-14 shrink-0 items-center justify-between bg-eniu-ink px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          aria-label={t("Abrir menú")}
          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-eniu-cream hover:bg-eniu-ink-soft"
        >
          <Menu size={22} aria-hidden="true" />
        </button>
        <img src={mobileLogo} alt="ENIU" className="h-8" />
        <span className="w-11" aria-hidden="true" />
      </header>

      <DashboardNav isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      <main className="h-full min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 lg:p-8">
        <MotionDiv />
      </main>

      <OrderNotifications />
      <DesktopUpdate />
    </div>
  )
}
