import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { ReactNode } from 'react';
import { Pressable, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEniuTheme } from '@/constants/eniu-theme';

export type TabIconRenderer = (color: string) => ReactNode;

/**
 * Barra de pestañas flotante (diseño v3): una pastilla oscura de 64 de alto, a
 * 14 de los lados y despegada del borde inferior. La pestaña activa es una
 * pastilla amarilla con ícono y texto oscuros; las demás, en gris cálido. El
 * globo de pedidos por aceptar es amarillo, como todo lo que pide actuar.
 *
 * Va en el flujo, no superpuesta: así ninguna pantalla tiene que reservarle
 * espacio al final de su contenido.
 */
export function EniuTabBar({ state, descriptors, navigation, icons }: BottomTabBarProps & { icons: Record<string, TabIconRenderer> }) {
  const theme = useEniuTheme();
  const isDark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();

  const routes = state.routes.filter((route) => {
    const style = descriptors[route.key].options.tabBarItemStyle as { display?: string } | undefined;
    return style?.display !== 'none';
  });

  return (
    <View style={{ backgroundColor: theme.background, paddingHorizontal: 14, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 14) + 6 }}>
      <View
        accessibilityRole="tablist"
        style={{
          height: 64, borderRadius: 32, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 2,
          backgroundColor: isDark ? theme.surface : '#141210',
          borderWidth: isDark ? 1 : 0, borderColor: theme.border,
          ...(isDark ? null : { shadowColor: '#141210', shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.3, shadowRadius: 28, elevation: 10 }),
        }}
      >
        {routes.map((route) => {
          const { options } = descriptors[route.key];
          const focused = state.routes[state.index]?.key === route.key;
          const label = options.title ?? route.name;
          const color = focused ? theme.onYellow : theme.heroMuted;
          const labelColor = color;
          const badge = options.tabBarBadge;

          function onPress() {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              Haptics.selectionAsync();
              navigation.navigate(route.name, route.params);
            }
          }

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={badge ? `${label}, ${badge}` : label}
              onPress={onPress}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              style={({ pressed }) => ({
                flex: 1, height: 52, borderRadius: 26, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', gap: 3,
                backgroundColor: focused ? theme.yellow : 'transparent',
                opacity: pressed && !focused ? 0.6 : 1,
              })}
            >
              <View>
                {icons[route.name]?.(color)}
                {badge !== undefined ? (
                  <View style={{ position: 'absolute', top: -6, right: -10, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: theme.yellow, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: focused ? theme.yellow : (isDark ? theme.surface : '#141210') }}>
                    <Text style={{ color: theme.onYellow, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={1} style={{ color: labelColor, fontSize: 10, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
