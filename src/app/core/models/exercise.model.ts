/**
 * Contrato del catÃ¡logo de ejercicios (`ExerciseDto`, docs/api/list-exercises.md).
 *
 * Angular consume el DTO **serializado** del backend (REQ-047): `slug`,
 * `primaryMuscle*`, `equipments[]`, `muscles[]` y `difficulty` numÃ©rico.
 */

/** Dificultad del ejercicio tal y como la serializa la API (1â€“3). */
export type ExerciseDifficulty = 1 | 2 | 3;

/** Etiquetas visibles de la dificultad. */
export const EXERCISE_DIFFICULTY_LABELS: Readonly<Record<ExerciseDifficulty, string>> = {
  1: 'Principiante',
  2: 'Intermedio',
  3: 'Avanzado',
};

/** Equipo asociado a un ejercicio (`ExerciseEquipmentDto`). */
export interface ExerciseEquipmentDto {
  readonly equipmentId: string;
  readonly slug: string;
  readonly name: string;
  readonly isOptional: boolean;
  readonly note: string | null;
  readonly isActive: boolean;
}

/** MÃºsculo asociado a un ejercicio (`ExerciseMuscleDto`); `role` 1 = primario, 2 = secundario. */
export interface ExerciseMuscleDto {
  readonly muscleId: string;
  readonly slug: string;
  readonly name: string;
  readonly role: 1 | 2;
  readonly isActive: boolean;
}

/** Ejercicio del catÃ¡logo (`ExerciseDto`). */
export interface Exercise {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly primaryMuscleId: string;
  readonly primaryMuscleSlug: string;
  readonly primaryMuscleName: string;
  readonly difficulty: ExerciseDifficulty;
  readonly equipments: readonly ExerciseEquipmentDto[];
  readonly muscles: readonly ExerciseMuscleDto[];
  /** Enlace de vÃ­deo si la API lo expone (no figura en el DTO documentado). */
  readonly videoUrl?: string | null;
}

/** Query del catÃ¡logo (`PaginationDto` + filtros soportados por la API). */
export interface GetExercisesQuery {
  readonly page?: number;
  readonly pageSize?: number;
  readonly name?: string;
  readonly difficulty?: ExerciseDifficulty;
  /** `id` real de `/api/muscles` (ANG-036/D1(a)); nunca un slug ni texto libre. */
  readonly muscleId?: string;
}

/**
 * Serie de la última sesión finalizada de un ejercicio
 * (`GET /api/exercises/latest-executions`, REQ-048).
 */
export interface ExerciseExecutionSet {
  readonly id: string;
  /** Número de serie persistido; los huecos se conservan. */
  readonly setNumber: number;
  readonly weight: number;
  readonly repetitions: number;
  /** Descanso persistido de la serie, en segundos. */
  readonly restDuration: number;
  readonly startedAt: string;
  readonly finishedAt: string;
}

/** Últimas series de un ejercicio; `sets` puede ser `[]` si no hay historial. */
export interface ExerciseLastExecution {
  readonly exerciseId: string;
  readonly sets: readonly ExerciseExecutionSet[];
}
