import { useColorScheme } from 'react-native';

type CardShadow = { shadowColor?: string; shadowOffset?: { width: number; height: number }; shadowOpacity?: number; shadowRadius?: number; elevation?: number };

const shared = {
  yellow: '#FFE05A',
  yellowPressed: '#E8C93D',
  cream: '#F8E8AE',
  sand: '#E9DDB7',
  /** Text/icon color for anything sitting on yellow, cream or sand — always dark, in both schemes. */
  onYellow: '#111111',
  heroSurface: 'rgba(255,255,255,0.06)',
  /**
   * Texto sobre el bloque oscuro (`authHero` / `hero`). Es oscuro en los dos
   * modos, así que su texto es siempre claro.
   */
  heroText: '#FBF7EC',
  heroMuted: '#A39B8C',
  /** Notas de cocina en la comanda. El texto encima es siempre `onYellow`. */
  noteHighlight: '#FFF1A8',
  /** Papel de la comanda: crema en los dos modos, como un ticket de verdad. */
  ticketPaper: '#FFFDF5',
  /** Líneas punteadas del ticket. */
  ticketRule: '#D6CBA2',
  /** Texto principal y secundario sobre `ticketPaper` (no cambian con el modo). */
  ticketInk: '#111111',
  ticketInkMuted: '#6E675E',
};

export const eniuLight = {
  ...shared,
  background: '#FBF7EC',
  surface: '#FFFFFF',
  surfaceAlt: '#F2EBD8',
  text: '#111111',
  /** #7A736A no llegaba a 4.5:1 sobre la crema; éste sí. */
  muted: '#6E675E',
  border: 'rgba(17,17,17,0.08)',
  /** Borde de los campos de texto: más marcado que `border` para que el campo se vea como control. */
  fieldBorder: 'rgba(17,17,17,0.14)',
  /** Parte que falta de una barra de progreso (pasos de la configuración inicial). */
  track: '#E5DCC4',
  field: '#FFFFFF',
  success: '#16803A',
  danger: '#C62828',
  /** Bloque oscuro de cabecera: contra la crema es el plano más contrastado. */
  hero: '#141210',
  /** Tarjeta sólida dentro del bloque oscuro: tapa la línea decorativa de atrás. */
  heroCard: '#26221C',
  /** Encabezado de las pantallas de acceso: el mismo plano oscuro del hero. */
  authHero: '#141210',
  /** Elevated cards use a soft warm shadow instead of a border. */
  cardBorderWidth: 0,
  cardShadow: {
    shadowColor: '#54460F',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 5,
  } as CardShadow,
  heroShadow: {
    shadowColor: '#141210',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.35,
    shadowRadius: 30,
    elevation: 8,
  } as CardShadow,
};

/**
 * En oscuro el relieve no lo dan las sombras —sobre un fondo casi negro no se
 * ven— sino una escala de superficies: cada plano que "sube" es más claro que
 * el anterior. Los valores están medidos en luminosidad perceptual (L*), con
 * saltos de 3 a 6 puntos, que es lo que el ojo distingue como un escalón:
 *
 *   background 2.8 → field 5.6 → surface 9.0 → surfaceAlt 15.4 → hero 18.4
 *
 * `hero` deja de ser compartido: antes valía #141210 en los dos modos, y contra
 * el fondo oscuro de #111111 la cabecera negra desaparecía. En claro es el
 * plano más oscuro y en oscuro el más claro; en los dos es el más destacado,
 * que es lo que significa.
 *
 * `success` y `danger` también dejan de ser compartidos: los tonos calibrados
 * para fondo claro se quedaban en 3.1 y 3.5 sobre estas superficies, por debajo
 * del 4.5 que hace falta para leerlos.
 */
export const eniuDark = {
  ...shared,
  background: '#0B0A08',
  surface: '#1C1916',
  surfaceAlt: '#2B261D',
  text: '#FBF7EC',
  muted: '#A8A093',
  /** Filo apenas visible en vez del gris duro de antes (#555555). */
  border: 'rgba(251,247,236,0.08)',
  fieldBorder: 'rgba(251,247,236,0.16)',
  track: '#3A342A',
  field: '#141210',
  success: '#3DBF6B',
  danger: '#F0736B',
  hero: '#332C21',
  heroCard: '#2B261D',
  /**
   * En las pantallas de acceso `hero` (#332C21) se ve demasiado café como fondo
   * de un encabezado completo; ahí se usa la superficie, que sigue destacando
   * contra el fondo casi negro de la hoja.
   */
  authHero: '#1C1916',
  cardBorderWidth: 1,
  cardShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 4,
  } as CardShadow,
  /** Sin sombra: aquí la cabecera destaca por ser el plano más claro. */
  heroShadow: {} as CardShadow,
};

export type EniuTheme = typeof eniuLight;

export function useEniuTheme(): EniuTheme {
  return useColorScheme() === 'dark' ? eniuDark : eniuLight;
}

/** Estilo base para tarjetas elevadas: sombra cálida en claro, borde plano en oscuro. */
export function cardStyle(theme: EniuTheme, radius = 22) {
  return {
    backgroundColor: theme.surface,
    borderRadius: radius,
    borderCurve: 'continuous' as const,
    borderWidth: theme.cardBorderWidth,
    borderColor: theme.border,
    ...theme.cardShadow,
  };
}
