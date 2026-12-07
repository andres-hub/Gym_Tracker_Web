import { WorkoutSetDetail, WorkoutSummary } from '../../../core/models/workout.model';
import { isActiveSummary } from '../workout-history/workout-history.helpers';

/**
 * Helpers puros del detalle de entrenamiento — ANG-018.
 *
 * Sin Angular, sin HTTP y sin almacenamiento: validación del `workoutId`,
 * formato local de peso, segundos, horas y estado. `restDuration` y
 * `durationSeconds` se muestran tal como llegan del contrato: no se recalculan.
 */

/** Locale por defecto de la aplicación; se puede sobrescribir en pruebas. */
export const WORKOUT_DETAIL_DEFAULT_LOCALE = 'es-CO';

const GUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ¿El valor tiene forma de GUID (con o sin mayúsculas)? */
export function isGuid(value: string | null | undefined): boolean {
  return typeof value === 'string' && GUID_PATTERN.test(value);
}

/**
 * Peso local con hasta dos decimales y sufijo ` kg`.
 *
 * El contrato no envía unidad: la app registra en kg (ANG-015) y la UI la
 * etiqueta sin conversión. Un valor no finito no se pinta.
 */
export function formatWeight(
  weight: number,
  locale = WORKOUT_DETAIL_DEFAULT_LOCALE,
): string {
  if (!Number.isFinite(weight)) {
    return '';
  }

  const value = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(weight);

  return `${value} kg`;
}

/**
 * Duración legible a partir de segundos persistidos/calculados.
 *
 * - `0` → «0 s»; `42` → «42 s»; `60` → «1 min»; `90` → «1 min 30 s»;
 *   `3600` → «1 h»; `3665` → «1 h 1 min 5 s».
 * - Negativo o no finito → `''` (no se pinta).
 */
export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '';
  }

  const total = Math.floor(seconds);
  if (total === 0) {
    return '0 s';
  }

  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const parts: string[] = [];

  if (hours > 0) {
    parts.push(`${hours} h`);
  }
  if (minutes > 0) {
    parts.push(`${minutes} min`);
  }
  if (rest > 0) {
    parts.push(`${rest} s`);
  }

  return parts.join(' ');
}

/**
 * Horas locales de inicio y fin de una serie.
 *
 * Si ambas marcas caen en días locales distintos (cruce de medianoche), las dos
 * se prefijan con la fecha corta para que la relación sea legible. `timeZone` y
 * `locale` solo se pasan en las pruebas para resultados deterministas.
 */
export function formatSetTimes(
  set: WorkoutSetDetail,
  timeZone?: string,
  locale = WORKOUT_DETAIL_DEFAULT_LOCALE,
): { readonly start: string; readonly end: string } {
  const started = Date.parse(set.startedAt);
  const finished = Date.parse(set.finishedAt);

  if (Number.isNaN(started) || Number.isNaN(finished)) {
    return { start: '', end: '' };
  }

  const startDate = new Date(started);
  const endDate = new Date(finished);
  const crossesDay =
    dayKey(startDate, locale, timeZone) !== dayKey(endDate, locale, timeZone);

  return {
    start: formatTime(startDate, crossesDay, locale, timeZone),
    end: formatTime(endDate, crossesDay, locale, timeZone),
  };
}

/** «En curso» o «Finalizado» a partir del resumen; no inventa otros estados. */
export function formatStatus(summary: WorkoutSummary): 'En curso' | 'Finalizado' {
  return isActiveSummary(summary) ? 'En curso' : 'Finalizado';
}

/** Clave de día local (`YYYY-MM-DD`) en la zona indicada. */
function dayKey(date: Date, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(date);
}

function formatTime(
  date: Date,
  withDate: boolean,
  locale: string,
  timeZone?: string,
): string {
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(date);

  if (!withDate) {
    return time;
  }

  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(date);

  return `${day} · ${time}`;
}
