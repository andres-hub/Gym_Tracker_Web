import { AsyncPipe, formatNumber } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, inject } from '@angular/core';
import {
  BehaviorSubject,
  Observable,
  catchError,
  concat,
  forkJoin,
  map,
  of,
  shareReplay,
  switchMap,
} from 'rxjs';

import '../../core/utils/locale-es-co';
import {
  ActivityTime,
  CompletedWorkouts,
  TotalVolume,
} from '../../core/models/analytics.model';
import { AnalyticsService } from '../../core/services/analytics.service';
import { MascotArmsCrossedComponent } from '../../shared/components/mascot-arms-crossed/mascot-arms-crossed.component';
import { NextWorkoutCardComponent } from './components/next-workout-card/next-workout-card.component';
import { MetricCardComponent } from './components/metric-card/metric-card.component';
import {
  WeekdayBar,
  WeeklyFrequencyComponent,
} from './components/weekly-frequency/weekly-frequency.component';

/** Estado de carga/éxito/error de una consulta. */
export interface Loadable<T> {
  readonly status: 'loading' | 'success' | 'error';
  readonly data?: T;
}

/** Datos de la frecuencia semanal, incluido el delta opcional. */
export interface WeeklyProgress {
  readonly dates: readonly string[];
  readonly delta: number | null;
}

const WEEKDAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
const WEEKDAY_NAMES = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
] as const;

/**
 * Saludo según la hora local (0–23).
 * Función pura para poder probarla sin depender del reloj real.
 */
export function greetingForHour(hour: number): string {
  if (hour < 12) {
    return '¡Buenos días!';
  }
  if (hour < 19) {
    return '¡Buenas tardes!';
  }
  return '¡Buenas noches!';
}

/**
 * Convierte las fechas `yyyy-MM-dd` de `workout-progress` en barras L-D.
 * Se tratan como fecha pura UTC (sin conversión a la zona local) para no
 * desplazar el día respecto al backend.
 */
export function weekdayBars(dates: readonly string[]): readonly WeekdayBar[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];

  for (const value of dates) {
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      const index = (parsed.getUTCDay() + 6) % 7;
      counts[index] = (counts[index] ?? 0) + 1;
    }
  }

  return WEEKDAY_LABELS.map((label, index) => ({
    label,
    name: WEEKDAY_NAMES[index] ?? '',
    count: counts[index] ?? 0,
  }));
}

/** Fecha `yyyy-MM-dd` de la misma fecha de la semana anterior, en UTC. */
export function previousWeekDate(now: Date = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - 7);
  return date.toISOString().slice(0, 10);
}

/**
 * Pantalla principal (HOME) — ANG-007.
 *
 * Consume los cuatro endpoints de analítica con estados independientes por
 * tarjeta. Las consultas se reejecutan con `switchMap` sobre un `refresh$` por
 * métrica; no hay suscripciones manuales. El delta semanal usa una segunda
 * consulta a `workout-progress` para la semana anterior (D4).
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    AsyncPipe,
    MascotArmsCrossedComponent,
    NextWorkoutCardComponent,
    MetricCardComponent,
    WeeklyFrequencyComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent implements OnDestroy {
  private readonly analytics = inject(AnalyticsService);

  private readonly activityRefresh$ = new BehaviorSubject<void>(undefined);
  private readonly completedRefresh$ = new BehaviorSubject<void>(undefined);
  private readonly volumeRefresh$ = new BehaviorSubject<void>(undefined);
  private readonly weeklyRefresh$ = new BehaviorSubject<void>(undefined);

  /** Saludo del hero, calculado al entrar. */
  readonly greeting = greetingForHour(new Date().getHours());

  /** Estado de `activity-time`. */
  readonly activityState$: Observable<Loadable<ActivityTime>> = this.activityRefresh$.pipe(
    switchMap(() => this.loadActivity()),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Estado de `completed-workouts`. */
  readonly completedState$: Observable<Loadable<CompletedWorkouts>> = this.completedRefresh$.pipe(
    switchMap(() => this.loadCompleted()),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Estado de `total-volume`. */
  readonly volumeState$: Observable<Loadable<TotalVolume>> = this.volumeRefresh$.pipe(
    switchMap(() => this.loadVolume()),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Estado de `workout-progress` (semana actual + delta de la anterior). */
  readonly weeklyState$: Observable<Loadable<WeeklyProgress>> = this.weeklyRefresh$.pipe(
    switchMap(() => this.loadWeekly()),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  ngOnDestroy(): void {
    this.activityRefresh$.complete();
    this.completedRefresh$.complete();
    this.volumeRefresh$.complete();
    this.weeklyRefresh$.complete();
  }

  /** Reintenta la tarjeta de actividad. */
  retryActivity(): void {
    this.activityRefresh$.next();
  }

  /** Reintenta la tarjeta de entrenamientos. */
  retryCompleted(): void {
    this.completedRefresh$.next();
  }

  /** Reintenta la tarjeta de volumen. */
  retryVolume(): void {
    this.volumeRefresh$.next();
  }

  /** Reintenta el panel semanal. */
  retryWeekly(): void {
    this.weeklyRefresh$.next();
  }

  /** Barras L-D a partir de las fechas del endpoint. */
  bars(dates: readonly string[]): readonly WeekdayBar[] {
    return weekdayBars(dates);
  }

  /** Formato de horas con locale español. */
  formatHours(hours: number): string {
    return `${formatNumber(hours, 'es-CO', '1.0-2')} h`;
  }

  /** Formato de días activos. */
  formatDays(days: number): string {
    const value = formatNumber(days, 'es-CO', '1.0-0');
    return `${value} ${days === 1 ? 'día activo' : 'días activos'}`;
  }

  /** Formato de entrenamientos completados. */
  formatInteger(value: number): string {
    return formatNumber(value, 'es-CO', '1.0-0');
  }

  /** Formato de volumen con locale español. */
  formatVolume(kg: number): string {
    return `${formatNumber(kg, 'es-CO', '1.0-2')} kg`;
  }

  private loadActivity(): Observable<Loadable<ActivityTime>> {
    return concat(
      of<Loadable<ActivityTime>>({ status: 'loading' }),
      this.analytics.getActivityTime({ period: 'month' }).pipe(
        map((data): Loadable<ActivityTime> => ({ status: 'success', data })),
        catchError(() => of<Loadable<ActivityTime>>({ status: 'error' })),
      ),
    );
  }

  private loadCompleted(): Observable<Loadable<CompletedWorkouts>> {
    return concat(
      of<Loadable<CompletedWorkouts>>({ status: 'loading' }),
      this.analytics.getCompletedWorkouts({ period: 'month' }).pipe(
        map((data): Loadable<CompletedWorkouts> => ({ status: 'success', data })),
        catchError(() => of<Loadable<CompletedWorkouts>>({ status: 'error' })),
      ),
    );
  }

  private loadVolume(): Observable<Loadable<TotalVolume>> {
    return concat(
      of<Loadable<TotalVolume>>({ status: 'loading' }),
      this.analytics.getTotalVolume({ period: 'month' }).pipe(
        map((data): Loadable<TotalVolume> => ({ status: 'success', data })),
        catchError(() => of<Loadable<TotalVolume>>({ status: 'error' })),
      ),
    );
  }

  private loadWeekly(): Observable<Loadable<WeeklyProgress>> {
    const current$ = this.analytics.getWorkoutProgress({ period: 'week' });
    const previous$ = this.analytics
      .getWorkoutProgress({ period: 'week', date: previousWeekDate() })
      .pipe(
        map((data) => data.dates),
        catchError(() => of<readonly string[] | null>(null)),
      );

    return concat(
      of<Loadable<WeeklyProgress>>({ status: 'loading' }),
      forkJoin([current$, previous$]).pipe(
        map(
          ([current, previous]): Loadable<WeeklyProgress> => ({
            status: 'success',
            data: {
              dates: current.dates,
              delta: previous === null ? null : current.dates.length - previous.length,
            },
          }),
        ),
        catchError(() => of<Loadable<WeeklyProgress>>({ status: 'error' })),
      ),
    );
  }
}
