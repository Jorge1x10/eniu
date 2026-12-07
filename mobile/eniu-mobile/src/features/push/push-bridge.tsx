import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { useBusiness } from '@/features/business/business-context';
import { useOrders } from '@/features/orders/orders-context';

import { pushSupported, syncPush } from './push';

type PushData = { type?: string; business_id?: string; order_id?: string; catalogue_id?: string };

/**
 * Vive dentro de las pestañas, con sesión: vuelve a registrar el teléfono al
 * abrir la app y, al tocar un aviso, abre lo que anuncia en el negocio que lo
 * mandó (la cuenta puede tener varios): un pedido nuevo abre Pedidos; uno
 * listo, su comanda, y una meta de vistas, Analíticas.
 */
export function PushBridge() {
  const { available, refresh } = useOrders();
  const { businesses, selectedBusiness, selectBusiness } = useBusiness();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (available && pushSupported()) syncPush();
  }, [available]);

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const data = response.notification.request.content.data as PushData | undefined;
    if (!data?.type || !['new_order', 'order_ready', 'views_milestone'].includes(data.type)) return;
    Notifications.clearLastNotificationResponse();
    if (data.business_id && data.business_id !== selectedBusiness?.id && businesses.some((business) => business.id === data.business_id)) {
      selectBusiness(data.business_id);
    }
    if (data.type === 'views_milestone') {
      router.navigate('/(tabs)/(analytics)');
      return;
    }
    if (data.type === 'order_ready' && data.order_id) {
      router.navigate('/(tabs)/(orders)');
      router.push({ pathname: '/(tabs)/(orders)/comanda/[orderId]', params: { orderId: data.order_id } });
    } else {
      router.navigate('/(tabs)/(orders)');
    }
    refresh();
  }, [businesses, refresh, response, selectBusiness, selectedBusiness?.id]);

  return null;
}
