import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { ApiErrorService } from '../../../../core/errors/api-error.service';
import { skipBackgroundRequest } from '../../../../core/interceptors/loading-context';
import { NextRoutine } from '../../../../core/models/routine.model';
import { ActiveWorkout } from '../../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../../core/services/active-workout.service';
import { RoutineService } from '../../../../core/services/routine.service';
import { WorkoutService } from '../../../../core/services/workout.service';

/**
 * Botón flotante «Siguiente entrenamiento» del Home — REQ-050.
 *
 * Consume `GET /api/routines/next` y ofrece empezar esa rutina con el mismo
 * flujo que el listado de rutinas (`POST /api/workouts` + navegación a la
 * sesión). Si ya hay un entrenamiento activo, no permite iniciar otro y ofrece
 * continuar el existente. No inventa endpoints ni estados.
 */
@Component({
  selector: 'app-next-workout-card',
  standalone: true,
  templateUrl: './next-workout-card.component.html',
  styleUrl: './next-workout-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NextWorkoutCardComponent implements OnInit {
  loading = true;
  error = false;
  routine: NextRoutine | null = null;
  activeWorkout: ActiveWorkout | null = null;
  starting = false;
  startError = '';

  private readonly routineService = inject(RoutineService);
  private readonly workoutService = inject(WorkoutService);
  private readonly activeWorkoutService = inject(ActiveWorkoutService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    this.activeWorkoutService.active$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((active) => {
        this.activeWorkout = active;
        this.cdr.markForCheck();
      });
  }

  ngOnInit(): void {
    this.load();
  }

  get hasActiveWorkout(): boolean {
    return this.activeWorkout !== null;
  }

  /** El botón flotante solo aparece con una rutina disponible. */
  get showFab(): boolean {
    return !this.loading && !this.error && this.routine !== null;
  }

  get fabLabel(): string {
    if (this.hasActiveWorkout) {
      return 'Continuar entrenamiento';
    }

    return `Empezar rutina: ${this.routine?.name ?? ''}`.trim();
  }

  /** `false` mientras carga, con error, sin rutina, iniciando o con activo. */
  get canStart(): boolean {
    return (
      this.routine !== null &&
      !this.loading &&
      !this.error &&
      !this.starting &&
      !this.hasActiveWorkout
    );
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.routine = null;
    this.startError = '';
    this.cdr.markForCheck();

    this.routineService
      .getNextRoutine(skipBackgroundRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (routine) => {
          this.routine = routine;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.loading = false;
          this.error = true;
          this.cdr.markForCheck();
        },
      });
  }

  start(): void {
    const routine = this.routine;
    if (routine === null || !this.canStart) {
      return;
    }

    this.starting = true;
    this.startError = '';
    this.cdr.markForCheck();

    this.workoutService
      .startWorkout({ routineId: routine.id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workoutId) => {
          this.starting = false;
          this.activeWorkoutService.setActiveFromStart(
            workoutId,
            routine.id,
            routine.name,
          );
          void this.router.navigate(['/workouts', workoutId], {
            queryParams: { routineId: routine.id },
            state: { routineName: routine.name },
          });
        },
        error: (error: unknown) => {
          this.starting = false;
          this.handleStartError(error);
        },
      });
  }

  continueActive(): void {
    const active = this.activeWorkout;
    if (active === null || active.routineId === null) {
      return;
    }

    void this.router.navigate(['/workouts', active.workoutId], {
      queryParams: { routineId: active.routineId },
      state: { routineName: active.routineName },
    });
  }

  /** Acción del botón flotante: empezar o continuar según el estado. */
  fabAction(): void {
    if (this.hasActiveWorkout) {
      this.continueActive();
      return;
    }

    this.start();
  }

  private handleStartError(error: unknown): void {
    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'validation') {
      this.startError =
        apiError.errors.length > 0
          ? apiError.errors.join(' · ')
          : apiError.message;
      this.cdr.markForCheck();
      return;
    }

    if (apiError.kind === 'business') {
      this.startError = apiError.message;
      if (apiError.status === 409) {
        // El backend confirma que hay otra sesión activa: refrescar el estado
        // para ofrecer «Continuar» sin un modal duplicado.
        this.activeWorkoutService
          .refresh()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe();
      }
      this.cdr.markForCheck();
    }
    // 500/red/401: el canal global informa; no se pinta un error duplicado.
  }
}


