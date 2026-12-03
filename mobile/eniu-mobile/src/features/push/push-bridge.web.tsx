/**
 * En la web no hay notificaciones push (y `expo-notifications` no implementa
 * ahí el aviso tocado): el panel web avisa por su cuenta con la pestaña abierta.
 */
export function PushBridge() {
  return null;
}
