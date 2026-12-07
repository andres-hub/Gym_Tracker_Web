import { WorkoutSummary } from '../../../core/models/workout.model';

/**
 * Helpers puros del historial de entrenamientos — ANG-017.
 *
 * Sin Angular, sin HTTP y sin almacenamiento: formateo de la tarjeta y
 * conversión entre días locales (`YYYY-MM-DD`) e instantes ISO inclusivos para
 * `GET /api/workouts`. No se inventan estados ni campos.
 */

/** Filtro aplicado por rango de días locales; `null` = extremo no informado. */
export interface WorkoutHistoryFilter {
  readonly fromDay: string | null;
  readonly toDay: string | null;
}

/** Extremos que viajan a la API; solo se incluyen los informados. */
export interface WorkoutHistoryApiRange {
  readonly from?: string;
  readonly to?: string;
}

/** Mensaje exacto del contrato para un rango inválido. */
export const WORKOUT_HISTORY_RANGE_ERROR =
  "La fecha 'Desde' no puede ser posterior a 'Hasta'";

/**
 * Tamaño de cada bloque de la carga incremental de `GET /api/workouts`.
 * La lista acumula páginas al acercarse al centinela, como el listado de
 * rutinas; el tamaño no se persiste en la URL.
 */
export const WORKOUT_HISTORY_DEFAULT_PAGE_SIZE = 30;

/**
 * Un entrenamiento está activo cuando el contrato lo marca con `status: 0` y
 * `finishedAt: null`. Cualquier otro caso se considera finalizado; no se
 * inventan estados intermedios.
 */
export function isActiveSummary(workout: WorkoutSummary): boolean {
  return workout.status === 0 && workout.finishedAt === null;
}

/**
 * Duración legible de un entrenamiento finalizado.
 *
 * - `null`, negativo o no finito → `''` (no se pinta).
 * - `0–59 s` → `"< 1 min"`.
 * - `60–3599 s` → `"N min"`.
 * - `≥ 3600 s` → `"H h"` o `"H h M min"`.
 */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return '';
  }

  if (seconds < 60) {
    return '< 1 min';
  }

  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)} min`;
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/**
 * Fecha y hora de inicio en formato local, unidas por `·`.
 *
 * `timeZone` y `locale` solo se pasan en las pruebas para obtener resultados
 * deterministas; en la app se usa la zona y el idioma del navegador.
 */
export function formatStartedAt(
  iso: string,
  timeZone?: string,
  locale = 'es-ES',
): string {
  const timestamp = Date.parse(iso);

  if (Number.isNaN(timestamp)) {
    return '';
  }

  const date = new Date(timestamp);
  const dateLabel = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(date);

  return `${dateLabel} · ${timeLabel}`;
}

/** Instante local de inicio del día (`00:00:00.000`). */
export function startOfLocalDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 0, 0, 0, 0);
}

/** Instante local de fin del día (`23:59:59.999`), inclusivo como el contrato. */
export function endOfLocalDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 23, 59, 59, 999);
}

/** Convierte el filtro de días locales a los instantes ISO que acepta la API. */
export function toApiRange(filter: WorkoutHistoryFilter): WorkoutHistoryApiRange {
  const range: { from?: string; to?: string } = {};

  if (filter.fromDay !== null) {
    range.from = startOfLocalDay(filter.fromDay).toISOString();
  }

  if (filter.toDay !== null) {
    range.to = endOfLocalDay(filter.toDay).toISOString();
  }

  return range;
}
