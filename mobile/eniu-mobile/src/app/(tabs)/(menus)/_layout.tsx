import { Stack } from 'expo-router';

import { useEniuTheme } from '@/constants/eniu-theme';
import { useTranslation } from 'react-i18next';

export default function MenusLayout() {
  const { t } = useTranslation();

  const theme = useEniuTheme();
  return (
    // Header opaco (no transparente): con el transparente el contenido se metía
    // debajo de la barra y tapaba el estado del menú.
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        headerStyle: { backgroundColor: theme.background },
        headerTintColor: theme.text,
        headerTitleStyle: { color: theme.text },
        contentStyle: { backgroundColor: theme.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false, title: t("Menús") }} />
      {/* Sin header nativo: el detalle dibuja su cabecera con "Ver como cliente". */}
      <Stack.Screen name="[catalogueId]/index" options={{ headerShown: false, title: t("Menú") }} />
      {/* Categorías dibuja su propio encabezado, con el botón de crear a la
          derecha. Los productos viven en el detalle del menú. */}
      <Stack.Screen name="[catalogueId]/categories" options={{ headerShown: false, title: t("Categorías") }} />
      <Stack.Screen name="[catalogueId]/template" options={{ headerShown: false, title: t("Diseño y plantilla") }} />
      <Stack.Screen name="[catalogueId]/promotions" options={{ title: t("Promociones") }} />
      <Stack.Screen name="[catalogueId]/publication" options={{ title: t("Publicar y compartir") }} />
    </Stack>
  );
}
