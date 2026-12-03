import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PasswordField } from '@/components/password-field';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/components/ui/feedback';
import { cardStyle, useEniuTheme } from '@/constants/eniu-theme';
import { useAuth } from '@/features/auth/auth-context';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api-errors';
import { sessionStore } from '@/lib/session-store';

type Tokens = { access_token: string; refresh_token?: string };

/**
 * Contraseña y sesiones, igual que en el panel web: cambiar la contraseña y
 * cerrar el acceso en los demás dispositivos sin salir de éste.
 *
 * Cambiar la contraseña invalida todas las sesiones (el backend sube la
 * versión de la cuenta) y devuelve tokens nuevos: se guardan para que este
 * teléfono siga dentro.
 */
export default function PasswordScreen() {
  const { t } = useTranslation();
  const theme = useEniuTheme();
  const { user } = useAuth();
  const hasPassword = Boolean(user?.auth_methods?.password);
  const [form, setForm] = useState({ current: '', next: '', confirmation: '' });
  const [busy, setBusy] = useState<'password' | 'sessions' | 'email' | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const update = (key: keyof typeof form) => (value: string) => { setForm((current) => ({ ...current, [key]: value })); setError(''); setSuccess(''); };

  async function keepThisSession(tokens: Tokens) {
    await sessionStore.save(tokens.access_token, tokens.refresh_token);
  }

  async function changePassword() {
    setError(''); setSuccess('');
    if (!form.current) { setError(t("Escribe tu contraseña actual.")); return; }
    if (form.next.length < 8 || form.next.length > 128 || !form.next.trim()) { setError(t("La nueva contraseña debe tener entre 8 y 128 caracteres.")); return; }
    if (form.next !== form.confirmation) { setError(t("Las contraseñas no coinciden.")); return; }
    setBusy('password');
    try {
      await keepThisSession(await api.patch<Tokens>('auth/password', { current_password: form.current, new_password: form.next }));
      setForm({ current: '', next: '', confirmation: '' });
      setSuccess(t("Contraseña actualizada. Las sesiones anteriores fueron cerradas."));
    } catch (requestError) {
      setError(errorMessage(requestError, t("No fue posible cambiar la contraseña.")));
    } finally {
      setBusy(null);
    }
  }

  async function revokeOthers() {
    setError(''); setSuccess('');
    setBusy('sessions');
    try {
      await keepThisSession(await api.post<Tokens>('auth/sessions/revoke', {}));
      setSuccess(t("Las demás sesiones fueron cerradas."));
    } catch (requestError) {
      setError(errorMessage(requestError, t("No fue posible cerrar las sesiones.")));
    } finally {
      setBusy(null);
    }
  }

  // Quien entró con Google o Apple no tiene contraseña: se la crea con el
  // mismo correo de recuperación, que comprueba que el correo es suyo.
  async function sendSetupEmail() {
    if (!user?.email) return;
    setError(''); setSuccess('');
    setBusy('email');
    try {
      await api.post('auth/forgot-password', { email: user.email.trim().toLowerCase() });
      setSuccess(t("Te enviamos un correo a {{email}} para crear tu contraseña.", { email: user.email }));
    } catch (requestError) {
      setError(errorMessage(requestError, t("No pudimos enviar el correo. Inténtalo de nuevo.")));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <ScreenHeader title={t("Contraseña y sesiones")} />

      <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 14 }}>
        <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 17, fontWeight: '900' }}>{t("Contraseña")}</Text>
        {hasPassword ? (
          <>
            <PasswordField label={t("Contraseña actual")} value={form.current} onChangeText={update('current')} autoComplete="current-password" textContentType="password" />
            <PasswordField label={t("Nueva contraseña")} value={form.next} onChangeText={update('next')} autoComplete="new-password" textContentType="newPassword" hint={t("Entre 8 y 128 caracteres.")} showStrength />
            <PasswordField label={t("Confirmar contraseña")} value={form.confirmation} onChangeText={update('confirmation')} autoComplete="new-password" textContentType="newPassword" />
            <Button onPress={changePassword} loading={busy === 'password'} disabled={busy !== null && busy !== 'password'}>{t("Cambiar contraseña")}</Button>
          </>
        ) : (
          <>
            <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Entras con Google o Apple, así que tu cuenta no tiene contraseña. Si quieres una, te mandamos un correo para crearla.")}</Text>
            <Button variant="secondary" onPress={sendSetupEmail} loading={busy === 'email'} disabled={busy !== null && busy !== 'email'}>{t("Enviar correo para crear contraseña")}</Button>
          </>
        )}
      </View>

      <Feedback message={error} />
      <Feedback message={success} tone="success" />

      <View style={{ ...cardStyle(theme, 20), padding: 16, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 17, fontWeight: '900' }}>{t("Sesiones")}</Text>
        <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{t("Puedes cerrar el acceso en otros dispositivos sin salir de este.")}</Text>
        <Button variant="secondary" onPress={revokeOthers} loading={busy === 'sessions'} disabled={busy !== null && busy !== 'sessions'}>{t("Cerrar las demás sesiones")}</Button>
      </View>
    </ScrollView>
  );
}
