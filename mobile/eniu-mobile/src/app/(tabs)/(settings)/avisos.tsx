import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EniuSwitch } from '@/components/ui/eniu-switch';
import { Feedback } from '@/components/ui/feedback';
import { GroupedList, ListRow } from '@/components/ui/grouped-list';
import { BellIcon, ChevronLeftIcon } from '@/components/ui/icons';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
import { usePlan } from '@/features/auth/use-plan';
import { getMilestoneNotificationsEnabled, setMilestoneNotificationsEnabled } from '@/features/milestones/milestone-store';
import { getOrderSoundEnabled, setOrderSoundEnabled } from '@/features/orders/order-sound';
import { getPushKinds, setPushKind, type PushKinds } from '@/features/push/push';
import { usePushToggle } from '@/features/push/use-push';

/**
 * Avisos: si este teléfono recibe avisos con la app cerrada y de qué (pedidos
 * nuevos, pedidos listos, metas de vistas). Cada teléfono elige: la caja quiere
 * los pedidos nuevos y el mesero, los listos.
 */
export default function NotificationsScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const topPadding = useScreenTopPadding();
  const { limits } = usePlan();
  const push = usePushToggle();
  const [kinds, setKinds] = useState<PushKinds | null>(null);
  const [orderSound, setOrderSound] = useState(true);
  const [milestoneSheet, setMilestoneSheet] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => { getPushKinds().then(setKinds); }, []);
  useEffect(() => { getOrderSoundEnabled().then(setOrderSound); }, []);
  useEffect(() => { getMilestoneNotificationsEnabled().then(setMilestoneSheet); }, []);

  async function toggleKind(kind: keyof PushKinds, value: boolean) {
    setError('');
    setKinds((current) => (current ? { ...current, [kind]: value } : current));
    try {
      setKinds(await setPushKind(kind, value));
    } catch {
      setKinds((current) => (current ? { ...current, [kind]: !value } : current));
      setError(t("No pudimos guardar el cambio. Revisa tu conexión e inténtalo de nuevo."));
    }
  }

  const on = push.preference === 'on';
  const orders = Boolean(limits.allow_orders);
  const kindRows: { kind: keyof PushKinds; title: string; subtitle: string; show: boolean }[] = [
    { kind: 'orders', title: t("Pedidos nuevos"), subtitle: t("Uno por cada pedido que llega"), show: orders },
    { kind: 'ready', title: t("Pedidos listos"), subtitle: t("Cuando cocina marca un pedido como listo"), show: orders },
    { kind: 'milestones', title: t("Metas de vistas"), subtitle: t("Cuando tu menú llega a 50, 100, 500… vistas"), show: true },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding, paddingBottom: 32, gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Volver")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/(settings)'))} style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <ChevronLeftIcon color={theme.text} size={18} />
        </Pressable>
        <Text accessibilityRole="header" style={{ flex: 1, color: theme.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 }}>{t("Avisos")}</Text>
      </View>

      {push.supported ? (
        <View style={{ ...cardStyle(theme, 20), paddingVertical: 14, paddingLeft: 16, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: theme.yellow, alignItems: 'center', justifyContent: 'center' }}><BellIcon color={theme.onYellow} size={18} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Avisos en este teléfono")}</Text>
            <Text style={{ color: theme.muted, fontSize: 13 }}>{t("Llegan aunque la app esté cerrada o la pantalla bloqueada")}</Text>
          </View>
          <EniuSwitch value={on} disabled={push.busy || push.preference === undefined} onValueChange={(value) => (value ? push.enable() : push.disable())} accessibilityLabel={t("Avisos en este teléfono")} />
        </View>
      ) : (
        <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 6 }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800' }}>{t("Los avisos llegan a tu teléfono")}</Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Abre eniu en tu iPhone o Android y actívalos desde Ajustes › Avisos. Cada teléfono elige qué avisos recibe.")}</Text>
        </View>
      )}

      {push.supported && kinds ? (
        <GroupedList title={t("Qué te avisamos")} footer={on ? undefined : t("Activa los avisos para elegir cuáles recibe este teléfono.")}>
          {kindRows.filter((row) => row.show).map((row) => (
            <ListRow
              key={row.kind}
              title={row.title}
              subtitle={row.subtitle}
              trailing={<EniuSwitch value={on && kinds[row.kind]} disabled={!on} onValueChange={(value) => toggleKind(row.kind, value)} accessibilityLabel={row.title} />}
            />
          ))}
        </GroupedList>
      ) : null}
      <Feedback message={error} />

      <GroupedList title={t("Con la app abierta")}>
        {orders ? (
          <ListRow
            title={t("Sonido de pedidos nuevos")}
            subtitle={t("Aunque el teléfono esté en silencio")}
            trailing={<EniuSwitch value={orderSound} onValueChange={(value) => { setOrderSound(value); setOrderSoundEnabled(value); }} accessibilityLabel={t("Sonido de pedidos nuevos")} />}
          />
        ) : null}
        <ListRow
          title={t("Celebrar los logros")}
          subtitle={t("Una tarjeta cuando alcanzas una meta de vistas")}
          trailing={<EniuSwitch value={milestoneSheet} onValueChange={(value) => { setMilestoneSheet(value); setMilestoneNotificationsEnabled(value); }} accessibilityLabel={t("Celebrar los logros")} />}
        />
      </GroupedList>
    </ScrollView>
  );
}
