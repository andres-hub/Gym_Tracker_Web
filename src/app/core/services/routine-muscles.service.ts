import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  EMPTY,
  Observable,
  catchError,
  expand,
  forkJoin,
  map,
  of,
  reduce,
  shareReplay,
  switchMap,
} from 'rxjs';

import { skipGlobalErrorAlert } from '../errors/alert-context';
import { SKIP_GLOBAL_LOADING } from '../interceptors/loading-context';
import { ExerciseService } from './exercise.service';
import { RoutineService } from './routine.service';

/**
 * Músculos que entrena una rutina, para iluminarlos en la mascota de la tarjeta.
 *
 * - Lee los ejercicios de la rutina y los cruza con el catálogo (que sí trae
 *   los `slug` de los músculos) mediante un mapa `exerciseId → slugs`.
 * - El catálogo se pide una sola vez por sesión y se comparte.
 * - Son peticiones decorativas: se ejecutan en segundo plano, sin overlay de
 *   carga ni alerta global de error. Si algo falla, devuelve `[]`.
 */
@Injectable({ providedIn: 'root' })
export class RoutineMusclesService {
  private readonly routines = inject(RoutineService);
  private readonly exercises = inject(ExerciseService);

  /** Catálogo completo `exerciseId → slugs`, compartido por sesión. */
  private catalog$?: Observable<ReadonlyMap<string, readonly string[]>>;

  /** `slug` únicos de los músculos de todos los ejercicios de la rutina. */
  muscles(routineId: string): Observable<readonly string[]> {
    const context = this.backgroundContext();

    return forkJoin({
      items: this.routines
        .getRoutineExercises(routineId, context)
        .pipe(catchError(() => of([]))),
      catalog: this.catalog(context),
    }).pipe(
      map(({ items, catalog }) => {
        const slugs = new Set<string>();
        for (const item of items) {
          for (const slug of catalog.get(item.exerciseId) ?? []) {
            slugs.add(slug);
          }
        }
        return [...slugs];
      }),
      catchError(() => of([])),
    );
  }

  /**
   * Músculos de la rutina de un entrenamiento del historial.
   *
   * `WorkoutSummary` no expone `routineId` (solo el nombre congelado al
   * iniciar), así que se resuelve la rutina actual por nombre exacto y se
   * reutiliza `muscles()`. Si la rutina se renombró o eliminó no hay match y
   * la mascota queda sin glow, sin romper el historial.
   */
  musclesForRoutineName(routineName: string): Observable<readonly string[]> {
    const name = routineName.trim();
    if (name.length === 0) {
      return of([]);
    }

    const context = this.backgroundContext();

    return this.routines.getMyRoutines({ name, pageSize: 100 }, context).pipe(
      map(
        (result) =>
          result.items.find(
            (routine) => routine.name.trim().toLowerCase() === name.toLowerCase(),
          ) ?? null,
      ),
      switchMap((routine) => (routine === null ? of([]) : this.muscles(routine.id))),
      catchError(() => of([])),
    );
  }

  private catalog(
    context: HttpContext,
  ): Observable<ReadonlyMap<string, readonly string[]>> {
    if (!this.catalog$) {
      this.catalog$ = this.exercises
        .getExercises({ page: 1, pageSize: 100 }, context)
        .pipe(
          expand((page) =>
            page.page < page.totalPages
              ? this.exercises.getExercises(
                  { page: page.page + 1, pageSize: 100 },
                  context,
                )
              : EMPTY,
          ),
          reduce(
            (acc, page) => {
              for (const exercise of page.items) {
                acc.set(
                  exercise.id,
                  exercise.muscles.map((muscle) => muscle.slug),
                );
              }
              return acc;
            },
            new Map<string, readonly string[]>(),
          ),
          catchError(() => of(new Map<string, readonly string[]>())),
          shareReplay(1),
        );
    }

    return this.catalog$;
  }

  private backgroundContext(): HttpContext {
    return skipGlobalErrorAlert().set(SKIP_GLOBAL_LOADING, true);
  }
}
