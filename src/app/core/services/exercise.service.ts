import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';

import { API_BASE_URL } from '../config/api-base-url.token';
import { skipGlobalErrorAlert } from '../errors/alert-context';
import { resolveResult } from '../errors/result.helper';
import { SKIP_GLOBAL_LOADING } from '../interceptors/loading-context';
import {
  Exercise,
  ExerciseLastExecution,
  GetExercisesQuery,
} from '../models/exercise.model';
import { PagedResult } from '../models/paged-result.model';
import { Result } from '../models/result.model';

/**
 * Catálogo de ejercicios — ANG-011 / ANG-026 / ANG-036.
 *
 * - `getExercises` consume `GET /api/exercises`, que devuelve
 *   `PagedResult<Exercise>` **directo** (sin `Result<T>`). Filtros soportados
 *   por la API: `name`, `difficulty` y `muscleId` (ANG-036; el id real de
 *   `/api/muscles`). El filtro por equipo (`equipmentId`) queda fuera de esta
 *   versión.
 * - `getExerciseById` consume `GET /api/exercises/{id}`, que devuelve
 *   `Result<Exercise>`; el envelope se resuelve con `resolveResult`.
 */
@Injectable({ providedIn: 'root' })
export class ExerciseService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  /** Lista el catálogo con paginación y filtros opcionales. */
  getExercises(
    query: GetExercisesQuery = {},
    context?: HttpContext,
  ): Observable<PagedResult<Exercise>> {
    let params = new HttpParams();

    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }
    if (query.pageSize !== undefined) {
      params = params.set('pageSize', query.pageSize);
    }

    const name = query.name?.trim();
    if (name) {
      params = params.set('name', name);
    }
    if (query.difficulty !== undefined) {
      params = params.set('difficulty', query.difficulty);
    }

    const muscleId = query.muscleId?.trim();
    if (muscleId) {
      params = params.set('muscleId', muscleId);
    }

    return this.http.get<PagedResult<Exercise>>(`${this.apiBaseUrl}/exercises`, {
      params,
      context,
    });
  }

  /** Detalle de un ejercicio por identificador. */
  getExerciseById(id: string, context?: HttpContext): Observable<Exercise> {
    return this.http
      .get<Result<Exercise>>(`${this.apiBaseUrl}/exercises/${id}`, { context })
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Últimas series de la última sesión finalizada por ejercicio
   * (`GET /api/exercises/latest-executions`, REQ-048).
   *
   * Es una consulta de referencia para la sesión: deduplica y acota los ids,
   * envía `exerciseIds` repetidos y se ejecuta en segundo plano, sin abrir la
   * alerta de error ni el overlay global de carga. Un fallo devuelve `[]`.
   */
  getLatestExecutions(
    exerciseIds: readonly string[],
    context?: HttpContext,
  ): Observable<ExerciseLastExecution[]> {
    const ids = [
      ...new Set(
        exerciseIds
          .map((id) => id.trim())
          .filter((id) => id.length > 0),
      ),
    ].slice(0, 100);

    if (ids.length === 0) {
      return of([]);
    }

    let params = new HttpParams();
    for (const id of ids) {
      params = params.append('exerciseIds', id);
    }

    const background =
      context ?? skipGlobalErrorAlert().set(SKIP_GLOBAL_LOADING, true);

    return this.http
      .get<Result<ExerciseLastExecution[]>>(
        `${this.apiBaseUrl}/exercises/latest-executions`,
        { params, context: background },
      )
      .pipe(map((result) => resolveResult(result) ?? []));
  }

  /**
   * `slug` de un ejercicio a partir de su id (con caché por sesión).
   *
   * Lo usan pantallas que solo reciben `exerciseId` (por ejemplo las tarjetas
   * de una rutina) y necesitan resolver la animación. Si el ejercicio no
   * existe o la petición falla, devuelve `null` sin romper la pantalla.
   */
  getSlug(exerciseId: string): Observable<string | null> {
    const cached = this.slugCache.get(exerciseId);
    if (cached) {
      return cached;
    }

    const request$ = this.getExerciseById(exerciseId, skipGlobalErrorAlert()).pipe(
      map((exercise) => exercise.slug),
      catchError(() => of(null)),
      shareReplay(1),
    );

    this.slugCache.set(exerciseId, request$);
    return request$;
  }

  /** Caché `exerciseId → slug` compartida por sesión. */
  private readonly slugCache = new Map<string, Observable<string | null>>();
}
