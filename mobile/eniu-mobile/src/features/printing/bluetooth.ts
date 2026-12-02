import { PermissionsAndroid, Platform, TurboModuleRegistry } from 'react-native';
import BleManager, { BleState, type Peripheral, type PeripheralInfo } from 'react-native-ble-manager';

/**
 * La impresora térmica por Bluetooth de bajo consumo (BLE), en Android y en
 * iPhone. Casi todas las térmicas portátiles de 58 mm lo traen: reciben los
 * bytes ESC/POS en una característica de escritura.
 *
 * Sólo BLE: el Bluetooth "clásico" no se puede usar desde una app de iPhone,
 * y así el mismo código sirve en los dos sistemas.
 */

export type PrinterRef = { id: string; name: string };
export type FoundPrinter = PrinterRef & { rssi: number };

export class PrinterError extends Error {
  constructor(public code: 'unavailable' | 'off' | 'permission' | 'connect' | 'no-channel' | 'write', message?: string) {
    super(message ?? code);
  }
}

// Servicios y características de las térmicas más comunes, en orden de preferencia.
const KNOWN_CHANNELS: [string, string][] = [
  ['000018f0-0000-1000-8000-00805f9b34fb', '00002af1-0000-1000-8000-00805f9b34fb'],
  ['e7810a71-73ae-499d-8c15-faa9aef0c3f2', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'],
  ['49535343-fe7d-4ae5-8fa9-9fafd205e455', '49535343-8841-43f4-a8d4-ecbe34729bb3'],
  ['0000ff00-0000-1000-8000-00805f9b34fb', '0000ff02-0000-1000-8000-00805f9b34fb'],
];
// Servicios genéricos del Bluetooth: nunca son el canal de impresión.
const GENERIC_SERVICES = new Set(['1800', '1801', '180a', '180f']);

/** El módulo nativo está en este build (no lo está en Expo Go ni en la web). */
export function bluetoothAvailable() {
  return TurboModuleRegistry.get('BleManager') != null;
}

let started: Promise<void> | null = null;

async function androidPermissions() {
  if (Platform.OS !== 'android') return true;
  const wanted = Number(Platform.Version) >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((permission) => result[permission] === PermissionsAndroid.RESULTS.GRANTED);
}

/** Permisos, módulo iniciado y Bluetooth encendido; si no, `PrinterError`. */
export async function ensureBluetooth() {
  if (!bluetoothAvailable()) throw new PrinterError('unavailable');
  if (!(await androidPermissions())) throw new PrinterError('permission');
  started ??= BleManager.start({ showAlert: false }).catch((error) => { started = null; throw error; });
  await started;
  let state = await BleManager.checkState();
  // iOS tarda un instante en saber el estado la primera vez.
  for (let tries = 0; state === BleState.Unknown && tries < 10; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    state = await BleManager.checkState();
  }
  if (state === BleState.Unauthorized) throw new PrinterError('permission');
  if (state !== BleState.On) {
    if (Platform.OS === 'android') {
      try { await BleManager.enableBluetooth(); return; } catch { /* el usuario dijo que no */ }
    }
    throw new PrinterError('off');
  }
}

/**
 * Busca impresoras cerca durante `seconds`. Llama `onFound` con cada equipo
 * con nombre (las impresoras se anuncian con el suyo) y devuelve una función
 * para detener la búsqueda.
 */
export async function scanPrinters(onFound: (printer: FoundPrinter) => void, onDone: () => void, seconds = 8) {
  await ensureBluetooth();
  const found = BleManager.onDiscoverPeripheral((peripheral: Peripheral) => {
    const name = peripheral.name || peripheral.advertising?.localName;
    if (name) onFound({ id: peripheral.id, name, rssi: peripheral.rssi });
  });
  const stopped = BleManager.onStopScan(() => { found.remove(); stopped.remove(); onDone(); });
  await BleManager.scan({ seconds, allowDuplicates: false });
  return () => { BleManager.stopScan().catch(() => {}); };
}

function shortUuid(uuid: string) {
  const value = uuid.toLowerCase();
  const match = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(value);
  return match ? match[1] : value;
}

function sameUuid(a: string, b: string) {
  return shortUuid(a) === shortUuid(b);
}

type Channel = { service: string; characteristic: string; withResponse: boolean };

function pickChannel(info: PeripheralInfo): Channel | null {
  const writable = (info.characteristics ?? []).filter((c) => c.properties.Write || c.properties.WriteWithoutResponse);
  const known = KNOWN_CHANNELS.map(([service, characteristic]) => writable.find((c) => sameUuid(c.service, service) && sameUuid(c.characteristic, characteristic))).find(Boolean);
  const chosen = known ?? writable.find((c) => !GENERIC_SERVICES.has(shortUuid(c.service)));
  if (!chosen) return null;
  return { service: chosen.service, characteristic: chosen.characteristic, withResponse: !chosen.properties.WriteWithoutResponse };
}

const channels = new Map<string, { channel: Channel; chunk: number }>();

async function connect(printer: PrinterRef) {
  await ensureBluetooth();
  const connected = await BleManager.isPeripheralConnected(printer.id).catch(() => false);
  if (!connected) {
    try {
      await BleManager.connect(printer.id);
    } catch (error) {
      throw new PrinterError('connect', String(error));
    }
  }
  let cached = channels.get(printer.id);
  // Con cada conexión nueva hay que volver a leer los servicios antes de escribir.
  if (!connected || !cached) {
    const info = await BleManager.retrieveServices(printer.id);
    if (cached) return cached;
    const channel = pickChannel(info);
    if (!channel) throw new PrinterError('no-channel');
    let chunk = 20;
    if (Platform.OS === 'android') {
      try { chunk = Math.max(20, Math.min(180, (await BleManager.requestMTU(printer.id, 185)) - 3)); } catch { /* se queda en 20 */ }
    } else {
      chunk = 120;
    }
    cached = { channel, chunk };
    channels.set(printer.id, cached);
  }
  return cached;
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Manda los bytes a la impresora. Los trabajos van en fila: dos comandas a la
 * vez no se mezclan en el papel. Se queda conectada para la siguiente; si se
 * desconectó (apagada, lejos), se reconecta.
 */
export function printBytes(printer: PrinterRef, bytes: number[]) {
  const job = queue.then(async () => {
    const { channel, chunk } = await connect(printer);
    try {
      // Las térmicas baratas tienen poco búfer: pedazos pequeños con una pausa.
      for (let start = 0; start < bytes.length; start += chunk * 8) {
        const part = bytes.slice(start, start + chunk * 8);
        if (channel.withResponse) await BleManager.write(printer.id, channel.service, channel.characteristic, part, chunk);
        else await BleManager.writeWithoutResponse(printer.id, channel.service, channel.characteristic, part, chunk, 25);
      }
    } catch (error) {
      channels.delete(printer.id);
      BleManager.disconnect(printer.id).catch(() => {});
      throw new PrinterError('write', String(error));
    }
  });
  queue = job.catch(() => {});
  return job;
}

export async function forgetPrinter(printer: PrinterRef) {
  channels.delete(printer.id);
  if (bluetoothAvailable()) await BleManager.disconnect(printer.id).catch(() => {});
}
