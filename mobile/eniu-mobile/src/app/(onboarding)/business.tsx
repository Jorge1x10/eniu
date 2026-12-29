import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { useBusiness } from '@/features/business/business-context';
import { useOnboarding } from '@/features/onboarding/onboarding-context';
import { OnboardingHeader, OnboardingScreen, OnboardingTitle } from '@/features/onboarding/onboarding-header';

export default function OnboardingBusinessScreen() {
  const { t } = useTranslation();
  const { businesses } = useBusiness();
  const { draft, setBusinessName } = useOnboarding();
  const [name, setName] = useState(draft.businessName);
  const [error, setError] = useState('');
  const [alreadyOnboarded] = useState(() => businesses.length > 0);

  if (alreadyOnboarded) return <Redirect href="/(tabs)/(home)" />;

  // Sólo se guarda en memoria: el negocio se crea de verdad al final.
  function submit() {
    if (!name.trim()) { setError(t("Escribe el nombre de tu negocio.")); return; }
    setError('');
    setBusinessName(name.trim());
    router.push('/(onboarding)/menu');
  }

  // Si el usuario omite la configuración no se crea nada; lo capturado queda
  // en memoria por si vuelve.
  function skip() {
    if (name.trim()) setBusinessName(name.trim());
    router.replace('/(tabs)/(home)');
  }

  return (
    <OnboardingScreen>
      <OnboardingHeader step={1} onSkip={skip} />

      <Animated.View entering={FadeInDown.duration(320)}>
        <OnboardingTitle title={t("¿Cómo se llama tu negocio?")} subtitle={t("Así lo verán tus clientes en el menú.")} />
      </Animated.View>

      <Animated.View entering={FadeInDown.duration(320).delay(60)} style={{ marginTop: 24 }}>
        <FormField
          large
          label={t("Nombre del negocio")}
          value={name}
          onChangeText={(value) => { setName(value); setError(''); }}
          error={error}
          maxLength={64}
          autoCapitalize="words"
          placeholder={t("Taquería Doña Mague")}
          returnKeyType="next"
          onSubmitEditing={submit}
        />
      </Animated.View>

      <View style={{ flex: 1, minHeight: 24 }} />
      <Button size="lg" onPress={submit}>{t("Continuar")}</Button>
    </OnboardingScreen>
  );
}
