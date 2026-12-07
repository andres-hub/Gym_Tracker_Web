import { WorkoutSessionState, WorkoutSetStatus } from '../../../core/models/workout.model';

/**
 * Persistencia local de la sesión — ANG-015 / D8(b).
 *
 * - Una entrada por entrenamiento: `gym-tracker.workout-session.<workoutId>`.
 * - Solo `sessionStorage` (por pestaña). **Nunca** `localStorage`.
 * - Cualquier ausencia, bloqueo, cuota llena o JSON inválido degrada en
 *   silencio a estado en memoria: no lanza, no muestra error y no llama al
 *   backend.
 * - La entrada solo contiene ids, estado y `setId`; nunca tokens, credenciales
 *   ni datos sensibles.
 */

/** Prefijo de la clave por entrenamiento. */
export const WORKOUT_SESSION_PREFIX = 'gym-tracker.workout-session.';

const WORKOUT_SET_STATUSES: readonly WorkoutSetStatus[] = [
  'pending',
  'saving',
  'completed',
  'error',
];

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value));
}

/** Campos opcionales añadidos por la edición de series; las entradas antiguas no los traen. */
function hasValidOptionalSetFields(set: Record<string, unknown>): boolean {
  if (!isOptionalFiniteNumber(set['weight'])) {
    return false;
  }

  if (
    set['weight'] !== undefined &&
    (set['weight'] as number) < 0
  ) {
    return false;
  }

  if (!isOptionalFiniteNumber(set['repetitions'])) {
    return false;
  }

  if (
    set['repetitions'] !== undefined &&
    (!Number.isInteger(set['repetitions']) || (set['repetitions'] as number) <= 0)
  ) {
    return false;
  }

  const optionalDates = ['startedAt', 'finishedAt'] as const;
  if (!optionalDates.every((field) => set[field] === undefined || isNonEmptyString(set[field]))) {
    return false;
  }

  if (set['added'] !== undefined && set['added'] !== true) {
    return false;
  }

  return set['removed'] === undefined || set['removed'] === true;
}

/** Clave de `sessionStorage` para un entrenamiento. */
export function workoutSessionKey(workoutId: string): string {
  return `${WORKOUT_SESSION_PREFIX}${workoutId}`;
}

/**
 * `sessionStorage` de la pestaña o `null` si el navegador lo bloquea o no
 * existe. La obtención de la propiedad puede lanzar; se captura.
 */
export function defaultSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Valida la forma mínima de una entrada persistida.
 *
 * No acepta `null`, arrays, estados desconocidos, `setNumber` no entero ni
 * `setId` de tipo distinto de `string`.
 */
export function isWorkoutSessionState(value: unknown): value is WorkoutSessionState {
  if (!isRecord(value)) {
    return false;
  }

  if (
    !isNonEmptyString(value['workoutId']) ||
    !isNonEmptyString(value['routineId']) ||
    typeof value['routineName'] !== 'string' ||
    typeof value['startedAtLocal'] !== 'string'
  ) {
    return false;
  }

  const index = value['currentExerciseIndex'];
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
    return false;
  }

  const sets = value['sets'];
  if (!Array.isArray(sets)) {
    return false;
  }

  return sets.every((set) => {
    if (!isRecord(set)) {
      return false;
    }

    return (
      isNonEmptyString(set['exerciseId']) &&
      typeof set['setNumber'] === 'number' &&
      Number.isInteger(set['setNumber']) &&
      set['setNumber'] > 0 &&
      typeof set['status'] === 'string' &&
      (WORKOUT_SET_STATUSES as readonly string[]).includes(set['status']) &&
      (set['setId'] === undefined || typeof set['setId'] === 'string') &&
      hasValidOptionalSetFields(set)
    );
  });
}

/**
 * Lee y valida la entrada del `workoutId`. Devuelve `null` si no existe, si el
 * `workoutId` no coincide, si el JSON es inválido o si el almacenamiento falla.
 */
export function readWorkoutSession(
  workoutId: string,
  storage: Storage | null = defaultSessionStorage(),
): WorkoutSessionState | null {
  if (storage === null) {
    return null;
  }

  try {
    const raw = storage.getItem(workoutSessionKey(workoutId));
    if (raw === null) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);
    if (!isWorkoutSessionState(parsed) || parsed.workoutId !== workoutId) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

/**
 * Escribe (o sobrescribe) la entrada de la sesión. Devuelve `false` si la forma
 * no es válida o si el almacenamiento no permite escribir.
 */
export function writeWorkoutSession(
  session: WorkoutSessionState,
  storage: Storage | null = defaultSessionStorage(),
): boolean {
  if (storage === null || !isWorkoutSessionState(session)) {
    return false;
  }

  try {
    storage.setItem(workoutSessionKey(session.workoutId), JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

/**
 * Elimina solo la entrada del `workoutId` actual. Se usa tras el `200` de
 * finalización y tras el `400` «ya finalizado»; nunca ante un error de red.
 */
export function clearWorkoutSession(
  workoutId: string,
  storage: Storage | null = defaultSessionStorage(),
): void {
  if (storage === null) {
    return;
  }

  try {
    storage.removeItem(workoutSessionKey(workoutId));
  } catch {
    // Degradación silenciosa: la pantalla sigue con estado en memoria.
  }
}
