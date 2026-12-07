import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, filter, map } from 'rxjs';

import { ActiveWorkout } from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';

/**
 * ¿La URL corresponde a la sesión del entrenamiento indicado?
 *
 * Ignora query string, fragmento y barras finales. Se comparte con
 * `AppLayoutComponent` para que el espacio reservado al banner use exactamente
 * la misma condición de visibilidad.
 */
export function isWorkoutSessionRoute(url: string, workoutId: string): boolean {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '');
  return path === `/workouts/${workoutId}`;
}

/**
 * Banner global del entrenamiento activo — ampliación ANG-015 (D14).
 *
 * Tarjeta fija en la parte inferior de todas las pantallas autenticadas,
 * alimentada por `ActiveWorkoutService`. Se oculta cuando no hay activo o
 * cuando la ruta actual es la sesión de ese mismo entrenamiento. El botón
 * Continuar navega a `/workouts/<workoutId>` con `routineId` si se conoce; si
 * no, abre la sesión sin ejercicios pero con Finalizar/Volver.
 *
 * `role="status"` + `aria-live="polite"` anuncian el cambio sin robar el foco.
 */
@Component({
  selector: 'app-active-workout-banner',
  standalone: true,
  imports: [AsyncPipe],
  templateUrl: './active-workout-banner.component.html',
  styleUrl: './active-workout-banner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveWorkoutBannerComponent {
  private readonly activeWorkoutService = inject(ActiveWorkoutService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly currentUrl$ = new BehaviorSubject<string>(this.router.url);

  /** Activo a pintar; `null` si no hay o si ya estamos en su sesión. */
  readonly visible$: Observable<ActiveWorkout | null> = combineLatest([
    this.activeWorkoutService.active$,
    this.currentUrl$,
  ]).pipe(
    map(([active, url]) =>
      active !== null && !isWorkoutSessionRoute(url, active.workoutId) ? active : null,
    ),
  );

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => this.currentUrl$.next(event.urlAfterRedirects || event.url));
  }

  /** Navega a la sesión activa conservando el `routineId` cuando se conoce. */
  continueWorkout(active: ActiveWorkout): void {
    void this.router.navigate(['/workouts', active.workoutId], {
      queryParams: active.routineId === null ? {} : { routineId: active.routineId },
      state: { routineName: active.routineName },
    });
  }
}
