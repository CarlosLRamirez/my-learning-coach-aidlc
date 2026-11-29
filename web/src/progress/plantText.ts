// Texts of the plant and the grid (BR13.6, BR14.4, NFR8.14), exactly as the functional design
// writes them. Kept apart from the illustrations so P1 can show its error state without loading
// the SVG chunk.
import type { PlantEvent, PlantState } from '../api/types';

export const LEVEL_LABELS: Readonly<Record<PlantState['levelName'], string>> = {
  semilla: 'Semilla',
  brote: 'Brote',
  plantaPequena: 'Planta pequeña',
  planta: 'Planta',
  plantaEnFlor: 'Planta en flor',
};

export const PLANT_TEXT = {
  withered: 'Se marchitó: una sesión hoy la revive',
  loadFailed: 'No pude cargar tu planta.',
  progressFailed: 'No pude cargar tu avance.',
  milestonesFailed: 'No pude cargar los hitos.',
  retry: 'Reintentar',
} as const;

/** The message of P5 for what the last session did (BR13.6). */
export const EVENT_MESSAGES: Readonly<Record<PlantEvent, string>> = {
  grew: 'Creció',
  kept: 'Hoy no creció; mañana es otra sesión',
  revived: 'Revivió',
  maxed: 'Ya está en flor',
};

/** BR13.6: "Brote, nivel 2 de 5" while alive (also just revived); the withered text otherwise. */
export function plantCaption(plant: PlantState): string {
  if (plant.state === 'withered') return PLANT_TEXT.withered;
  return `${LEVEL_LABELS[plant.levelName] ?? LEVEL_LABELS.semilla}, nivel ${plant.level} de 5`;
}

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** The short column headers of the grid, Monday first (mockups.md). */
export const WEEKDAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
export const WEEKDAY_NAMES = WEEKDAYS;

/** `2026-11-24` -> "Martes 24 de noviembre", by calendar arithmetic only (BR14.3). */
export function longDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number) as [number, number, number];
  const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
  return `${WEEKDAYS[weekday]} ${day} de ${MONTHS[month - 1]}`;
}

/** BR14.4: what a screen reader says for one cell. */
export function dayLabel(day: { date: string; studied: boolean }): string {
  return `${longDate(day.date)}, ${day.studied ? 'estudiado' : 'no estudiado'}`;
}
