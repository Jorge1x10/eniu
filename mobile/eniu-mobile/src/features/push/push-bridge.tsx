import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { useBusiness } from '@/features/business/business-context';
import { useOrders } from '@/features/orders/orders-context';

import { pushSupported, syncPush } from './push';

/**
 * Vive dentro de las pestañas, con sesión: vuelve a registrar el teléfono al
 * abrir la app y, al tocar un aviso de pedido nuevo, abre Pedidos en el
 * negocio del pedido (la cuenta puede tener varios).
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
    const data = response.notification.request.content.data as { type?: string; business_id?: string } | undefined;
    if (data?.type !== 'new_order') return;
    Notifications.clearLastNotificationResponse();
    if (data.business_id && data.business_id !== selectedBusiness?.id && businesses.some((business) => business.id === data.business_id)) {
      selectBusiness(data.business_id);
    }
    router.navigate('/(tabs)/(orders)');
    refresh();
  }, [businesses, refresh, response, selectBusiness, selectedBusiness?.id]);

  return null;
}
