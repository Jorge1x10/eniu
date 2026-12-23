import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GroupedList, ListRow } from '@/components/ui/grouped-list';
import { BellIcon, BookIcon, ChevronRightIcon, ClockIcon, GlobeIcon, HelpIcon, LockIcon, MoonIcon, PrinterIcon, QrIcon, ReceiptIcon, StoreIcon } from '@/components/ui/icons';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useScreenTopPadding } from '@/constants/layout';
import { useAuth } from '@/features/auth/auth-context';
import { usePlan } from '@/features/auth/use-plan';
import { useBusiness } from '@/features/business/business-context';
import { useOrders } from '@/features/orders/orders-context';
import { usePrintSettings } from '@/features/printing/print-settings';
import { usePushToggle } from '@/features/push/use-push';
import { useLanguage } from '@/i18n/language-context';

const LANGUAGE_OPTIONS = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
] as const;

export default function SettingsScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const topPadding = useScreenTopPadding();
  const { user, logout } = useAuth();
  const { selectedBusiness } = useBusiness();
  const { language, changeLanguage, isSaving: isSavingLanguage } = useLanguage();
  const { limits } = usePlan();
  const push = usePushToggle();
  const { ordering, available: ordersOn } = useOrders();
  const printSettings = usePrintSettings();
  function confirmLogout() {
    // En web `Alert` no muestra botones; allí se confirma con el diálogo del navegador.
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(t("¿Quieres salir de Eniu en este dispositivo?"))) logout();
      return;
    }
    Alert.alert(t("Cerrar sesión"), t("¿Quieres salir de Eniu en este dispositivo?"), [
      { text: t("Cancelar"), style: 'cancel' },
      { text: t("Cerrar sesión"), style: 'destructive', onPress: logout },
    ]);
  }

  const name = user?.name || user?.username || '';
  const paid = Boolean(user?.plan?.has_access);
  // Con Esencial, lo que falta son los pedidos: la tarjeta invita a Pro.
  const upgradeToPro = paid && !limits.allow_orders;
  // Con horario, si está abierto ahora; sin horario, la moneda.
  const hoursValue = selectedBusiness?.open_status
    ? (selectedBusiness.open_status.is_open ? t("Abierto") : t("Cerrado"))
    : selectedBusiness?.currency || 'MXN';

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: topPadding, paddingBottom: 24, gap: 16 }}>
      <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.8 }}>{t("Ajustes")}</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("{{name}}. Perfil y cuenta", { name })}
        onPress={() => router.push('/(tabs)/(settings)/profile')}
        style={({ pressed }) => ({ ...cardStyle(theme, 22), paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.8 : 1 })}
      >
        <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? theme.surfaceAlt : '#111111' }}>
          <Text style={{ color: theme.yellow, fontSize: 22, fontWeight: '800' }}>{(name || 'E').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={1} style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>{name}</Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{t("Perfil y cuenta")}</Text>
        </View>
        <ChevronRightIcon color={theme.muted} size={12} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(upgradeToPro ? { pathname: '/paywall', params: { plan: 'pro' } } : '/paywall')}
        style={({ pressed }) => ({ borderRadius: 22, borderCurve: 'continuous', backgroundColor: isDark ? theme.heroCard : theme.hero, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.9 : 1 })}
      >
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: theme.heroMuted, fontSize: 12, fontWeight: '700' }}>{user?.plan?.name || t("Plan gratuito")}</Text>
          <Text style={{ color: theme.heroText, fontSize: 16, fontWeight: '800', lineHeight: 21 }}>
            {!paid ? t("Tu menú completo, con pedidos y caja si los necesitas") : upgradeToPro ? t("Pasa a Pro para recibir pedidos y cobrar") : t("Tu plan está activo")}
          </Text>
        </View>
        {paid && !upgradeToPro ? <ChevronRightIcon color={theme.heroMuted} size={12} /> : (
          <View style={{ height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: theme.yellow, justifyContent: 'center' }}>
            <Text style={{ color: theme.onYellow, fontSize: 14, fontWeight: '800' }}>{upgradeToPro ? t("Ver Pro") : t("Mejorar plan")}</Text>
          </View>
        )}
      </Pressable>
      {paid ? <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, marginTop: -6, paddingHorizontal: 4 }}>{t("Administra o cancela tu suscripción desde los ajustes de suscripciones de tu dispositivo.")}</Text> : null}

      {selectedBusiness ? (
        <GroupedList title={t("Negocio")}>
          <ListRow icon={<StoreIcon color={theme.onYellow} size={18} />} title={t("Mi negocio")} value={selectedBusiness.name} onPress={() => router.push('/(tabs)/(settings)/business-profile')} />
          <ListRow icon={<BookIcon color={theme.onYellow} size={18} />} title={t("Cómo usas Eniu")} value={ordersOn ? t("Menú y pedidos") : t("Solo menú")} onPress={() => router.push('/(tabs)/(settings)/modo')} />
          {ordersOn ? <ListRow icon={<QrIcon color={theme.onYellow} size={18} />} title={t("Mesas y QR")} onPress={() => router.push('/(tabs)/(orders)/mesas')} /> : null}
          <ListRow icon={<ClockIcon color={theme.onYellow} size={18} />} title={t("Moneda y horario")} value={hoursValue} onPress={() => router.push('/(tabs)/(settings)/regional')} />
        </GroupedList>
      ) : null}

      {selectedBusiness && ordersOn ? (
        <GroupedList title={t("Pedidos")}>
          <ListRow icon={<ReceiptIcon color={theme.onYellow} size={18} />} title={t("Para llevar y a domicilio")} value={ordering?.takeaway || ordering?.delivery ? t("Activados") : t("Desactivados")} onPress={() => router.push('/(tabs)/(orders)/para-llevar')} />
          <ListRow icon={<PrinterIcon color={theme.onYellow} size={18} />} title={t("Impresora")} value={printSettings.printer ? (printSettings.autoPrint ? t("Imprime al aceptar") : printSettings.printer.name) : t("Sin conectar")} onPress={() => router.push('/(tabs)/(orders)/impresora')} />
        </GroupedList>
      ) : null}

      <GroupedList title={t("Aplicación")}>
        <ListRow icon={<BellIcon color={theme.onYellow} size={18} />} title={t("Avisos")} value={push.supported ? (push.preference === 'on' ? t("Activos") : t("Apagados")) : undefined} onPress={() => router.push('/(tabs)/(settings)/avisos')} />
        <ListRow
          icon={<GlobeIcon color={theme.onYellow} size={18} />}
          title={t("Idioma")}
          trailing={(
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 4, backgroundColor: theme.surfaceAlt, borderRadius: 11, borderCurve: 'continuous', padding: 3 }}>
              {LANGUAGE_OPTIONS.map((option) => {
                const on = option.code === language;
                return (
                  <Pressable
                    key={option.code}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: isSavingLanguage }}
                    disabled={isSavingLanguage}
                    onPress={() => void changeLanguage(option.code)}
                    style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center', borderRadius: 9, borderCurve: 'continuous', backgroundColor: on ? theme.surface : 'transparent', opacity: pressed || isSavingLanguage ? 0.7 : 1 })}
                  >
                    <Text style={{ color: on ? theme.text : theme.muted, fontSize: 13, fontWeight: '800' }}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        />
        <ListRow icon={<MoonIcon color={theme.onYellow} size={18} />} title={t("Apariencia")} value={t("Automática")} />
        <ListRow icon={<HelpIcon color={theme.onYellow} size={18} />} title={t("Ayuda y soporte")} onPress={() => router.push('/(tabs)/(settings)/help')} />
        <ListRow icon={<LockIcon color={theme.onYellow} size={16} />} title={t("Contraseña y sesiones")} onPress={() => router.push('/(tabs)/(settings)/password')} />
      </GroupedList>

      <Pressable accessibilityRole="button" onPress={confirmLogout} style={({ pressed }) => ({ height: 52, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ color: theme.danger, fontSize: 16, fontWeight: '700' }}>{t("Cerrar sesión")}</Text>
      </Pressable>

      {/* La versión es lo primero que se pide al reportar un fallo. */}
      <Text style={{ color: theme.muted, fontSize: 13, textAlign: 'center' }}>{t("Eniu · versión {{version}}", { version: Constants.expoConfig?.version ?? '—' })}</Text>
    </ScrollView>
  );
}
