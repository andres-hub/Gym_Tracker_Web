import {
  ReorderRoutineExercisesRequest,
  RoutineExercise,
} from '../../../core/models/routine.model';

/**
 * Utilidades puras del reordenamiento de ejercicios — ANG-013.
 *
 * La posición visual (índice) es la única fuente de verdad de la secuencia.
 * Todas las funciones devuelven nuevas estructuras: nunca mutan la entrada.
 */

/**
 * Construye el cuerpo completo de `PUT …/exercises/order` desde la lista ya
 * ordenada visualmente. Emite `order = índice + 1` (`1..n`) y **todos** los ids.
 */
export function buildReorderPayload(
  exercises: readonly RoutineExercise[],
): ReorderRoutineExercisesRequest {
  return {
    items: exercises.map((exercise, index) => ({
      routineExerciseId: exercise.id,
      order: index + 1,
    })),
  };
}

/**
 * Ordena defensivamente una copia por `order` ascendente, desempata por `id`
 * (mismo criterio que `GET …/exercises`) y reasigna `order` `1..n`.
 */
export function normalizeExerciseOrder(exercises: readonly RoutineExercise[]): RoutineExercise[] {
  return [...exercises]
    .sort((a, b) => a.order - b.order || compareIds(a.id, b.id))
    .map((exercise, index) => ({ ...exercise, order: index + 1 }));
}

/**
 * Mueve un elemento de `from` a `to` en una copia. Los índices fuera de rango
 * se recortan de forma defensiva; si coinciden, devuelve una copia intacta.
 */
export function moveExercise<T>(items: readonly T[], from: number, to: number): T[] {
  const copy = [...items];
  if (copy.length === 0) {
    return copy;
  }

  const source = clampIndex(from, copy.length);
  const target = clampIndex(to, copy.length);
  if (source === target) {
    return copy;
  }

  const [moved] = copy.splice(source, 1);
  copy.splice(target, 0, moved);
  return copy;
}

/** Compara la secuencia de `id` de dos listas (longitud y orden). */
export function sameOrder(
  a: readonly RoutineExercise[],
  b: readonly RoutineExercise[],
): boolean {
  return a.length === b.length && a.every((item, index) => item.id === b[index].id);
}

/**
 * Ordena la **lista actual** según la secuencia de ids del payload conservando
 * los objetos (y sus datos). Los ids ausentes del payload quedan al final y los
 * ids desconocidos del payload se ignoran.
 */
export function applyPayloadOrder(
  exercises: readonly RoutineExercise[],
  payload: ReorderRoutineExercisesRequest,
): RoutineExercise[] {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise] as const));
  const ordered: RoutineExercise[] = [];
  const used = new Set<string>();

  for (const item of payload.items) {
    const current = byId.get(item.routineExerciseId);
    if (current !== undefined && !used.has(current.id)) {
      ordered.push(current);
      used.add(current.id);
    }
  }

  for (const exercise of exercises) {
    if (!used.has(exercise.id)) {
      ordered.push(exercise);
    }
  }

  return ordered;
}

/**
 * Índice de destino a partir de la posición vertical del puntero y los puntos
 * medios de las tarjetas **no arrastradas**: cuenta cuántos quedan por encima.
 */
export function resolveDropIndex(pointerY: number, midpoints: readonly number[]): number {
  let index = 0;
  for (const midpoint of midpoints) {
    if (pointerY > midpoint) {
      index += 1;
    }
  }
  return index;
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) {
    return 0;
  }
  return Math.max(0, Math.min(length - 1, Math.trunc(index)));
}

function compareIds(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
