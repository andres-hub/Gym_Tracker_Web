/**
 * Modelos de ANG-015 — iniciar entrenamiento y registrar series.
 *
 * Solo se modelan los campos que devuelven los contratos reales:
 * `POST /api/workouts`, `POST /api/workouts/{id}/sets` y
 * `PATCH /api/workouts/{workoutId}/finish` (docs/api/workouts.md y
 * docs/api/workout-sets.md). **No** existe `GET /api/workouts/{id}`,
 * `GET` de series ni `WorkoutSetDto`: los tipos de estado local de este
 * archivo son de UI/sesión, no DTO del backend.
 */

/** Cuerpo de `POST /api/workouts`: solo el id de la rutina propia y activa. */
export interface StartWorkoutRequest {
  readonly routineId: string;
}

/** `data` de `Result<Guid>`: id del entrenamiento. */
export type StartWorkoutResult = string;

/** Cuerpo de `POST /api/workouts/{id}/sets` (seis campos exactos). */
export interface RegisterWorkoutSetRequest {
  readonly exerciseId: string;
  readonly setNumber: number;
  readonly weight: number;
  readonly repetitions: number;
  /** ISO 8601 UTC (`toISOString()`). */
  readonly startedAt: string;
  /** ISO 8601 UTC (`toISOString()`); siempre posterior a `startedAt`. */
  readonly finishedAt: string;
}

/** `data` de `Result<Guid>`: id de la serie registrada. */
export type RegisterWorkoutSetResult = string;

/**
 * Cuerpo de `PUT /api/workouts/{id}/sets/{setId}`.
 *
 * Es un **reemplazo completo**: el backend exige los mismos seis campos que el
 * `POST` (`exerciseId`, `setNumber`, `weight`, `repetitions`, `startedAt`,
 * `finishedAt`). `restDuration` se recalcula en el servidor y no se envía.
 */
export type UpdateWorkoutSetRequest = RegisterWorkoutSetRequest;

/** `data` de `Result<Guid>`: id de la serie corregida. */
export type UpdateWorkoutSetResult = string;

/**
 * `data` de `Result<Guid>` de `DELETE /api/workouts/{workoutId}/sets/{setId}`.
 *
 * Es el `setId` recibido en la ruta. El endpoint es idempotente: responde `200`
 * también si la serie ya no existe o pertenece a otro entrenamiento.
 */
export type DeleteWorkoutSetResult = string;

/** `data` de `Result<Guid>` de `PATCH /api/workouts/{id}/finish`. */
export type FinishWorkoutResult = string;

/**
 * `data` de `Result<Guid>` de `DELETE /api/workouts/{id}`.
 *
 * Es el `workoutId` eliminado. Solo se permite sobre el entrenamiento activo y
 * propio; el workout y todas sus series se borran de forma irreversible.
 */
export type DeleteWorkoutResult = string;

/**
 * Fila del histórico de entrenamientos (`GET /api/workouts`) — ampliación
 * ANG-015 (D15). El contrato devuelve `PagedResult<WorkoutSummaryDto>` directo
 * (sin `Result<T>`), ordenado por `startedAt` descendente. El entrenamiento
 * activo es el más reciente con `status: 0` y `finishedAt: null`.
 */
export interface WorkoutSummary {
  readonly id: string;
  /** ISO 8601 UTC generado por el servidor. */
  readonly startedAt: string;
  readonly finishedAt: string | null;
  /** Snapshot del nombre de la rutina en el momento de iniciar. */
  readonly routineName: string;
  /** `0` = Active, `1` = Finished (enum serializado como entero). */
  readonly status: 0 | 1;
  readonly durationSeconds: number | null;
}

/** Query de `GET /api/workouts` (solo se envían los valores informados). */
export interface GetWorkoutsQuery {
  readonly page?: number;
  readonly pageSize?: number;
  readonly from?: string;
  readonly to?: string;
}

/**
 * Puntero local por usuario del entrenamiento iniciado en este navegador
 * (`localStorage`). Solo ids, nombre y fecha: nunca tokens ni datos sensibles.
 */
export interface ActiveWorkoutPointer {
  readonly workoutId: string;
  readonly routineId: string;
  readonly routineName: string;
  readonly startedAt: string;
}

/**
 * Entrenamiento activo resuelto para la UI.
 *
 * `routineId` puede ser `null` si el puntero local no coincide y la búsqueda
 * por nombre exacto no encuentra la rutina; en ese caso el acceso sigue
 * disponible para finalizar y volver.
 */
export interface ActiveWorkout {
  readonly workoutId: string;
  readonly routineId: string | null;
  readonly routineName: string;
  readonly startedAt: string;
}

/**
 * Estado local de una fila de serie. No es un DTO del backend: el servidor no
 * expone `Status` ni un listado de series.
 */
export type WorkoutSetStatus = 'pending' | 'saving' | 'completed' | 'error';

/**
 * Serie local persistible en `sessionStorage` (D8(b)).
 *
 * `setId` se conserva para la corrección con `PUT` (D11) y los valores
 * editados (`weight`, `repetitions`) junto con las marcas originales de la
 * serie (`startedAt`, `finishedAt`) se restauran al recargar para no perder
 * ediciones. Las entradas antiguas sin estos campos siguen siendo válidas.
 * Nunca contiene tokens ni datos sensibles.
 */
export interface WorkoutSetState {
  readonly exerciseId: string;
  readonly setNumber: number;
  status: WorkoutSetStatus;
  setId?: string;
  readonly weight?: number;
  readonly repetitions?: number;
  readonly startedAt?: string;
  readonly finishedAt?: string;
  /** Serie pendiente eliminada en local (no existe `DELETE` de series). */
  readonly removed?: true;
  /** Fila añadida desde la sesión (no venía en la configuración de la rutina). */
  readonly added?: true;
}

/**
 * Entrada de `sessionStorage` por entrenamiento (D8(b)).
 *
 * Es estado de UI de la pestaña actual, no una fuente de verdad ni un DTO:
 * no se reconcilia con el servidor y no sobrevive al cierre de la pestaña.
 */
export interface WorkoutSessionState {
  workoutId: string;
  routineId: string;
  routineName: string;
  startedAtLocal: string;
  currentExerciseIndex: number;
  sets: WorkoutSetState[];
}

/** Fila local de una serie prevista, construida desde `RoutineExercise`. */
export interface WorkoutSetRow {
  readonly setNumber: number;
  /** Editable mientras la serie está pendiente; se restaura al hidratar. */
  repetitions: number;
  /** Editable mientras la serie está pendiente; se restaura al hidratar. */
  weight: number;
  status: WorkoutSetStatus;
  setId: string | null;
  errorMessage: string | null;
  /** Marca original de la serie registrada (ISO 8601 UTC), si se conoce. */
  startedAt?: string;
  /** Marca original de la serie registrada (ISO 8601 UTC), si se conoce. */
  finishedAt?: string;
  /** Fila añadida desde la sesión (no venía en la configuración de la rutina). */
  readonly added?: true;
}

/** Fase del flujo guiado por temporizador de la sesión. */
export type WorkoutSessionPhase = 'prep' | 'executing' | 'rest' | 'exerciseComplete';

/** Progreso de un ejercicio para la barra segmentada (uno por slide). */
export interface WorkoutExerciseProgress {
  readonly id: string;
  readonly name: string;
  readonly completed: number;
  readonly total: number;
  readonly percent: number;
}

/** Ejercicio de la sesión con sus series locales (un slide del carrusel). */
export interface WorkoutExerciseSlide {
  readonly routineExerciseId: string;
  readonly exerciseId: string;
  readonly name: string;
  readonly series: number;
  readonly repetitions: number;
  readonly weight: number;
  readonly restTimeSeconds: number;
  readonly order: number;
  /**
   * `true` cuando el mismo `exerciseId` ya apareció antes en la sesión y la
   * numeración de series continúa (evita colisiones de la clave única
   * `(WorkoutId, ExerciseId, SetNumber)`).
   */
  readonly continuesNumbering: boolean;
  sets: WorkoutSetRow[];
}

/** Estado opcional que el listado envía al abrir la sesión (D2a). */
export interface WorkoutSessionNavigationState {
  readonly routineName?: string;
}

/** Estado que la sesión envía al resumen al finalizar. */
export interface WorkoutSummaryNavigationState {
  readonly routineName?: string;
}

/**
 * Serie realizada de `GET /api/workouts/{id}/exercises` (REQ-044) — ANG-018.
 *
 * Solo los campos del contrato real. `restDuration` y `durationSeconds` llegan
 * persistidos/calculados por el backend: la lectura no los recalcula.
 */
export interface WorkoutSetDetail {
  readonly id: string;
  readonly setNumber: number;
  /** Decimal persistido (`decimal(18,2)`) en la unidad usada al registrar. */
  readonly weight: number;
  readonly repetitions: number;
  /** Segundos persistidos; `0` es válido. */
  readonly restDuration: number;
  /** ISO 8601 (DateTimeOffset). */
  readonly startedAt: string;
  /** ISO 8601 (DateTimeOffset); el contrato no lo devuelve nullable. */
  readonly finishedAt: string;
  /** `(int)(finishedAt - startedAt).TotalSeconds`; no se recalcula. */
  readonly durationSeconds: number;
}

/**
 * Ejercicio ejecutado con sus series — ANG-018.
 *
 * El backend solo devuelve los ejercicios con al menos una serie registrada;
 * `sets` nunca es `null` y puede conservar huecos de `setNumber`.
 */
export interface WorkoutExerciseDetail {
  readonly exerciseId: string;
  /** Nombre vigente del catálogo (join con Exercises), no un snapshot. */
  readonly exerciseName: string;
  readonly sets: WorkoutSetDetail[];
}

/**
 * Estado que el historial envía al abrir el detalle (D1(b)) — ANG-018.
 *
 * `summary` puede faltar en una URL directa o una recarga sin `history.state`;
 * en ese caso la pantalla usa el encabezado genérico. `returnQuery` conserva
 * `page`/`from`/`to` del historial y `focusWorkoutId` la tarjeta de origen.
 *
 * `pageSize` conserva el tamaño de página ya calibrado del historial para que
 * la vuelta (con «Volver» o con el «Atrás» del navegador) no lo reinicie con el
 * valor por defecto ni lo recalibre al alza con las tarjetas de la página de
 * destino (D-01 de ANG-018). Es opcional: una URL directa no lo trae.
 *
 * `pageSizeLayout` son las dimensiones reales del contenedor de resultados
 * (`clientWidth`/`clientHeight`) con las que se calibró `pageSize`. La vuelta
 * solo conserva el tamaño mientras el layout siga siendo exactamente ese; si
 * el contenedor cambió de alto o de ancho (por ejemplo, un viewport reducido
 * mientras se veía el detalle), se recalibra con normalidad.
 */
export interface WorkoutDetailNavigationState {
  readonly summary?: WorkoutSummary;
  readonly returnQuery?: Readonly<Record<string, string>>;
  readonly focusWorkoutId?: string;
  /** `pageSize` calibrado del historial, acotado a `1..100`. */
  readonly pageSize?: number;
  /** Dimensiones reales del contenedor con las que se calibró `pageSize`. */
  readonly pageSizeLayout?: { readonly width: number; readonly height: number };
}
