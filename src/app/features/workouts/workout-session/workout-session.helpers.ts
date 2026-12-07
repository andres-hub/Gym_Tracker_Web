import { RoutineExercise } from '../../../core/models/routine.model';
import { ExerciseExecutionSet } from '../../../core/models/exercise.model';
import {
  RegisterWorkoutSetRequest,
  UpdateWorkoutSetRequest,
  WorkoutExerciseProgress,
  WorkoutExerciseSlide,
  WorkoutSessionState,
  WorkoutSetRow,
  WorkoutSetState,
} from '../../../core/models/workout.model';

/**
 * Helpers puros de la sesión de entrenamiento — ANG-015.
 *
 * No conocen HTTP ni `sessionStorage`; solo transforman los datos del contrato
 * `GET /api/routines/{routineId}/exercises` y el estado local de la pantalla.
 */

/** Forma GUID 8-4-4-4-12 hexadecimal (validación de parámetros de URL). */
const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Comprueba si una cadena tiene forma de GUID. */
export function isGuid(value: string | null | undefined): boolean {
  return typeof value === 'string' && GUID_PATTERN.test(value);
}

/** Cantidad segura de series: entero, nunca negativo ni `NaN`. */
export function setCount(series: number): number {
  return Number.isFinite(series) ? Math.max(0, Math.trunc(series)) : 0;
}

/**
 * Orden defensivo del contrato: `order` ascendente y, en empate, `id`.
 * La lista del backend ya llega ordenada, pero la UI no depende de ello.
 */
export function sortExercises(list: readonly RoutineExercise[]): RoutineExercise[] {
  return [...list].sort((left, right) => {
    if (left.order !== right.order) {
      return left.order - right.order;
    }
    if (left.id === right.id) {
      return 0;
    }
    return left.id < right.id ? -1 : 1;
  });
}

/**
 * Construye un slide por ejercicio con una fila por serie prevista.
 *
 * La numeración es continua por `exerciseId` para no colisionar con la clave
 * única del backend `(WorkoutId, ExerciseId, SetNumber)` cuando la rutina
 * repite el mismo ejercicio (R1).
 */
export function buildSlides(list: readonly RoutineExercise[]): WorkoutExerciseSlide[] {
  const nextNumber = new Map<string, number>();
  const seenExercises = new Set<string>();

  return sortExercises(list).map((exercise) => {
    const count = setCount(exercise.sets);
    const start = nextNumber.get(exercise.exerciseId) ?? 1;
    const continuesNumbering = seenExercises.has(exercise.exerciseId);

    const sets: WorkoutSetRow[] = Array.from({ length: count }, (_, index) => ({
      setNumber: start + index,
      repetitions: exercise.repetitions,
      weight: exercise.weight,
      status: 'pending',
      setId: null,
      errorMessage: null,
    }));

    nextNumber.set(exercise.exerciseId, start + count);
    seenExercises.add(exercise.exerciseId);

    return {
      routineExerciseId: exercise.id,
      exerciseId: exercise.exerciseId,
      name: exercise.exercise,
      series: count,
      repetitions: exercise.repetitions,
      weight: exercise.weight,
      restTimeSeconds: exercise.restTimeSeconds,
      order: exercise.order,
      continuesNumbering,
      sets,
    };
  });
}

/**
 * Aplica las marcas `completed`, sus `setId` y las filas añadidas de una
 * entrada persistida.
 *
 * Solo aporta marcas locales: nombres, repeticiones y peso de las series
 * configuradas siguen viniendo del `GET`, salvo que la entrada guarde valores
 * editados de una serie completada, que se restauran para no perder la
 * corrección. Las series persistidas que ya no existen en la rutina se
 * descartan, salvo las marcadas como `added`, que se recrean al final con su
 * `setNumber`, reps y kg. Las entradas antiguas sin `weight`, `repetitions`,
 * `startedAt`, `finishedAt` o `added` siguen siendo válidas.
 */
export function applyPersistedMarks(
  slides: readonly WorkoutExerciseSlide[],
  persisted: WorkoutSessionState | null,
): WorkoutExerciseSlide[] {
  if (persisted === null) {
    return slides.map((slide) => ({ ...slide, sets: [...slide.sets] }));
  }

  return slides.map((slide) => {
    const relevant = persisted.sets.filter((set) => set.exerciseId === slide.exerciseId);
    const removedNumbers = new Set(
      relevant.filter((set) => set.removed === true).map((set) => set.setNumber),
    );
    const byNumber = new Map(relevant.map((set) => [set.setNumber, set]));

    const configured = slide.sets
      .filter((row) => !removedNumbers.has(row.setNumber))
      .map((row): WorkoutSetRow => {
        const match = byNumber.get(row.setNumber);

        if (match === undefined || match.status !== 'completed' || match.removed === true) {
          return row;
        }

        return completedRow(row, match);
      });

    const configuredNumbers = new Set(configured.map((row) => row.setNumber));
    const added = relevant
      .filter(
        (set) =>
          set.added === true &&
          set.removed !== true &&
          !removedNumbers.has(set.setNumber) &&
          !configuredNumbers.has(set.setNumber),
      )
      .map((set): WorkoutSetRow => {
        const completed = set.status === 'completed';
        const row: WorkoutSetRow = {
          setNumber: set.setNumber,
          repetitions: isValidRepetitions(set.repetitions)
            ? set.repetitions
            : slide.repetitions,
          weight: isValidWeight(set.weight) ? set.weight : slide.weight,
          status: completed ? 'completed' : 'pending',
          setId: completed ? (set.setId ?? null) : null,
          errorMessage: null,
          added: true,
        };

        return completed ? completedRow(row, set) : row;
      });

    const sets = [...configured, ...added].sort(
      (left, right) => left.setNumber - right.setNumber,
    );

    return { ...slide, series: sets.length, sets };
  });
}

/**
 * Conserva las series de la última ejecución que superan a las configuradas
 * en la rutina.
 *
 * Si la última sesión hizo, por ejemplo, 3 series de un ejercicio cuya rutina
 * define 2, la sesión añade la serie 3 como pendiente con el peso y las
 * repeticiones que se usaron la última vez. Solo se añaden números de serie
 * mayores que el máximo actual del ejercicio (la numeración es única por
 * `exerciseId` en toda la sesión) y solo al último slide de ese ejercicio para
 * no duplicar `(exerciseId, setNumber)`. Las filas quedan marcadas `added`
 * para que la sesión restaurada las recree.
 */
export function applyLastExecutionSets(
  slides: readonly WorkoutExerciseSlide[],
  byExercise: ReadonlyMap<string, readonly ExerciseExecutionSet[]>,
): WorkoutExerciseSlide[] {
  if (slides.length === 0 || byExercise.size === 0) {
    return slides.map((slide) => ({ ...slide, sets: [...slide.sets] }));
  }

  const lastSlideIndex = new Map<string, number>();
  const maxByExercise = new Map<string, number>();

  slides.forEach((slide, index) => {
    lastSlideIndex.set(slide.exerciseId, index);
    const current = maxByExercise.get(slide.exerciseId) ?? 0;
    const max = slide.sets.reduce(
      (value, row) => Math.max(value, row.setNumber),
      current,
    );
    maxByExercise.set(slide.exerciseId, max);
  });

  const result = slides.map((slide) => ({ ...slide, sets: [...slide.sets] }));

  for (const [exerciseId, lastSets] of byExercise) {
    const index = lastSlideIndex.get(exerciseId);
    if (index === undefined) {
      continue;
    }

    const currentMax = maxByExercise.get(exerciseId) ?? 0;
    const extras = lastSets
      .filter((set) => set.setNumber > currentMax)
      .sort((left, right) => left.setNumber - right.setNumber);

    if (extras.length === 0) {
      continue;
    }

    const slide = result[index];
    const rows = extras.map(
      (set): WorkoutSetRow => ({
        setNumber: set.setNumber,
        repetitions: isValidRepetitions(set.repetitions)
          ? set.repetitions
          : slide.repetitions,
        weight: isValidWeight(set.weight) ? set.weight : slide.weight,
        status: 'pending',
        setId: null,
        errorMessage: null,
        added: true,
      }),
    );
    const sets = [...slide.sets, ...rows].sort(
      (left, right) => left.setNumber - right.setNumber,
    );

    result[index] = { ...slide, series: sets.length, sets };
  }

  return result;
}

/** Aplica las marcas de una serie completada persistida sobre una fila base. */
function completedRow(row: WorkoutSetRow, match: WorkoutSetState): WorkoutSetRow {
  return {
    ...row,
    status: 'completed',
    setId: match.setId ?? null,
    ...(isValidWeight(match.weight) ? { weight: match.weight } : {}),
    ...(isValidRepetitions(match.repetitions) ? { repetitions: match.repetitions } : {}),
    ...(isValidIsoDate(match.startedAt) ? { startedAt: match.startedAt } : {}),
    ...(isValidIsoDate(match.finishedAt) ? { finishedAt: match.finishedAt } : {}),
  };
}

/** Número de series completadas en toda la sesión. */
export function countCompleted(slides: readonly WorkoutExerciseSlide[]): number {
  return slides.reduce(
    (total, slide) => total + slide.sets.filter((row) => row.status === 'completed').length,
    0,
  );
}

/** Número total de series previstas en toda la sesión. */
export function countTotal(slides: readonly WorkoutExerciseSlide[]): number {
  return slides.reduce((total, slide) => total + slide.sets.length, 0);
}

/** Porcentaje entero 0..100; 0 si no hay series previstas. */
export function progressPercent(completed: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((completed * 100) / total)));
}

/** Progreso por ejercicio para la barra segmentada (uno por slide). */
export function buildExerciseProgress(
  slides: readonly WorkoutExerciseSlide[],
): WorkoutExerciseProgress[] {
  return slides.map((slide) => {
    const total = slide.sets.length;
    const completed = slide.sets.filter((row) => row.status === 'completed').length;

    return {
      id: slide.routineExerciseId,
      name: slide.name,
      completed,
      total,
      percent: progressPercent(completed, total),
    };
  });
}

/** Peso válido: número finito y no negativo. */
export function isValidWeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Repeticiones válidas: entero mayor que 0. */
export function isValidRepetitions(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** Fecha ISO 8601 interpretable por `Date`. */
function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) {
    return false;
  }
  return !Number.isNaN(new Date(value).getTime());
}

/** Clave local de una serie en vuelo: `<exerciseId>:<setNumber>`. */
export function setRowKey(exerciseId: string, setNumber: number): string {
  return `${exerciseId}:${setNumber}`;
}

/**
 * Payload exacto del `POST /api/workouts/{id}/sets` (D5).
 *
 * Usa los valores **editados en la fila** (no los de la rutina). Si la fila ya
 * tiene un `startedAt` real (inicio de la ejecución), se conserva y
 * `finishedAt` es el instante del check; si ambos coinciden se suma 1 ms a
 * `finishedAt` para cumplir `finishedAt > startedAt`. Solo cuando no hay
 * `startedAt` (serie registrada fuera del flujo guiado) se usa `now − 1 s`.
 * El parámetro `now` existe solo para poder probar la regla de fechas.
 */
export function buildSetPayload(
  slide: WorkoutExerciseSlide,
  row: WorkoutSetRow,
  now: Date = new Date(),
): RegisterWorkoutSetRequest {
  const started = isValidIsoDate(row.startedAt) ? new Date(row.startedAt) : null;

  if (started === null) {
    const finishedAt = new Date(now.getTime());
    const fallback = new Date(finishedAt.getTime() - 1000);

    return {
      exerciseId: slide.exerciseId,
      setNumber: row.setNumber,
      weight: row.weight,
      repetitions: row.repetitions,
      startedAt: fallback.toISOString(),
      finishedAt: finishedAt.toISOString(),
    };
  }

  const finishedAt = new Date(Math.max(now.getTime(), started.getTime() + 1));

  return {
    exerciseId: slide.exerciseId,
    setNumber: row.setNumber,
    weight: row.weight,
    repetitions: row.repetitions,
    startedAt: started.toISOString(),
    finishedAt: finishedAt.toISOString(),
  };
}

/**
 * Payload del `PUT /api/workouts/{id}/sets/{setId}` (reemplazo completo).
 *
 * Conserva las marcas originales de la serie (`startedAt`/`finishedAt`) cuando
 * son válidas y `finishedAt > startedAt`; si faltan o no son coherentes, usa
 * `now − 1 s` y `now`, igual que el alta. Siempre incluye los seis campos.
 */
export function buildUpdatePayload(
  slide: WorkoutExerciseSlide,
  row: WorkoutSetRow,
  now: Date = new Date(),
): UpdateWorkoutSetRequest {
  const originalFinished = isValidIsoDate(row.finishedAt)
    ? new Date(row.finishedAt)
    : null;
  const originalStartedAt = isValidIsoDate(row.startedAt)
    ? new Date(row.startedAt)
    : null;

  const keepOriginal =
    originalFinished !== null &&
    originalStartedAt !== null &&
    originalFinished.getTime() > originalStartedAt.getTime();

  const finishedAt = keepOriginal
    ? (originalFinished as Date)
    : new Date(now.getTime());
  const startedAt = keepOriginal
    ? (originalStartedAt as Date)
    : new Date(finishedAt.getTime() - 1000);

  return {
    exerciseId: slide.exerciseId,
    setNumber: row.setNumber,
    weight: row.weight,
    repetitions: row.repetitions,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
  };
}

/**
 * Serie `completed` lista para persistir (con valores editados y marcas).
 *
 * El resto de estados no se guarda. Los campos opcionales se omiten cuando no
 * existen para que la entrada siga teniendo la misma forma mínima de siempre.
 */
export function completedSetStates(
  slides: readonly WorkoutExerciseSlide[],
): WorkoutSetState[] {
  const states: WorkoutSetState[] = [];

  for (const slide of slides) {
    for (const row of slide.sets) {
      if (row.status !== 'completed') {
        continue;
      }

      states.push({
        exerciseId: slide.exerciseId,
        setNumber: row.setNumber,
        status: 'completed',
        ...(row.setId === null ? {} : { setId: row.setId }),
        ...(isValidWeight(row.weight) ? { weight: row.weight } : {}),
        ...(isValidRepetitions(row.repetitions)
          ? { repetitions: row.repetitions }
          : {}),
        ...(isValidIsoDate(row.startedAt) ? { startedAt: row.startedAt } : {}),
        ...(isValidIsoDate(row.finishedAt) ? { finishedAt: row.finishedAt } : {}),
      });
    }
  }

  return states;
}

/**
 * Estado local completo que debe persistirse: series completadas y filas
 * añadidas que siguen pendientes o en error (para recrearlas al recargar).
 */
export function sessionSetStates(
  slides: readonly WorkoutExerciseSlide[],
): WorkoutSetState[] {
  const states: WorkoutSetState[] = [];

  for (const slide of slides) {
    for (const row of slide.sets) {
      const completed = row.status === 'completed';
      const addedPending = row.added === true && row.status !== 'saving';

      if (!completed && !addedPending) {
        continue;
      }

      states.push({
        exerciseId: slide.exerciseId,
        setNumber: row.setNumber,
        status: completed ? 'completed' : 'pending',
        ...(completed && row.setId !== null ? { setId: row.setId } : {}),
        ...(isValidWeight(row.weight) ? { weight: row.weight } : {}),
        ...(isValidRepetitions(row.repetitions)
          ? { repetitions: row.repetitions }
          : {}),
        ...(isValidIsoDate(row.startedAt) ? { startedAt: row.startedAt } : {}),
        ...(isValidIsoDate(row.finishedAt) ? { finishedAt: row.finishedAt } : {}),
        ...(row.added === true ? { added: true as const } : {}),
      });
    }
  }

  return states;
}

/**
 * Quita una fila de un slide sin renumerar las restantes y actualiza `series`.
 * Devuelve nuevos arrays (no muta el estado de la pantalla).
 */
export function removeCompletedSet(
  slides: readonly WorkoutExerciseSlide[],
  routineExerciseId: string,
  setNumber: number,
): WorkoutExerciseSlide[] {
  return slides.map((slide) => {
    if (slide.routineExerciseId !== routineExerciseId) {
      return { ...slide, sets: [...slide.sets] };
    }

    const sets = slide.sets.filter((row) => row.setNumber !== setNumber);
    return { ...slide, series: sets.length, sets };
  });
}

/**
 * Marca local de una serie eliminada tras el `200` del `DELETE` (D5(a)).
 *
 * Reutiliza la forma existente `removed: true` para que `applyPersistedMarks`
 * no recree la fila como pendiente al recargar. No es un borrado local: solo
 * se escribe cuando el servidor confirma que la serie no forma parte de este
 * entrenamiento.
 */
export function removedSetState(
  exerciseId: string,
  setNumber: number,
): WorkoutSetState {
  return {
    exerciseId,
    setNumber,
    status: 'pending',
    removed: true,
  };
}

/** Primera serie pendiente/error del ejercicio, ordenada por `setNumber`. */
export function firstPendingRow(slide: WorkoutExerciseSlide | null): WorkoutSetRow | null {
  if (slide === null || slide.sets.length === 0) {
    return null;
  }

  const pending = slide.sets
    .filter((row) => row.status === 'pending' || row.status === 'error')
    .sort((left, right) => left.setNumber - right.setNumber);

  return pending[0] ?? null;
}

/**
 * Siguiente `setNumber` de un `exerciseId` en toda la sesión: máximo actual + 1.
 * La numeración es única por ejercicio para respetar `(exerciseId, setNumber)`
 * aunque la rutina repita el mismo ejercicio en varios slides.
 */
export function nextSetNumber(
  slides: readonly WorkoutExerciseSlide[],
  exerciseId: string,
): number {
  let max = 0;

  for (const slide of slides) {
    if (slide.exerciseId !== exerciseId) {
      continue;
    }
    for (const row of slide.sets) {
      max = Math.max(max, row.setNumber);
    }
  }

  return max + 1;
}

/**
 * Fila nueva pendiente que copia reps/kg de la última serie del ejercicio o,
 * si no hay filas, de la configuración del slide.
 */
export function buildAddedSetRow(
  slide: WorkoutExerciseSlide,
  setNumber: number,
): WorkoutSetRow {
  const last = [...slide.sets].sort((left, right) => left.setNumber - right.setNumber).at(-1);

  return {
    setNumber,
    repetitions:
      last !== undefined && isValidRepetitions(last.repetitions)
        ? last.repetitions
        : slide.repetitions,
    weight: last !== undefined && isValidWeight(last.weight) ? last.weight : slide.weight,
    status: 'pending',
    setId: null,
    errorMessage: null,
    added: true,
  };
}

/** Duración de una serie completada (`finishedAt − startedAt`) o `null`. */
export function setDurationMs(row: WorkoutSetRow): number | null {
  if (!isValidIsoDate(row.startedAt) || !isValidIsoDate(row.finishedAt)) {
    return null;
  }

  const started = new Date(row.startedAt).getTime();
  const finished = new Date(row.finishedAt).getTime();
  return finished > started ? finished - started : null;
}

/** Tiempo transcurrido desde una marca ISO hasta `now` (nunca negativo). */
export function elapsedSince(startedAt: string | undefined, now: number): number | null {
  if (!isValidIsoDate(startedAt)) {
    return null;
  }

  return Math.max(0, now - new Date(startedAt).getTime());
}

/** Duración `mm:ss` redondeando hacia abajo (cronómetro ascendente). */
export function formatElapsed(milliseconds: number): string {
  return formatClock(milliseconds, Math.floor);
}

/** Cuenta atrás `mm:ss` redondeando hacia arriba (nunca muestra 00:00 antes de 0). */
export function formatCountdown(milliseconds: number): string {
  return formatClock(milliseconds, Math.ceil);
}

function formatClock(milliseconds: number, round: (value: number) => number): string {
  const safe = Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;
  const totalSeconds = Math.max(0, round(safe / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Índice persistido válido para el número de slides; `null` si no lo es. */
export function validExerciseIndex(index: number, total: number): number | null {
  return Number.isInteger(index) && index >= 0 && index < total ? index : null;
}
