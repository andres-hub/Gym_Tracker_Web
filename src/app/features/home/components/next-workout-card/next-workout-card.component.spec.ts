import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  withDisabledInitialNavigation,
} from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { SKIP_GLOBAL_ERROR_ALERT } from '../../../../core/errors/alert-context';
import { SKIP_GLOBAL_LOADING } from '../../../../core/interceptors/loading-context';
import { NextRoutine } from '../../../../core/models/routine.model';
import { ActiveWorkout } from '../../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../../core/services/active-workout.service';
import { RoutineService } from '../../../../core/services/routine.service';
import { WorkoutService } from '../../../../core/services/workout.service';
import { NextWorkoutCardComponent } from './next-workout-card.component';

const ROUTINE: NextRoutine = { id: 'routine-1', name: 'Pecho' };

describe('NextWorkoutCardComponent', () => {
  let fixture: ComponentFixture<NextWorkoutCardComponent>;
  let component: NextWorkoutCardComponent;
  let routineService: jasmine.SpyObj<RoutineService>;
  let workoutService: jasmine.SpyObj<WorkoutService>;
  let activeWorkoutService: jasmine.SpyObj<ActiveWorkoutService>;
  let activeSubject: BehaviorSubject<ActiveWorkout | null>;
  let router: Router;

  async function setup(next: NextRoutine | null = ROUTINE): Promise<void> {
    routineService = jasmine.createSpyObj<RoutineService>('RoutineService', [
      'getNextRoutine',
    ]);
    routineService.getNextRoutine.and.returnValue(of(next));
    workoutService = jasmine.createSpyObj<WorkoutService>('WorkoutService', [
      'startWorkout',
    ]);
    workoutService.startWorkout.and.returnValue(of('workout-1'));

    activeSubject = new BehaviorSubject<ActiveWorkout | null>(null);
    activeWorkoutService = jasmine.createSpyObj<ActiveWorkoutService>(
      'ActiveWorkoutService',
      ['refresh', 'setActiveFromStart', 'clear', 'isCurrent'],
      { active$: activeSubject.asObservable() },
    );
    activeWorkoutService.refresh.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      imports: [NextWorkoutCardComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: RoutineService, useValue: routineService },
        { provide: WorkoutService, useValue: workoutService },
        { provide: ActiveWorkoutService, useValue: activeWorkoutService },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    fixture = TestBed.createComponent(NextWorkoutCardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function fab(): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector(
      '.next-workout__fab',
    ) as HTMLButtonElement | null;
  }

  it('carga la rutina recomendada y muestra el botón flotante para empezar', async () => {
    await setup();

    expect(component.routine).toEqual(ROUTINE);
    expect(component.loading).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Pecho');
    expect(fixture.nativeElement.textContent).toContain(
      'Siguiente entrenamiento',
    );
    expect(fab()).not.toBeNull();
    expect(fab()?.getAttribute('aria-label')).toBe('Empezar rutina: Pecho');

    const context = routineService.getNextRoutine.calls.mostRecent()
      .args[0] as HttpContext;
    expect(context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    expect(context.get(SKIP_GLOBAL_LOADING)).toBeTrue();
  });

  it('inicia la rutina desde el botón flotante y navega a la sesión', async () => {
    await setup();

    fab()?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(workoutService.startWorkout).toHaveBeenCalledOnceWith({
      routineId: ROUTINE.id,
    });
    expect(activeWorkoutService.setActiveFromStart).toHaveBeenCalledOnceWith(
      'workout-1',
      ROUTINE.id,
      ROUTINE.name,
    );
    expect(router.navigate).toHaveBeenCalledOnceWith(
      ['/workouts', 'workout-1'],
      {
        queryParams: { routineId: ROUTINE.id },
        state: { routineName: ROUTINE.name },
      },
    );
  });

  it('sin rutinas activas oculta el botón flotante', async () => {
    await setup(null);

    expect(component.routine).toBeNull();
    expect(fab()).toBeNull();
    expect(fixture.nativeElement.textContent?.trim()).toBe('');
  });

  it('si falla la carga no muestra el botón flotante', async () => {
    await setup();

    routineService.getNextRoutine.and.returnValue(
      throwError(() => new Error('network')),
    );
    component.load();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.error).toBeTrue();
    expect(fab()).toBeNull();
  });

  it('con un entrenamiento activo no inicia otro y ofrece continuar', async () => {
    await setup();
    activeSubject.next({
      workoutId: 'active-1',
      routineId: 'routine-active',
      routineName: 'Pierna',
      startedAt: new Date().toISOString(),
    });
    fixture.detectChanges();

    expect(fab()).not.toBeNull();
    expect(fab()?.getAttribute('aria-label')).toBe('Continuar entrenamiento');
    expect(fixture.nativeElement.textContent).toContain(
      'Entrenamiento en curso',
    );
    expect(fixture.nativeElement.textContent).toContain('Pierna');

    fab()?.click();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts', 'active-1'], {
      queryParams: { routineId: 'routine-active' },
      state: { routineName: 'Pierna' },
    });
    expect(workoutService.startWorkout).not.toHaveBeenCalled();
  });

  it('un 409 muestra el conflicto inline y refresca el activo', async () => {
    await setup();
    workoutService.startWorkout.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            statusText: 'Conflict',
            error: {
              success: false,
              message: 'Ya hay un entrenamiento en curso',
            },
          }),
      ),
    );

    component.start();
    fixture.detectChanges();

    expect(component.startError).toBe('Ya hay un entrenamiento en curso');
    expect(activeWorkoutService.refresh).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});

