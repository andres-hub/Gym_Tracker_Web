/** Tipos de frecuencia admitidos por la UI (D7): sin programación se omite. */
export type FrequencyType = 1 | 2;

/**
 * Tipos de frecuencia que puede devolver `GET /api/routines`
 * (docs/api/get-my-routines.md): días específicos, cada X días u ocasional.
 */
export type RoutineFrequencyType = 1 | 2 | 3;

/**
 * Item del listado `GET /api/routines` (`RoutineDto`).
 * Los tres campos de frecuencia son nullable por retrocompatibilidad.
 */
export interface Routine {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly frequencyType: RoutineFrequencyType | null;
  readonly daysOfWeek: string | null;
  readonly intervalDays: number | null;
}

/** Query de `GET /api/routines` (PaginationDto + filtro opcional `name`). */
export interface GetMyRoutinesQuery {
  readonly page?: number;
  readonly pageSize?: number;
  readonly name?: string;
}

/** Días de la semana con la grafía exacta que exige `System.DayOfWeek`. */
export type RoutineDay =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

/** Orden canónico lunes → domingo. */
export const ROUTINE_DAYS: readonly {
  readonly value: RoutineDay;
  readonly label: string;
  readonly name: string;
}[] = [
  { value: 'Monday', label: 'L', name: 'lunes' },
  { value: 'Tuesday', label: 'M', name: 'martes' },
  { value: 'Wednesday', label: 'X', name: 'miércoles' },
  { value: 'Thursday', label: 'J', name: 'jueves' },
  { value: 'Friday', label: 'V', name: 'viernes' },
  { value: 'Saturday', label: 'S', name: 'sábado' },
  { value: 'Sunday', label: 'D', name: 'domingo' },
];

/** Cuerpo de `POST /api/routines` (docs/api/create-routine.md). */
export interface CreateRoutineRequest {
  readonly name: string;
  readonly frequencyType?: FrequencyType;
  readonly daysOfWeek?: string;
  readonly intervalDays?: number;
}

/** `data` de la respuesta `Result<Guid>`: identificador de la rutina. */
export type CreateRoutineResult = string;

/** `data` de `PUT /api/routines/{routineId}`: identificador de la rutina. */
export type UpdateRoutineResult = string;

/**
 * `data` de la respuesta `Result<Guid>` de `DELETE /api/routines/{routineId}`.
 *
 * El endpoint realiza una desactivación lógica e idempotente y devuelve el
 * `routineId`; la UI no reconstruye la tarjeta con este valor.
 */
export type DeleteRoutineResult = string;

/**
 * Cuerpo de `PUT /api/routines/{routineId}` (docs/api/update-routine.md).
 *
 * El `PUT` es un **reemplazo completo**: se envían siempre los cinco campos y
 * los no aplicables viajan como `null` explícito.
 */
export interface UpdateRoutineRequest {
  readonly name: string;
  readonly description: string | null;
  readonly frequencyType: RoutineFrequencyType | null;
  readonly daysOfWeek: string | null;
  readonly intervalDays: number | null;
}

/**
 * Item de `GET /api/routines/{routineId}/exercises` (`RoutineExerciseDto`).
 * Solo se modelan los campos que consume la UI.
 */
export interface RoutineExercise {
  readonly id: string;
  readonly routineId: string;
  readonly routine: string;
  readonly exerciseId: string;
  readonly exercise: string;
  readonly videoLink: string | null;
  readonly animationLink: string | null;
  /** `sets` del DTO real (`RoutineExerciseDto.Sets`), número de series. */
  readonly sets: number;
  readonly repetitions: number;
  readonly weight: number;
  readonly restTimeSeconds: number;
  readonly order: number;
}

/** Cuerpo de `POST /api/routines/{routineId}/exercises`. */
export interface AddRoutineExerciseRequest {
  readonly exerciseId: string;
  /** `sets` es el nombre real del campo en el body (REQ-042). */
  readonly sets: number;
  readonly repetitions: number;
  readonly weight: number;
  readonly restTimeSeconds: number;
}

/** Cuerpo de `PUT /api/routines/{routineId}/exercises/{routineExerciseId}`. */
export interface UpdateRoutineExerciseRequest {
  /** `sets` es el nombre real del campo en el body (REQ-042). */
  readonly sets: number;
  readonly repetitions: number;
  readonly weight: number;
  readonly restTimeSeconds: number;
}

/** Item del body de `PUT /api/routines/{routineId}/exercises/order`. */
export interface RoutineExerciseOrder {
  readonly routineExerciseId: string;
  readonly order: number;
}

/**
 * Cuerpo del reordenamiento: lista **completa** de ejercicios de la rutina en
 * la nueva secuencia. `order` es una señal de secuencia (`1..n`); el servidor
 * lo normaliza antes de persistirlo.
 */
export interface ReorderRoutineExercisesRequest {
  readonly items: readonly RoutineExerciseOrder[];
}

/** `data` de la respuesta `Result<Guid>`: identificador de la rutina. */
export type ReorderRoutineExercisesResult = string;

/** Próximo entrenamiento recomendado (`GET /api/routines/next`, REQ-050). */
export interface NextRoutine {
  readonly id: string;
  readonly name: string;
}

/** Resumen de la rutina creada que viaja al paso 2 (D2/D7). */
export interface RoutineSummaryState {
  readonly routineName: string;
  readonly frequencyType: FrequencyType | null;
  readonly daysOfWeek: string | null;
  readonly intervalDays: number | null;
}

/** Rutina completa que el listado entrega al paso 1 de edición (D2a). */
export interface RoutineEditNavigationState {
  readonly routine: Routine;
}

/**
 * Resumen que viaja del paso 1 al paso 2 en edición (D3b/D5a).
 *
 * Amplía `RoutineSummaryState` para admitir `frequencyType = 3` (Occasional) y
 * conservar la descripción editable (D4b).
 */
export interface RoutineEditSummaryState extends Omit<RoutineSummaryState, 'frequencyType'> {
  readonly description: string | null;
  readonly frequencyType: RoutineFrequencyType | null;
}
