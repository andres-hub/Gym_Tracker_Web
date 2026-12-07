import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  Router,
  provideRouter,
  withDisabledInitialNavigation,
} from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { ActiveWorkout } from '../../core/models/workout.model';
import { ActiveWorkoutService } from '../../core/services/active-workout.service';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { AppLayoutComponent } from './app-layout.component';

@Component({ standalone: true, template: '' })
class BlankComponent {}

const WORKOUT_ID = '33333333-3333-4333-8333-333333333333';
const ROUTINE_ID = '55555555-5555-4555-8555-555555555555';

/**
 * Spec del layout autenticado — ampliación ANG-015 (T-ANG015-10).
 *
 * Verifica el refresco del activo al arrancar, en navegación y al recuperar el
 * foco, además de la integración del banner en el shell.
 */
describe('AppLayoutComponent', () => {
  let fixture: ComponentFixture<AppLayoutComponent>;
  let activeService: jasmine.SpyObj<ActiveWorkoutService>;
  let activeSubject: BehaviorSubject<ActiveWorkout | null>;
  let router: Router;

  const active: ActiveWorkout = {
    workoutId: WORKOUT_ID,
    routineId: ROUTINE_ID,
    routineName: 'Push A',
    startedAt: '2026-11-12T10:00:00.000Z',
  };

  beforeEach(async () => {
    activeSubject = new BehaviorSubject<ActiveWorkout | null>(null);
    activeService = jasmine.createSpyObj<ActiveWorkoutService>(
      'ActiveWorkoutService',
      ['refresh', 'setActiveFromStart', 'clear', 'isCurrent'],
      { active$: activeSubject.asObservable() },
    );
    activeService.refresh.and.returnValue(of(null));

    const authService = jasmine.createSpyObj<AuthService>('AuthService', ['logout']);
    const themeService = jasmine.createSpyObj<ThemeService>('ThemeService', ['toggleTheme'], {
      theme$: of('light'),
    });

    await TestBed.configureTestingModule({
      imports: [AppLayoutComponent],
      providers: [
        provideRouter(
          [
            { path: 'home', component: BlankComponent },
            { path: 'workouts', component: BlankComponent },
            { path: 'workouts/:workoutId', component: BlankComponent },
          ],
          withDisabledInitialNavigation(),
        ),
        { provide: ActiveWorkoutService, useValue: activeService },
        { provide: AuthService, useValue: authService },
        { provide: ThemeService, useValue: themeService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AppLayoutComponent);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  it('refresca el activo al arrancar el layout autenticado', () => {
    expect(activeService.refresh).toHaveBeenCalled();
  });

  it('refresca al recuperar el foco de la ventana', () => {
    activeService.refresh.calls.reset();

    window.dispatchEvent(new Event('focus'));

    expect(activeService.refresh).toHaveBeenCalledTimes(1);
  });

  it('refresca en cada NavigationEnd sin duplicar el banner', async () => {
    activeService.refresh.calls.reset();

    await router.navigateByUrl('/home');
    fixture.detectChanges();

    expect(activeService.refresh).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelectorAll('app-active-workout-banner').length).toBe(1);
  });

  it('proyecta el banner global junto al router-outlet', () => {
    activeSubject.next(active);
    fixture.detectChanges();

    const shell = fixture.nativeElement.querySelector('app-home-shell') as HTMLElement;
    expect(shell.querySelector('router-outlet')).not.toBeNull();
    expect(shell.querySelector('app-active-workout-banner')).not.toBeNull();
    expect(
      shell.querySelector('app-active-workout-banner .active-workout-banner'),
    ).not.toBeNull();
  });

  it('reserva espacio inferior solo cuando el banner es visible', async () => {
    activeSubject.next(active);
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector(
      '.app-layout__content',
    ) as HTMLElement;
    expect(content.classList).toContain('app-layout__content--with-banner');
    expect(getComputedStyle(content).paddingBottom).toBe('88px');

    // En la propia sesión del activo el banner se oculta: no debe reservarse.
    await router.navigateByUrl(`/workouts/${WORKOUT_ID}`);
    fixture.detectChanges();
    expect(content.classList).not.toContain('app-layout__content--with-banner');
    expect(getComputedStyle(content).paddingBottom).toBe('0px');

    // Al salir de la sesión reaparece el banner y vuelve el espacio.
    await router.navigateByUrl('/home');
    fixture.detectChanges();
    expect(content.classList).toContain('app-layout__content--with-banner');

    activeSubject.next(null);
    fixture.detectChanges();
    expect(content.classList).not.toContain('app-layout__content--with-banner');
  });

  it('reserva espacio en una sesión distinta cuando el banner sigue visible', async () => {
    activeSubject.next(active);
    await router.navigateByUrl('/workouts/99999999-9999-4999-8999-999999999999');
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector(
      '.app-layout__content',
    ) as HTMLElement;
    expect(content.classList).toContain('app-layout__content--with-banner');
  });
});
