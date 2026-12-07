import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AnalyticsQuery } from '../../core/models/analytics.model';
import { ActiveWorkoutService } from '../../core/services/active-workout.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { RoutineService } from '../../core/services/routine.service';
import { ThemeService } from '../../core/services/theme.service';
import { WorkoutService } from '../../core/services/workout.service';
import {
  HomeComponent,
  greetingForHour,
  previousWeekDate,
  weekdayBars,
} from './home.component';

/**
 * Spec del Home — ANG-007.
 *
 * Cubre utilidades puras (saludo, barras, fecha anterior), renderizado de las
 * cuatro métricas, carga, error parcial, reintento y delta opcional.
 */
describe('HomeComponent', () => {
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let routineService: jasmine.SpyObj<RoutineService>;
  let workoutService: jasmine.SpyObj<WorkoutService>;
  let activeWorkoutService: jasmine.SpyObj<ActiveWorkoutService>;

  const currentWeek = ['2026-11-09', '2026-11-10', '2026-11-12', '2026-11-14'];
  const previousWeek = ['2026-11-02', '2026-11-03', '2026-11-04'];

  beforeEach(async () => {
    analytics = jasmine.createSpyObj<AnalyticsService>('AnalyticsService', [
      'getActivityTime',
      'getCompletedWorkouts',
      'getTotalVolume',
      'getWorkoutProgress',
    ]);

    analytics.getActivityTime.and.returnValue(of({ hours: 8.5, days: 12 }));
    analytics.getCompletedWorkouts.and.returnValue(of({ completedWorkouts: 16 }));
    analytics.getTotalVolume.and.returnValue(of({ totalVolumeKg: 12450 }));
    analytics.getWorkoutProgress.and.callFake((query: AnalyticsQuery = {}) =>
      query.date ? of({ dates: previousWeek }) : of({ dates: currentWeek }),
    );

    routineService = jasmine.createSpyObj<RoutineService>('RoutineService', [
      'getNextRoutine',
    ]);
    routineService.getNextRoutine.and.returnValue(of(null));
    workoutService = jasmine.createSpyObj<WorkoutService>('WorkoutService', [
      'startWorkout',
    ]);
    workoutService.startWorkout.and.returnValue(of('workout-1'));
    activeWorkoutService = jasmine.createSpyObj<ActiveWorkoutService>(
      'ActiveWorkoutService',
      ['refresh', 'setActiveFromStart', 'clear', 'isCurrent'],
      { active$: of(null) },
    );

    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: AnalyticsService, useValue: analytics },
        { provide: RoutineService, useValue: routineService },
        { provide: WorkoutService, useValue: workoutService },
        { provide: ActiveWorkoutService, useValue: activeWorkoutService },
        { provide: ThemeService, useValue: { theme$: of('light') } },
      ],
    }).compileComponents();
  });

  function create(): ComponentFixture<HomeComponent> {
    return TestBed.createComponent(HomeComponent);
  }

  it('calcula el saludo según la hora', () => {
    expect(greetingForHour(8)).toBe('¡Buenos días!');
    expect(greetingForHour(15)).toBe('¡Buenas tardes!');
    expect(greetingForHour(22)).toBe('¡Buenas noches!');
  });

  it('convierte fechas en barras de lunes a domingo', () => {
    const bars = weekdayBars(['2026-11-09', '2026-11-10', '2026-11-15']);

    expect(bars.map((bar) => bar.label)).toEqual(['L', 'M', 'X', 'J', 'V', 'S', 'D']);
    expect(bars.map((bar) => bar.count)).toEqual([1, 1, 0, 0, 0, 0, 1]);
  });

  it('calcula la fecha de la misma fecha de la semana anterior en UTC', () => {
    expect(previousWeekDate(new Date('2026-11-09T12:00:00Z'))).toBe('2026-11-02');
  });

  it('renderiza las métricas y la frecuencia semanal', async () => {
    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('h1').length).toBe(1);
    expect(text).toMatch(/¡Buen(os días|as tardes|as noches)!/);
    expect(text).toContain('8,5 h');
    expect(text).toContain('12 días activos');
    expect(text).toContain('Sesiones completadas');
    expect(text).toContain('12.450 kg');
    expect(text).toContain('4 sesiones');
    expect(text).toContain('+1 vs. semana anterior');
    expect(text).not.toContain('Rutina de hoy');
    expect(text).not.toContain('¡Empieza hoy!');
    expect(element.querySelector('app-weekly-frequency')).toBeTruthy();
  });

  it('muestra carga por tarjeta sin bloquear las demás', () => {
    const pending = new Subject<{ hours: number; days: number }>();
    analytics.getActivityTime.and.returnValue(pending);

    const fixture = create();
    fixture.detectChanges();

    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('app-metric-card');
    expect(cards[0].querySelector('app-spinner')).toBeTruthy();
    expect(cards[1].textContent).toContain('16');
  });

  it('muestra error parcial y permite reintentar la tarjeta', async () => {
    let calls = 0;
    analytics.getActivityTime.and.callFake(() => {
      calls += 1;
      return calls === 1
        ? throwError(() => new Error('network'))
        : of({ hours: 1.25, days: 1 });
    });

    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();

    let text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('No se pudieron cargar los datos.');
    expect(text).toContain('16');

    const retry = (fixture.nativeElement as HTMLElement).querySelector(
      'app-metric-card app-button button',
    ) as HTMLButtonElement;
    retry.click();
    fixture.detectChanges();
    await fixture.whenStable();

    text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('1,25 h');
    expect(text).toContain('1 día activo');
  });

  it('oculta el delta si falla la consulta de la semana anterior', async () => {
    analytics.getWorkoutProgress.and.callFake((query: AnalyticsQuery = {}) =>
      query.date ? throwError(() => new Error('network')) : of({ dates: currentWeek }),
    );

    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('4 sesiones');
    expect(text).not.toContain('vs. semana anterior');
  });

  it('muestra mensajes motivadores y barras vacías cuando no hay datos', async () => {
    analytics.getActivityTime.and.returnValue(of({ hours: 0, days: 0 }));
    analytics.getCompletedWorkouts.and.returnValue(of({ completedWorkouts: 0 }));
    analytics.getTotalVolume.and.returnValue(of({ totalVolumeKg: 0 }));
    analytics.getWorkoutProgress.and.returnValue(of({ dates: [] }));

    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const text = element.textContent ?? '';

    expect(text).toContain('¡Empieza hoy! Cada minuto de actividad cuenta.');
    expect(text).toContain('¡Tu primera sesión te espera! Es el momento de entrenar.');
    expect(text).toContain('Aún no hay volumen registrado. ¡Levanta tu primera serie!');
    expect(text).toContain('Aún no entrenaste esta semana. ¡Es el momento de empezar!');
    expect(text).not.toContain('0 h');
    expect(text).not.toContain('0 kg');
    expect(text).not.toContain('0 sesiones');
    expect(text).not.toContain('No se pudieron cargar los datos.');
    expect(element.querySelectorAll('.weekly__bar--filled').length).toBe(0);
  });
});
