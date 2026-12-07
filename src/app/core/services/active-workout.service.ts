import { Injectable, inject } from '@angular/core';
import {
  BehaviorSubject,
  Observable,
  catchError,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
} from 'rxjs';

import { skipGlobalErrorAlert } from '../errors/alert-context';
import { PagedResult } from '../models/paged-result.model';
import { Routine } from '../models/routine.model';
import {
  ActiveWorkout,
  ActiveWorkoutPointer,
  WorkoutSummary,
} from '../models/workout.model';
import { AuthService, AuthSession } from './auth.service';
import { RoutineService } from './routine.service';
import { TokenService } from './token.service';
import { WorkoutService } from './workout.service';

/** Tamaño de página usado al resolver la rutina por nombre (máximo del contrato). */
const ROUTINE_LOOKUP_PAGE_SIZE = 100;

/**
 * Entrenamiento activo global — ampliación ANG-015 (D14/D15).
 *
 * Fuente de verdad: `GET /api/workouts?page=1&pageSize=1`. El backend ordena por
 * `startedAt` descendente y garantiza un solo activo (`status: 0`), que es el
 * primer item. **No existe** endpoint de activo ni `GET /api/workouts/{id}`.
 *
 * El `routineId` no viene en el histórico, por lo que se resuelve con:
 * 1. un puntero `localStorage` por usuario (`gym-tracker.active-workout.<userId>`)
 *    validado y escrito al iniciar;
 * 2. respaldo por nombre exacto (case-insensitive) con
 *    `GET /api/routines?name=<routineName>&pageSize=100`;
 * 3. `routineId: null` si no se resuelve, sin bloquear el banner ni la
 *    finalización.
 *
 * Sin polling ni WebSocket: `refresh()` se llama al arrancar, al navegar, al
 * recuperar el foco, tras iniciar/finalizar y tras un `409`. Se deduplica en
 * vuelo, conserva el último estado ante errores de red y nunca guarda tokens.
 * Sus peticiones **cuentan en el loading global** y muestran el overlay, pero
 * llevan `skipGlobalErrorAlert()`: un fallo de refresco no abre la alerta
 * global porque es una consulta de fondo. Si `localStorage` falla, degrada sin
 * romper la detección por API.
 */
@Injectable({ providedIn: 'root' })
export class ActiveWorkoutService {
  private readonly workoutService = inject(WorkoutService);
  private readonly routineService = inject(RoutineService);
  private readonly tokenService = inject(TokenService);
  private readonly authService = inject(AuthService);

  private readonly activeSubject = new BehaviorSubject<ActiveWorkout | null>(
    null,
  );

  /** Estado compartido del entrenamiento activo (consumir con `async pipe`). */
  readonly active$: Observable<ActiveWorkout | null> =
    this.activeSubject.asObservable();

  private inFlight: Observable<ActiveWorkout | null> | null = null;
  private currentUserId: string | null = null;

  constructor() {
    this.currentUserId = this.resolveUserId();
    this.authService.session$.subscribe((session) =>
      this.handleSession(session),
    );
  }

  /**
   * Consulta el histórico y resuelve el activo. Deduplicado en vuelo: dos
   * llamadas simultáneas comparten una sola petición. Ante error de red/servidor
   * conserva el último estado conocido; `skipGlobalErrorAlert()` evita el modal
   * global, pero la petición sigue contando en el loading.
   */
  refresh(): Observable<ActiveWorkout | null> {
    const userId = this.resolveUserId();

    if (userId === null) {
      const previous = this.currentUserId;
      this.currentUserId = null;
      if (previous !== null) {
        this.removePointer(previous);
      }
      this.emit(null);
      return of(null);
    }

    this.currentUserId = userId;

    if (this.inFlight !== null) {
      return this.inFlight;
    }

    const request$ = this.workoutService
      .getWorkouts({ page: 1, pageSize: 1 }, skipGlobalErrorAlert())
      .pipe(
        switchMap((result) =>
          this.resolveActive(userId, result.items[0] ?? null),
        ),
        catchError(() => of(this.activeSubject.value)),
        finalize(() => {
          this.inFlight = null;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );

    this.inFlight = request$;
    return request$;
  }

  /**
   * Registra el entrenamiento recién iniciado (`200` de `POST /api/workouts`):
   * escribe el puntero del usuario y emite el activo de inmediato, sin esperar
   * a otra petición.
   */
  setActiveFromStart(
    workoutId: string,
    routineId: string | null,
    routineName: string,
  ): void {
    const userId = this.resolveUserId();
    const startedAt = new Date().toISOString();

    if (userId !== null) {
      this.currentUserId = userId;
      if (routineId !== null) {
        this.writePointer(userId, {
          workoutId,
          routineId,
          routineName,
          startedAt,
        });
      } else {
        this.removePointer(userId);
      }
    }

    this.emit({ workoutId, routineId, routineName, startedAt });
  }

  /**
   * Limpia el activo. Con `workoutId` solo actúa si coincide con el estado
   * actual o con el puntero (evita borrar otro entrenamiento por una respuesta
   * tardía). Sin argumento limpia siempre.
   */
  clear(workoutId?: string): void {
    const userId = this.resolveUserId() ?? this.currentUserId;
    const pointer = userId === null ? null : this.readPointer(userId);

    if (workoutId !== undefined) {
      const current = this.activeSubject.value;
      const matchesCurrent = current?.workoutId === workoutId;
      const matchesPointer = pointer?.workoutId === workoutId;

      if (!matchesCurrent && !matchesPointer) {
        return;
      }
    }

    if (userId !== null) {
      this.removePointer(userId);
    }

    this.emit(null);
  }

  /** ¿El `workoutId` es el activo conocido? */
  isCurrent(workoutId: string): boolean {
    return this.activeSubject.value?.workoutId === workoutId;
  }

  /** Resuelve el primer item del histórico en un activo (o `null`). */
  private resolveActive(
    userId: string,
    first: WorkoutSummary | null,
  ): Observable<ActiveWorkout | null> {
    // La sesión pudo cerrarse mientras la petición estaba en vuelo: no mezclar.
    if (this.resolveUserId() !== userId) {
      return of(null);
    }

    if (first === null || first.status !== 0) {
      this.removePointer(userId);
      return of(this.emit(null));
    }

    const workoutId = first.id;
    const routineName = first.routineName;
    const startedAt = first.startedAt;
    const pointer = this.readPointer(userId);

    if (pointer !== null && pointer.workoutId === workoutId) {
      return of(
        this.emit({
          workoutId,
          routineId: pointer.routineId,
          routineName: routineName || pointer.routineName,
          startedAt,
        }),
      );
    }

    // Puntero de otro entrenamiento (o inexistente): ya no sirve.
    if (pointer !== null) {
      this.removePointer(userId);
    }

    const lookupName = routineName.trim();
    if (lookupName.length === 0) {
      return of(
        this.emit({ workoutId, routineId: null, routineName, startedAt }),
      );
    }

    return this.routineService
      .getMyRoutines(
        { name: lookupName, pageSize: ROUTINE_LOOKUP_PAGE_SIZE },
        skipGlobalErrorAlert(),
      )
      .pipe(
        map((result: PagedResult<Routine>) => {
          const match =
            result.items.find(
              (routine) =>
                routine.name.trim().toLowerCase() === lookupName.toLowerCase(),
            ) ?? null;

          if (match !== null) {
            this.writePointer(userId, {
              workoutId,
              routineId: match.id,
              routineName,
              startedAt,
            });
            return this.emit({
              workoutId,
              routineId: match.id,
              routineName: routineName || match.name,
              startedAt,
            });
          }

          return this.emit({
            workoutId,
            routineId: null,
            routineName,
            startedAt,
          });
        }),
        catchError(() =>
          of(this.emit({ workoutId, routineId: null, routineName, startedAt })),
        ),
      );
  }

  /** Sesión: al cerrarse limpia el puntero anterior; al cambiar no mezcla. */
  private handleSession(session: AuthSession | null): void {
    if (session === null) {
      const previous = this.currentUserId;
      this.currentUserId = null;
      this.inFlight = null;

      if (previous !== null) {
        this.removePointer(previous);
      }

      this.emit(null);
      return;
    }

    if (this.currentUserId !== null && this.currentUserId !== session.userId) {
      this.emit(null);
    }

    this.currentUserId = session.userId;
  }

  private emit(value: ActiveWorkout | null): ActiveWorkout | null {
    if (!this.sameActive(this.activeSubject.value, value)) {
      this.activeSubject.next(value);
    }
    return value;
  }

  private sameActive(
    current: ActiveWorkout | null,
    next: ActiveWorkout | null,
  ): boolean {
    if (current === null || next === null) {
      return current === next;
    }

    return (
      current.workoutId === next.workoutId &&
      current.routineId === next.routineId &&
      current.routineName === next.routineName &&
      current.startedAt === next.startedAt
    );
  }

  /** `userId` del JWT; `null` sin token o sin claim. */
  private resolveUserId(): string | null {
    return this.tokenService.getClaims()?.userId ?? null;
  }

  private pointerKey(userId: string): string {
    return `gym-tracker.active-workout.${userId}`;
  }

  /** Lee y valida el puntero; un valor corrupto o ajeno se descarta en silencio. */
  private readPointer(userId: string): ActiveWorkoutPointer | null {
    try {
      const raw = localStorage.getItem(this.pointerKey(userId));
      if (raw === null) {
        return null;
      }

      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) {
        return null;
      }

      const value = parsed as Record<string, unknown>;
      const workoutId = value['workoutId'];
      const routineId = value['routineId'];
      const routineName = value['routineName'];
      const startedAt = value['startedAt'];

      if (
        typeof workoutId !== 'string' ||
        workoutId.length === 0 ||
        typeof routineId !== 'string' ||
        routineId.length === 0 ||
        typeof routineName !== 'string' ||
        typeof startedAt !== 'string' ||
        Number.isNaN(Date.parse(startedAt))
      ) {
        return null;
      }

      return { workoutId, routineId, routineName, startedAt };
    } catch {
      return null;
    }
  }

  /** Escribe solo los cuatro campos del puntero; nunca tokens. */
  private writePointer(userId: string, pointer: ActiveWorkoutPointer): void {
    try {
      localStorage.setItem(this.pointerKey(userId), JSON.stringify(pointer));
    } catch {
      // `localStorage` bloqueado/cuota: la API sigue siendo la fuente de verdad.
    }
  }

  private removePointer(userId: string): void {
    try {
      localStorage.removeItem(this.pointerKey(userId));
    } catch {
      // Degradación silenciosa.
    }
  }
}
