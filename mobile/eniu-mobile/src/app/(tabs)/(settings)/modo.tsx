import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ScreenHeader } from '@/components/screen-header';
import { Feedback } from '@/components/ui/feedback';
import { BookIcon, CheckIcon, ReceiptIcon } from '@/components/ui/icons';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { useOrders } from '@/features/orders/orders-context';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-errors';
import { confirmAction } from '@/lib/confirm';
import type { Business } from '@/types/models';

type Mode = 'menu' | 'orders';

/**
 * Cómo usa Eniu el negocio: sólo como menú o con pedidos. Es una elección del
 * negocio, no una pausa: con "Solo menú" el menú público deja de ofrecer
 * pedir y la app esconde Pedidos, Mesas y Caja. Sin Pro sólo hay menú, y la
 * segunda opción lleva a contratarlo.
 */
export default function ModeScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { limits } = usePlan();
  const { selectedBusiness, updateBusiness } = useBusiness();
  const { accounts } = useOrders();
  const [saving, setSaving] = useState<Mode | null>(null);
  const [error, setError] = useState('');

  const planHasOrders = Boolean(limits.allow_orders);
  const current: Mode = planHasOrders && !selectedBusiness?.menu_only ? 'orders' : 'menu';

  async function save(mode: Mode) {
    if (!selectedBusiness) return;
    setError(''); setSaving(mode);
    try {
      const data = await api.patch<{ business: Business }>(`businesses/${selectedBusiness.id}`, { menu_only: mode === 'menu' });
      updateBusiness(data.business);
    } catch (reason) {
      setError(errorMessage(reason, t("No pudimos guardar el cambio. Revisa tu conexión e inténtalo de nuevo.")));
    } finally {
      setSaving(null);
    }
  }

  function choose(mode: Mode) {
    if (mode === current || saving) return;
    if (mode === 'orders' && !planHasOrders) {
      router.push({ pathname: '/paywall', params: { plan: 'pro' } });
      return;
    }
    if (mode === 'menu') {
      // Con cuentas abiertas, esconder Pedidos y Caja las dejaría sin cobrar.
      if (accounts.length) {
        setError(t("Primero cobra o cierra las cuentas abiertas: con Solo menú, Pedidos y Caja dejan de verse."));
        return;
      }
      confirmAction({
        title: t("¿Usar Eniu solo como menú?"),
        message: t("Tus clientes ya no podrán pedir desde la mesa, para llevar ni a domicilio. Tus mesas y ajustes se guardan por si vuelves."),
        confirmLabel: t("Solo menú"),
        onConfirm: () => save('menu'),
      });
      return;
    }
    save(mode);
  }

  const options: { mode: Mode; title: string; body: string; icon: typeof BookIcon; badge?: string }[] = [
    { mode: 'menu', title: t("Solo menú"), body: t("Tus clientes ven tu menú y tus precios desde el QR o el enlace. No piden desde el celular."), icon: BookIcon },
    {
      mode: 'orders',
      title: t("Menú y pedidos"),
      body: t("Pedidos desde la mesa, para llevar y a domicilio, con mesas y QR, comanda y caja."),
      icon: ReceiptIcon,
      badge: planHasOrders ? undefined : t("Con Pro"),
    },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <ScreenHeader title={t("Cómo usas Eniu")} subtitle={t("Puedes cambiarlo cuando quieras. No se borra nada.")} />
      <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
        {options.map(({ mode, title, body, icon: Icon, badge }) => {
          const on = mode === current;
          return (
            <Pressable
              key={mode}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, busy: saving === mode }}
              accessibilityLabel={badge ? `${title}, ${badge}` : title}
              onPress={() => choose(mode)}
              style={({ pressed }) => ({ ...cardStyle(theme, 20), padding: 16, flexDirection: 'row', gap: 14, borderWidth: 2, borderColor: on ? theme.yellow : 'transparent', opacity: pressed ? 0.8 : 1 })}
            >
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: on ? theme.yellow : theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Icon color={on ? theme.onYellow : theme.text} size={20} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{title}</Text>
                  {badge ? (
                    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.yellow }}>
                      <Text style={{ color: theme.onYellow, fontSize: 11, fontWeight: '800' }}>{badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{body}</Text>
              </View>
              <View style={{ width: 24, alignItems: 'center', paddingTop: 8 }}>
                {saving === mode ? <ActivityIndicator color={theme.text} /> : on ? <CheckIcon color={theme.text} size={16} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Feedback message={error} />
    </ScrollView>
  );
}
