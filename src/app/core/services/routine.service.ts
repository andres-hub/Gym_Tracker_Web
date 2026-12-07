import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, first, map } from 'rxjs';

import { API_BASE_URL } from '../config/api-base-url.token';
import { resolveResult } from '../errors/result.helper';
import { PagedResult } from '../models/paged-result.model';
import { Result } from '../models/result.model';
import {
  AddRoutineExerciseRequest,
  CreateRoutineRequest,
  CreateRoutineResult,
  DeleteRoutineResult,
  GetMyRoutinesQuery,
  NextRoutine,
  ReorderRoutineExercisesRequest,
  ReorderRoutineExercisesResult,
  Routine,
  RoutineExercise,
  UpdateRoutineExerciseRequest,
  UpdateRoutineRequest,
  UpdateRoutineResult,
} from '../models/routine.model';

/** Tamaño máximo de página admitido por `GET /api/routines`. */
const LOOKUP_PAGE_SIZE = 100;

/**
 * Tope defensivo de páginas en la búsqueda por `id`: impide bucles si el
 * backend devolviera metadatos de paginación incoherentes.
 */
const MAX_LOOKUP_PAGES = 50;

/**
 * Rutinas del usuario autenticado — ANG-008 / ANG-009.
 *
 * `createRoutine` consume `POST /api/routines` y resuelve el envelope
 * `Result<Guid>`; `getMyRoutines` consume `GET /api/routines`, que devuelve
 * `PagedResult<Routine>` **directo** (sin `Result<T>`). El `authInterceptor`
 * añade el Bearer y el `errorInterceptor`/`ApiErrorService` centralizan los
 * errores.
 */
@Injectable({ providedIn: 'root' })
export class RoutineService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  /** Crea una rutina y devuelve su identificador. */
  createRoutine(
    payload: CreateRoutineRequest,
  ): Observable<CreateRoutineResult> {
    return this.http
      .post<Result<CreateRoutineResult>>(`${this.apiBaseUrl}/routines`, payload)
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Actualiza una rutina existente (`PUT /api/routines/{routineId}`).
   *
   * Es un reemplazo completo: el payload debe incluir los cinco campos. La
   * respuesta es `Result<Guid>` y `data` es el id de la rutina.
   */
  updateRoutine(
    routineId: string,
    payload: UpdateRoutineRequest,
  ): Observable<UpdateRoutineResult> {
    return this.http
      .put<Result<UpdateRoutineResult>>(
        `${this.apiBaseUrl}/routines/${routineId}`,
        payload,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Desactiva una rutina propia (`DELETE /api/routines/{routineId}`).
   *
   * Sin body ni query params; solo el path param. La respuesta es
   * `Result<Guid>` y `data` es el id de la rutina. El backend realiza una
   * desactivación lógica e idempotente: repetir la llamada devuelve `200`.
   */
  deleteRoutine(routineId: string): Observable<DeleteRoutineResult> {
    return this.http
      .delete<Result<DeleteRoutineResult>>(
        `${this.apiBaseUrl}/routines/${routineId}`,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Lista las rutinas propias con paginación y filtro opcional por nombre.
   * La respuesta del backend no está envuelta en `Result<T>`.
   */
  getMyRoutines(
    query: GetMyRoutinesQuery = {},
    context?: HttpContext,
  ): Observable<PagedResult<Routine>> {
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

    return this.http.get<PagedResult<Routine>>(`${this.apiBaseUrl}/routines`, {
      params,
      context,
    });
  }

  /**
   * Próximo entrenamiento recomendado (`GET /api/routines/next`, REQ-050).
   *
   * Sin parámetros: el backend usa la fecha local del servidor. Devuelve
   * `null` cuando no hay rutinas activas (200 con `data: null`), no un `404`.
   */
  getNextRoutine(context?: HttpContext): Observable<NextRoutine | null> {
    return this.http
      .get<Result<NextRoutine | null>>(`${this.apiBaseUrl}/routines/next`, {
        context,
      })
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Busca una rutina propia por `id` sobre el listado paginado (D2a).
   *
   * No existe `GET /api/routines/{routineId}`: este helper compone el contrato
   * existente (`pageSize=100`) y recorre páginas hasta encontrarla o agotarlas,
   * con un tope defensivo (`MAX_LOOKUP_PAGES`). Devuelve `null` si no existe.
   * La búsqueda se detiene en cuanto encuentra la rutina (no encadena más
   * peticiones) y no se repite si el resultado ya está disponible.
   */
  findMyRoutineById(routineId: string): Observable<Routine | null> {
    const fetchPage = (page: number) =>
      this.getMyRoutines({ page, pageSize: LOOKUP_PAGE_SIZE }).pipe(
        map((result) => ({ result, page })),
      );

    return fetchPage(1).pipe(
      expand(({ result, page }) => {
        const found = result.items.some((item) => item.id === routineId);

        if (found || page >= result.totalPages || page >= MAX_LOOKUP_PAGES) {
          return EMPTY;
        }

        return fetchPage(page + 1);
      }),
      map(
        ({ result }) =>
          result.items.find((item) => item.id === routineId) ?? null,
      ),
      first((routine) => routine !== null, null),
    );
  }

  /**
   * Lista los ejercicios configurados en una rutina (`Result<List<RoutineExerciseDto>>`).
   *
   * `context` es opcional y retrocompatible: la pantalla de sesión lo usa con
   * `skipGlobalErrorAlert()` para mostrar el error inline sin duplicar el modal
   * global (ANG-015). El 401 lo sigue gestionando el `errorInterceptor`.
   */
  getRoutineExercises(
    routineId: string,
    context?: HttpContext,
  ): Observable<RoutineExercise[]> {
    return this.http
      .get<Result<RoutineExercise[]>>(
        `${this.apiBaseUrl}/routines/${routineId}/exercises`,
        {
          context,
        },
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /** Agrega un ejercicio a la rutina y devuelve el id de la asociación. */
  addRoutineExercise(
    routineId: string,
    payload: AddRoutineExerciseRequest,
  ): Observable<string> {
    return this.http
      .post<Result<string>>(
        `${this.apiBaseUrl}/routines/${routineId}/exercises`,
        payload,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /** Actualiza la configuración de un ejercicio de la rutina. */
  updateRoutineExercise(
    routineId: string,
    routineExerciseId: string,
    payload: UpdateRoutineExerciseRequest,
  ): Observable<RoutineExercise> {
    return this.http
      .put<Result<RoutineExercise>>(
        `${this.apiBaseUrl}/routines/${routineId}/exercises/${routineExerciseId}`,
        payload,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /** Elimina un ejercicio de la rutina (la ruta real no incluye `routineId`). */
  deleteRoutineExercise(routineExerciseId: string): Observable<string> {
    return this.http
      .delete<Result<string>>(
        `${this.apiBaseUrl}/routines/exercises/${routineExerciseId}`,
      )
      .pipe(map((result) => resolveResult(result)));
  }

  /**
   * Reordena los ejercicios de una rutina (`PUT /api/routines/{routineId}/exercises/order`).
   *
   * El body debe contener **todos** los ejercicios actuales con `order` `1..n`
   * en la secuencia visual deseada; el servidor normaliza esos valores. La
   * respuesta es `Result<Guid>` y `data` es el `routineId` (no la lista).
   */
  reorderRoutineExercises(
    routineId: string,
    payload: ReorderRoutineExercisesRequest,
  ): Observable<ReorderRoutineExercisesResult> {
    return this.http
      .put<Result<ReorderRoutineExercisesResult>>(
        `${this.apiBaseUrl}/routines/${routineId}/exercises/order`,
        payload,
      )
      .pipe(map((result) => resolveResult(result)));
  }
}
