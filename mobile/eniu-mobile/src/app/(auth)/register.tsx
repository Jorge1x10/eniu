import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AuthShell } from '@/components/auth-shell';
import { MIN_PASSWORD_LENGTH, PasswordField } from '@/components/password-field';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form-field';
import { useEniuTheme } from '@/constants/eniu-theme';
import { PRIVACY_URL, TERMS_URL } from '@/constants/legal';
import { useAuth } from '@/features/auth/auth-context';
import { ApiError } from '@/lib/api';

type Field = 'email' | 'password' | 'phone';

/** Agrupa 10 dígitos como "33 1234 5678". Sólo es visual: se guardan los dígitos. */
function formatPhone(digits: string) {
  return [digits.slice(0, 2), digits.slice(2, 6), digits.slice(6, 10)].filter(Boolean).join(' ');
}

function errorCode(error: ApiError) {
  const data = error.data as { code?: unknown } | null | undefined;
  return typeof data?.code === 'string' ? data.code : undefined;
}

/** Un dato repetido se marca en su campo, con el mensaje del backend. */
const FIELD_FOR_CODE: Record<string, Field> = {
  email_already_exists: 'email',
  username_already_exists: 'email',
  phone_already_exists: 'phone',
};

export default function RegisterScreen() {
  const { t } = useTranslation();

  const theme = useEniuTheme();
  const { register } = useAuth();
  const passwordRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const [form, setForm] = useState({ email: '', phone: '', password: '' });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // El error de un campo se quita en cuanto se corrige; no espera al envío.
  const update = (key: Field) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setError('');
  };

  // Al salir del campo, no mientras se escribe.
  const validators: Record<Field, (value: string) => string | undefined> = {
    email: (value) => (/^\S+@\S+\.\S+$/.test(value.trim()) ? undefined : t("Ingresa un correo electrónico válido.")),
    password: (value) => (value.length >= MIN_PASSWORD_LENGTH ? undefined : t("La contraseña debe tener al menos 8 caracteres.")),
    phone: (value) => (/^\d{10}$/.test(value) ? undefined : t("El teléfono debe tener 10 dígitos.")),
  };
  const check = (key: Field) => () => {
    if (form[key]) setErrors((current) => ({ ...current, [key]: validators[key](form[key]) }));
  };

  async function submit() {
    const found = { email: validators.email(form.email), password: validators.password(form.password), phone: validators.phone(form.phone) };
    setErrors(found);
    if (found.email || found.password || found.phone) return;
    setLoading(true); setError('');
    try {
      await register({ email: form.email.trim().toLowerCase(), phone: form.phone, password: form.password });
      router.replace('/(onboarding)/business');
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : t("No fue posible crear la cuenta.");
      const field = requestError instanceof ApiError ? FIELD_FOR_CODE[errorCode(requestError) ?? ''] : undefined;
      if (field) setErrors((current) => ({ ...current, [field]: message }));
      else setError(message);
    } finally { setLoading(false); }
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/(auth)/welcome');
  }

  return (
    <AuthShell
      variant="compact"
      onBack={back}
      headerRight={(
        <Link href="/(auth)/login" replace asChild>
          <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{t("Iniciar sesión")}</Text>
          </Pressable>
        </Link>
      )}
      title={t("Crea tu cuenta")}
      subtitle={t("Después de crear tu cuenta armamos tu negocio y tu primer menú en tres pasos.")}
    >
      <FormField
        label={t("Correo electrónico")}
        value={form.email}
        onChangeText={update('email')}
        onBlur={check('email')}
        error={errors.email}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        placeholder={t("correo@ejemplo.com")}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <PasswordField
        ref={passwordRef}
        label={t("Crea una contraseña")}
        value={form.password}
        onChangeText={update('password')}
        onBlur={check('password')}
        error={errors.password}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => phoneRef.current?.focus()}
        showRequirement
      />
      <FormField
        ref={phoneRef}
        label={t("Teléfono celular")}
        value={formatPhone(form.phone)}
        onChangeText={(value) => update('phone')(value.replace(/\D/g, '').slice(0, 10))}
        onBlur={check('phone')}
        error={errors.phone}
        prefix={(
          // No es interactivo por ahora: sólo México.
          <View accessible accessibilityLabel={t("México, +52")}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>MX +52</Text>
          </View>
        )}
        keyboardType="number-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder={t("10 dígitos")}
        hint={t("Lo usamos para avisarte si algo pasa con tu menú. No te enviaremos publicidad por SMS.")}
        returnKeyType="go"
        onSubmitEditing={submit}
      />

      <Feedback message={error} />

      <View style={{ flex: 1, minHeight: 8 }} />

      {/* Sin casilla: el backend registra `terms_accepted_at` al crear la
          cuenta, así que la aceptación al continuar coincide con lo que se guarda. */}
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' }}>
        {t("Al continuar aceptas los")}{' '}
        <Text accessibilityRole="link" onPress={() => Linking.openURL(TERMS_URL)} style={{ color: theme.text, fontWeight: '700' }}>{t("Términos")}</Text>
        {' '}{t("y el")}{' '}
        <Text accessibilityRole="link" onPress={() => Linking.openURL(PRIVACY_URL)} style={{ color: theme.text, fontWeight: '700' }}>{t("Aviso de privacidad")}</Text>
        .
      </Text>
      <Button size="lg" loading={loading} onPress={submit}>{t("Crear mi cuenta")}</Button>
    </AuthShell>
  );
}
