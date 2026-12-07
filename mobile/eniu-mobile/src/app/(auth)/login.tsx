import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppleAuthButton } from '@/components/apple-auth-button';
import { AuthDivider, AuthShell } from '@/components/auth-shell';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { PasswordField } from '@/components/password-field';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { useEniuTheme } from '@/constants/eniu-theme';
import { useAuth } from '@/features/auth/auth-context';

export default function LoginScreen() {
  const { t } = useTranslation();

  const theme = useEniuTheme();
  const { login } = useAuth();
  const passwordRef = useRef<TextInput>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!identifier.trim() || !password) { setError(t("Ingresa tu correo o usuario y contraseña.")); return; }
    setLoading(true); setError('');
    try {
      await login(identifier.trim(), password);
      router.replace('/(tabs)/(home)');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("No fue posible iniciar sesión."));
    } finally { setLoading(false); }
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/(auth)/welcome');
  }

  return (
    <AuthShell onBack={back} headline={<>{t("Tu menú, siempre")}{'\n'}<Text style={{ color: theme.yellow }}>{t("al día.")}</Text></>}>
      <FormField
        label={t("Correo o usuario")}
        value={identifier}
        onChangeText={(value) => { setIdentifier(value); setError(''); }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        keyboardType="email-address"
        placeholder={t("correo@ejemplo.com")}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <PasswordField
        ref={passwordRef}
        label={t("Contraseña")}
        value={password}
        onChangeText={(value) => { setPassword(value); setError(''); }}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        labelAccessory={(
          <Link href="/(auth)/forgot-password" asChild>
            {/* 17 de texto + 14 arriba y abajo: área táctil de 45. */}
            <Pressable accessibilityRole="link" hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }}>
              <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '700' }}>{t("¿La olvidaste?")}</Text>
            </Pressable>
          </Link>
        )}
      />

      <Feedback message={error} />

      <Button size="lg" onPress={submit} loading={loading}>{t("Iniciar sesión")}</Button>

      <AuthDivider />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <AppleAuthButton mode="login" style={{ flex: 1 }} />
        <GoogleAuthButton compact mode="login" style={{ flex: 1 }} />
      </View>

      <View style={{ flex: 1 }} />

      <Link href="/(auth)/register" asChild>
        <Pressable accessibilityRole="link" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: theme.muted, fontSize: 13 }}>
            {t("¿Nuevo en eniu?")} <Text style={{ color: theme.text, fontWeight: '800', textDecorationLine: 'underline' }}>{t("Crea tu cuenta")}</Text>
          </Text>
        </Pressable>
      </Link>
    </AuthShell>
  );
}
