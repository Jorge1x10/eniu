import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { BrandLine } from '@/components/brand-line';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useOnboarding, type FirstProduct } from '@/features/onboarding/onboarding-context';
import { OnboardingHeader, OnboardingScreen, OnboardingTitle } from '@/features/onboarding/onboarding-header';
import { currentLocale } from '@/i18n/formats';
import { parseCents } from '@/lib/money';
import { deviceCurrency } from '@/lib/regions';

function next() {
  router.push('/(onboarding)/notifications');
}

export default function OnboardingMenuScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { draft, setFirstProduct } = useOnboarding();
  const previous = typeof draft.firstProduct === 'object' ? draft.firstProduct : null;
  const priceRef = useRef<TextInput>(null);
  const [name, setName] = useState(previous?.name ?? '');
  const [price, setPrice] = useState(previous ? String(previous.price) : '');
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({});

  if (!draft.businessName) return <Redirect href="/(onboarding)/business" />;

  // La misma moneda con la que se dará de alta el negocio: la vista previa no
  // debe prometer pesos a quien va a cobrar en euros.
  const currency = deviceCurrency();
  const format = new Intl.NumberFormat(currentLocale(), { style: 'currency', currency });
  const symbol = format.formatToParts(0).find((part) => part.type === 'currency')?.value ?? '$';
  const cents = parseCents(price);

  // Igual que el paso 1: sólo se registra la elección, el alta ocurre al final.
  function submit() {
    const found = {
      name: name.trim() ? undefined : t("Escribe el nombre del producto."),
      price: cents && cents > 0 ? undefined : t("Escribe el precio, por ejemplo 28 o 28.50."),
    };
    setErrors(found);
    if (found.name || found.price) return;
    const product: FirstProduct = { name: name.trim(), price: (cents as number) / 100 };
    setFirstProduct(product);
    next();
  }

  function blank() {
    setFirstProduct('blank');
    next();
  }

  return (
    <OnboardingScreen>
      <OnboardingHeader step={2} onBack={() => router.back()} />

      <Animated.View entering={FadeInDown.duration(320)}>
        <OnboardingTitle marginTop={28} title={t("Agrega tu primer producto")} subtitle={t("Con uno basta para publicar tu menú. Los demás los agregas cuando quieras.")} />
      </Animated.View>

      {/* Vista previa: se llena mientras se escribe. */}
      <Animated.View entering={FadeIn.duration(360).delay(80)} style={{ ...cardStyle(theme, 24), marginTop: 22, overflow: 'hidden' }}>
        <View style={{ height: 96, backgroundColor: theme.authHero, padding: 16, justifyContent: 'flex-end', overflow: 'hidden' }}>
          <BrandLine color={theme.yellow} width={160} height={150} strokeWidth={2.2} withTail={false} style={{ position: 'absolute', right: -20, top: -10 }} />
          <View style={{ position: 'absolute', top: 12, left: 12, backgroundColor: theme.yellow, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }}>
            <Text style={{ color: theme.onYellow, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>{t("VISTA PREVIA")}</Text>
          </View>
          <Text numberOfLines={1} style={{ color: theme.heroText, fontSize: 20, fontWeight: '800', paddingRight: 80 }}>{draft.businessName}</Text>
        </View>
        <View style={{ paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 12, borderCurve: 'continuous', backgroundColor: theme.surfaceAlt }} />
          <Text numberOfLines={1} style={{ flex: 1, color: name.trim() ? theme.text : theme.muted, fontSize: 15, fontWeight: '700' }}>
            {name.trim() || t("Tu primer producto")}
          </Text>
          <Text style={{ color: cents ? theme.text : theme.muted, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
            {format.format(cents ? cents / 100 : 0)}
          </Text>
        </View>
      </Animated.View>

      <View style={{ marginTop: 22, flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <FormField
            label={t("Producto")}
            value={name}
            onChangeText={(value) => { setName(value); setErrors((current) => ({ ...current, name: undefined })); }}
            error={errors.name}
            maxLength={120}
            placeholder={t("Taco de pastor")}
            autoCapitalize="sentences"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => priceRef.current?.focus()}
          />
        </View>
        <View style={{ width: 120 }}>
          <FormField
            ref={priceRef}
            label={t("Precio")}
            value={price}
            onChangeText={(value) => { setPrice(value.replace(/[^\d.,]/g, '')); setErrors((current) => ({ ...current, price: undefined })); }}
            invalid={Boolean(errors.price)}
            prefix={<Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{symbol}</Text>}
            keyboardType="decimal-pad"
            placeholder="28"
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        </View>
      </View>
      {/* El error del precio va a todo lo ancho: en la columna de 120 no cabe. */}
      {errors.price ? <Text selectable style={{ color: theme.danger, fontSize: 13, marginTop: 6 }}>{errors.price}</Text> : null}

      <View style={{ flex: 1, minHeight: 24 }} />
      <View style={{ gap: 6 }}>
        <Button size="lg" onPress={submit}>{t("Continuar")}</Button>
        <Pressable accessibilityRole="button" onPress={blank} style={({ pressed }) => ({ minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Empezar en blanco")}</Text>
        </Pressable>
      </View>
    </OnboardingScreen>
  );
}
