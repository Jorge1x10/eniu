import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { localStore } from '@/lib/local-store';

/**
 * Sonido de pedido nuevo con la app abierta: los mismos dos tonos ascendentes
 * del panel web (`assets/sounds/new-order.wav`), además de la vibración.
 *
 * Suena aunque el teléfono esté en silencio: es una herramienta de trabajo y
 * un pedido sin aceptar es un cliente esperando. Quien no lo quiera lo apaga
 * en Ajustes → "Sonido de pedidos nuevos". Se mezcla con la música que ya
 * esté sonando en vez de pausarla.
 *
 * Con la app cerrada avisa la notificación push, con el sonido del sistema.
 */

const PREF_KEY = 'eniu.orders.sound';
const SOURCE = require('../../../assets/sounds/new-order.wav');

let player: AudioPlayer | null = null;
let audioModeSet = false;

export async function getOrderSoundEnabled() {
  return (await localStore.getItem(PREF_KEY)) !== 'off';
}

export async function setOrderSoundEnabled(enabled: boolean) {
  await localStore.setItem(PREF_KEY, enabled ? 'on' : 'off');
}

/** Toca el aviso si está activado. Nunca lanza: un sonido fallido no debe romper la lista de pedidos. */
export async function playOrderSound() {
  try {
    if (!(await getOrderSoundEnabled())) return;
    if (!audioModeSet) {
      await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
      audioModeSet = true;
    }
    player ??= createAudioPlayer(SOURCE);
    await player.seekTo(0);
    player.play();
  } catch {
    // Sin audio disponible (p. ej. el navegador lo bloquea hasta un toque): queda la vibración.
  }
}
