import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

export default function OrdersLayout() {
  const { t } = useTranslation();
  return <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="index" options={{ title: t("Pedidos") }} /><Stack.Screen name="caja" options={{ title: t("Caja") }} /><Stack.Screen name="mesas" options={{ title: t("Mesas") }} /><Stack.Screen name="para-llevar" options={{ title: t("Para llevar y a domicilio") }} /><Stack.Screen name="impresora" options={{ title: t("Impresora") }} /><Stack.Screen name="comanda/[orderId]" options={{ title: t("Comanda") }} /></Stack>;
}
