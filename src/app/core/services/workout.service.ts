import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { API_BASE_URL } from '../config/api-base-url.token';
import { resolveResult } from '../errors/result.helper';
import { PagedResult } from '../models/paged-result.model';
import { Result } from '../models/result.model';
import {
  DeleteWorkoutResult,
  DeleteWorkoutSetResult,
  FinishWorkoutResult,
  GetWorkoutsQuery,
  RegisterWorkoutSetRequest,
  RegisterWorkoutSetResult,
  StartWorkoutRequest,
  StartWorkoutResult,
  UpdateWorkoutSetRequest,
  UpdateWorkoutSetResult,
  WorkoutExerciseDetail,
  WorkoutSummary,
} from '../models/workout.model';

/**
 * Entrenamientos — ANG-015.
 *
 * Consume los comandos reales del backend y el histórico paginado:
 *
 * - `startWorkout` → `POST /api/workouts` con `{ routineId }`.
 * - `registerSet`  → `POST /api/workouts/{workoutId}/sets` con los seis campos.
 * - `updateSet`    → `PUT /api/workouts/{workoutId}/sets/{setId}` con los seis
 *   campos (reemplazo completo) — corrección de una serie ya registrada.
 * - `deleteSet`    → `DELETE /api/workouts/{workoutId}/sets/{setId}` **sin body
 *   ni query params** - eliminación de una serie registrada (idempotente).
 * - `deleteWorkout` → `DELETE /api/workouts/{workoutId}` **sin body ni query
 *   params** - eliminación del entrenamiento activo y todas sus series.
 * - `finishWorkout` → `PATCH /api/workouts/{workoutId}/finish` **sin body**.
 * - `getWorkouts` → `GET /api/workouts?page&pageSize` (`PagedResult` directo,
 *   sin `Result<T>`) — ampliación ANG-015 (D15).
 * - `getWorkoutExercises` → `GET /api/workouts/{id}/exercises`
 *   (`Result<WorkoutExerciseDetail[]>`) — detalle de solo lectura ANG-018.
 *
 * No existe `GET` de cabecera del entrenamiento: el servicio no inventa
 * endpoints ni DTO. El `authInterceptor` añade el Bearer y `resolveResult`
 * convierte `success:false` en `BusinessError`. El servicio no conoce
 * `sessionStorage`/`localStorage` ni el estado de UI.
 */
@Injectable({ providedIn: 'root' })
export class WorkoutService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  /** Inicia un entrenamiento y devuelve `data` (`workoutId`). */
  startWorkout(payload: StartWorkoutRequest): Observable<StartWorkoutResult> {
    return this.http
      .post<Result<StartWorkoutResult>>(`${this.apiBaseUrl}/workouts`, payload)
      .pipe(map((result) => resolveResult(result)));
  }

  /** Registra una serie completada y devuelve `data` (`setId`). */
  registerSet(
    workoutId: string,
    payload: RegisterWorkoutSetRequest,
  ): Observable<RegisterWorkoutSetResult> {
    return this.http
      .post<Result<RegisterWorkoutSetResult>>(
        `${this.apiBaseUrl}/workouts/${workoutId}/sets`,
        payload,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Corrige una serie ya registrada (`PUT`, reemplazo completo) y devuelve
   * `data` (`setId`). Exige los mismos seis campos que el alta; `setId` y
   * `workoutId` no forman parte del body.
   */
  updateSet(
    workoutId: string,
    setId: string,
    payload: UpdateWorkoutSetRequest,
  ): Observable<UpdateWorkoutSetResult> {
    return this.http
      .put<Result<UpdateWorkoutSetResult>>(
        `${this.apiBaseUrl}/workouts/${workoutId}/sets/${setId}`,
        payload,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Elimina una serie registrada (`DELETE` **sin body ni query params**) y
   * devuelve `data` (`setId`). El backend responde `200` también si la serie ya
   * no existe o pertenece a otro entrenamiento (idempotente).
   */
  deleteSet(
    workoutId: string,
    setId: string,
  ): Observable<DeleteWorkoutSetResult> {
    return this.http
      .delete<Result<DeleteWorkoutSetResult>>(
        `${this.apiBaseUrl}/workouts/${workoutId}/sets/${setId}`,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Elimina el entrenamiento activo propio y todas sus series
   * (`DELETE /api/workouts/{workoutId}`, **sin body ni query params**) y
   * devuelve `data` (`workoutId`). El borrado es físico e irreversible. Un
   * workout inexistente o ajeno responde `404` y uno no activo `409`.
   */
  deleteWorkout(
    workoutId: string,
    context?: HttpContext,
  ): Observable<DeleteWorkoutResult> {
    return this.http
      .delete<Result<DeleteWorkoutResult>>(
        `${this.apiBaseUrl}/workouts/${workoutId}`,
        { context },
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Finaliza el entrenamiento (`PATCH` **sin body**) y devuelve `data`
   * (`workoutId`). El servidor pone `FinishedAt` y `Status`.
   */
  finishWorkout(workoutId: string): Observable<FinishWorkoutResult> {
    return this.http
      .patch<Result<FinishWorkoutResult>>(
        `${this.apiBaseUrl}/workouts/${workoutId}/finish`,
        null,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Histórico paginado de entrenamientos (`GET /api/workouts`) — D15.
   *
   * La respuesta es `PagedResult<WorkoutSummary>` **directo** (sin `Result<T>`)
   * y el backend la ordena por `startedAt` descendente. La detección del
   * activo la hace `ActiveWorkoutService`; `context` es opcional y
   * retrocompatible para exclusiones explícitas. Solo se envían los parámetros
   * definidos.
   */
  getWorkouts(
    query: GetWorkoutsQuery = {},
    context?: HttpContext,
  ): Observable<PagedResult<WorkoutSummary>> {
    let params = new HttpParams();

    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }
    if (query.pageSize !== undefined) {
      params = params.set('pageSize', query.pageSize);
    }
    if (query.from !== undefined) {
      params = params.set('from', query.from);
    }
    if (query.to !== undefined) {
      params = params.set('to', query.to);
    }

    return this.http.get<PagedResult<WorkoutSummary>>(
      `${this.apiBaseUrl}/workouts`,
      {
        params,
        context,
      },
    );
  }

  /**
   * Ejercicios y series realizadas (`GET /api/workouts/{id}/exercises`) —
   * ANG-018 (REQ-044).
   *
   * La respuesta es `Result<WorkoutExerciseDetail[]>` y `data` puede ser `[]`
   * (vacío real, no `404`). No hay query params ni body: el orden y los huecos
   * de `setNumber` los fija el backend y no se alteran en cliente. El `id` se
   * valida en la pantalla antes de llamar.
   */
  getWorkoutExercises(
    workoutId: string,
    context?: HttpContext,
  ): Observable<WorkoutExerciseDetail[]> {
    return this.http
      .get<Result<WorkoutExerciseDetail[]>>(
        `${this.apiBaseUrl}/workouts/${workoutId}/exercises`,
        { context },
      )
      .pipe(map((result) => resolveResult(result) ?? []));
  }
}
