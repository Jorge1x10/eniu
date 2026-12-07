import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import i18n from '@/i18n';
import { api } from '@/lib/api';
import { localStore } from '@/lib/local-store';

/**
 * Avisos de pedidos nuevos con la app cerrada (`server/eniu-backend/app/modules/push`).
 *
 * El teléfono pide permiso sólo cuando la persona lo activa (en Pedidos o en
 * Ajustes), manda su token de Expo al backend y desde ahí recibe un aviso por
 * cada pedido que entra en cualquiera de los negocios de la cuenta.
 *
 * La preferencia vive en el teléfono: `on`, `off`, o nada si todavía no se
 * le preguntó. Cerrar sesión borra el token del backend pero no la
 * preferencia: al volver a entrar se registra solo.
 */

const PREF_KEY = 'eniu.push.orders';
const TOKEN_KEY = 'eniu.push.token';
/** El mismo canal que usa el backend (`channelId`); en Android define el sonido y la prioridad. */
const ANDROID_CHANNEL = 'orders';

export type PushPreference = 'on' | 'off' | null;
/** Qué avisos recibe este teléfono (`PushDevice.preferences()` en el backend). */
export type PushKinds = { orders: boolean; ready: boolean; milestones: boolean };
const KINDS_KEY = 'eniu.push.kinds';
const DEFAULT_KINDS: PushKinds = { orders: true, ready: true, milestones: true };

export async function getPushKinds(): Promise<PushKinds> {
  try {
    const stored = JSON.parse((await localStore.getItem(KINDS_KEY)) ?? 'null') as Partial<PushKinds> | null;
    return { ...DEFAULT_KINDS, ...(stored ?? {}) };
  } catch {
    return DEFAULT_KINDS;
  }
}

/**
 * Cambia un tipo de aviso. Se guarda en el teléfono y, si ya está registrado,
 * también en el backend; si no, viaja la próxima vez que se registre.
 */
export async function setPushKind(kind: keyof PushKinds, value: boolean) {
  const kinds = { ...(await getPushKinds()), [kind]: value };
  await localStore.setItem(KINDS_KEY, JSON.stringify(kinds));
  const token = await localStore.getItem(TOKEN_KEY);
  if (token) await api.patch('push/devices', { token, preferences: { [kind]: value } });
  return kinds;
}
export type EnableResult = 'enabled' | 'denied' | 'unsupported';

// Con la app abierta el aviso también se muestra (quien está en Menús o en
// Ajustes no ve el globo de Pedidos), pero en silencio: el sonido lo pone la
// app al recibir el pedido (`order-sound`), y sonaría doble.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Push sólo funciona en un teléfono de verdad (iOS o Android), no en la web ni en el simulador sin servicios. */
export function pushSupported() {
  return Platform.OS !== 'web' && Device.isDevice;
}

export async function getPushPreference(): Promise<PushPreference> {
  const value = await localStore.getItem(PREF_KEY);
  return value === 'on' || value === 'off' ? value : null;
}

async function setPushPreference(value: 'on' | 'off') {
  await localStore.setItem(PREF_KEY, value);
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: i18n.t("Pedidos nuevos"),
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    sound: 'default',
  });
}

async function expoToken() {
  const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) throw new Error('Falta el projectId de EAS en app.json');
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

async function register() {
  await ensureAndroidChannel();
  const token = await expoToken();
  await api.post('push/devices', { token, platform: Platform.OS, preferences: await getPushKinds() });
  await localStore.setItem(TOKEN_KEY, token);
}

/** Pide permiso (si hace falta), registra el teléfono y guarda la preferencia. */
export async function enablePush(): Promise<EnableResult> {
  if (!pushSupported()) return 'unsupported';
  const current = await Notifications.getPermissionsAsync();
  const status = current.status === 'granted' ? current.status : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return 'denied';
  await register();
  await setPushPreference('on');
  return 'enabled';
}

/** Deja de recibir avisos en este teléfono. */
export async function disablePush() {
  await setPushPreference('off');
  await unregisterPushDevice();
}

/** "Ahora no": no se vuelve a ofrecer en Pedidos (sigue en Ajustes). */
export async function dismissPushOffer() {
  await setPushPreference('off');
}

/** Borra el token del backend (al apagar los avisos o al cerrar sesión). Nunca lanza. */
export async function unregisterPushDevice() {
  const token = await localStore.getItem(TOKEN_KEY);
  if (!token) return;
  try {
    await api.delete('push/devices', { token });
  } catch {
    // Sin red o sesión vencida: el backend lo limpia cuando Expo diga que ya no existe.
  }
}

/**
 * Al abrir la app con sesión: si los avisos están activados y el permiso
 * sigue dado, vuelve a registrar el token (puede cambiar, o puede haber
 * entrado otra cuenta en este teléfono). Nunca pide permiso por sí sola.
 */
export async function syncPush() {
  if (!pushSupported() || (await getPushPreference()) !== 'on') return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') await register();
  } catch {
    // Se reintenta la próxima vez que se abra la app.
  }
}
