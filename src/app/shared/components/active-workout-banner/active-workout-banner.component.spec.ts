import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';

import { ActiveWorkout } from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';
import { ActiveWorkoutBannerComponent } from './active-workout-banner.component';

const WORKOUT_ID = '33333333-3333-4333-8333-333333333333';
const ROUTINE_ID = '55555555-5555-4555-8555-555555555555';

function active(overrides: Partial<ActiveWorkout> = {}): ActiveWorkout {
  return {
    workoutId: WORKOUT_ID,
    routineId: ROUTINE_ID,
    routineName: 'Push A',
    startedAt: '2026-11-12T10:00:00.000Z',
    ...overrides,
  };
}

describe('ActiveWorkoutBannerComponent', () => {
  let fixture: ComponentFixture<ActiveWorkoutBannerComponent>;
  let activeSubject: BehaviorSubject<ActiveWorkout | null>;
  let events: Subject<NavigationEnd>;
  let router: jasmine.SpyObj<Router>;

  beforeEach(async () => {
    activeSubject = new BehaviorSubject<ActiveWorkout | null>(null);
    events = new Subject<NavigationEnd>();

    const routerStub = {
      url: '/home',
      events: events.asObservable(),
      navigate: jasmine.createSpy('navigate').and.returnValue(Promise.resolve(true)),
    };
    router = routerStub as unknown as jasmine.SpyObj<Router>;

    const activeService = {
      active$: activeSubject.asObservable(),
    } as unknown as ActiveWorkoutService;

    await TestBed.configureTestingModule({
      imports: [ActiveWorkoutBannerComponent],
      providers: [
        { provide: Router, useValue: routerStub },
        { provide: ActiveWorkoutService, useValue: activeService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ActiveWorkoutBannerComponent);
    fixture.detectChanges();
  });

  function banner(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.active-workout-banner') as HTMLElement | null;
  }

  function button(): HTMLButtonElement {
    return fixture.nativeElement.querySelector(
      '.active-workout-banner__button',
    ) as HTMLButtonElement;
  }

  it('no pinta nada sin entrenamiento activo', () => {
    expect(banner()).toBeNull();
  });

  it('muestra la tarjeta con nombre, estado accesible y botón de 44 px', () => {
    activeSubject.next(active());
    fixture.detectChanges();

    const element = banner();
    expect(element).not.toBeNull();
    expect(element?.textContent).toContain('Entrenamiento en curso');
    expect(element?.textContent).toContain('Push A');
    expect(element?.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe('polite');

    const target = button();
    expect(target.getAttribute('aria-label')).toBe('Continuar entrenamiento con Push A');
    expect(target.textContent).toContain('Continuar');
    expect(getComputedStyle(target).minWidth).toBe('44px');
    expect(getComputedStyle(target).minHeight).toBe('44px');
  });

  it('navega con el routineId resuelto y el nombre en el estado', () => {
    activeSubject.next(active());
    fixture.detectChanges();

    button().click();

    expect(router.navigate).toHaveBeenCalledOnceWith(['/workouts', WORKOUT_ID], {
      queryParams: { routineId: ROUTINE_ID },
      state: { routineName: 'Push A' },
    });
  });

  it('sin routineId abre la sesión sin query (permite finalizar)', () => {
    activeSubject.next(active({ routineId: null }));
    fixture.detectChanges();

    button().click();

    expect(router.navigate).toHaveBeenCalledOnceWith(['/workouts', WORKOUT_ID], {
      queryParams: {},
      state: { routineName: 'Push A' },
    });
  });

  it('se oculta en la ruta de la sesión activa y reaparece al salir', () => {
    activeSubject.next(active());
    events.next(new NavigationEnd(1, `/workouts/${WORKOUT_ID}?routineId=${ROUTINE_ID}`, `/workouts/${WORKOUT_ID}?routineId=${ROUTINE_ID}`));
    fixture.detectChanges();

    expect(banner()).toBeNull();

    events.next(new NavigationEnd(2, '/routines', '/routines'));
    fixture.detectChanges();

    expect(banner()).not.toBeNull();
  });

  it('oculta el banner de otro entrenamiento en una sesión distinta', () => {
    activeSubject.next(active());
    events.next(new NavigationEnd(1, '/workouts/otro-id', '/workouts/otro-id'));
    fixture.detectChanges();

    expect(banner()).not.toBeNull();
  });

  it('se actualiza cuando finaliza el activo', () => {
    activeSubject.next(active());
    fixture.detectChanges();
    expect(banner()).not.toBeNull();

    activeSubject.next(null);
    fixture.detectChanges();

    expect(banner()).toBeNull();
  });
});
