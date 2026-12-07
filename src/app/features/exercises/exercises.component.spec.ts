import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Exercise } from '../../core/models/exercise.model';
import { PagedResult } from '../../core/models/paged-result.model';
import { ExerciseService } from '../../core/services/exercise.service';
import { ExercisesComponent } from './exercises.component';

function makeExercise(id: string, name = 'Sentadilla con barra'): Exercise {
  return {
    id,
    slug: 'barbell-squat',
    name,
    description: 'Sentadilla trasera',
    primaryMuscleId: 'm1',
    primaryMuscleSlug: 'cuadriceps',
    primaryMuscleName: 'Cuádriceps',
    difficulty: 2,
    equipments: [],
    muscles: [],
  };
}

function paged(
  items: readonly Exercise[],
  page = 1,
  totalPages = 1,
): PagedResult<Exercise> {
  return { items: [...items], page, pageSize: 20, totalCount: items.length, totalPages };
}

describe('ExercisesComponent', () => {
  let fixture: ComponentFixture<ExercisesComponent>;
  let component: ExercisesComponent;
  let exerciseService: jasmine.SpyObj<ExerciseService>;

  beforeEach(async () => {
    exerciseService = jasmine.createSpyObj<ExerciseService>('ExerciseService', ['getExercises']);
    exerciseService.getExercises.and.returnValue(of(paged([makeExercise('e1')])));

    await TestBed.configureTestingModule({
      imports: [ExercisesComponent],
      providers: [provideRouter([]), { provide: ExerciseService, useValue: exerciseService }],
    }).compileComponents();

    fixture = TestBed.createComponent(ExercisesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function cards(): NodeListOf<HTMLElement> {
    return fixture.nativeElement.querySelectorAll('app-exercise-card');
  }

  it('carga la primera página y pinta las tarjetas', () => {
    expect(exerciseService.getExercises).toHaveBeenCalledOnceWith({
      page: 1,
      pageSize: 20,
    });
    expect(cards().length).toBe(1);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sentadilla con barra');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('1 ejercicio');
  });

  it('busca por nombre con debounce y vuelve a la página 1', fakeAsync(() => {
    exerciseService.getExercises.calls.reset();

    component.onName('  sentadilla ');
    tick(299);
    expect(exerciseService.getExercises).not.toHaveBeenCalled();

    tick(1);
    expect(exerciseService.getExercises).toHaveBeenCalledOnceWith({
      page: 1,
      pageSize: 20,
      name: 'sentadilla',
    });
  }));

  it('filtra por dificultad inmediatamente', () => {
    exerciseService.getExercises.calls.reset();

    component.onDifficulty('3');

    expect(exerciseService.getExercises).toHaveBeenCalledOnceWith({
      page: 1,
      pageSize: 20,
      difficulty: 3,
    });
  });

  it('limpia los filtros', fakeAsync(() => {
    component.onName('press');
    component.onDifficulty('2');
    tick(300);
    exerciseService.getExercises.calls.reset();

    component.clearFilters();
    tick(300);

    expect(exerciseService.getExercises).toHaveBeenCalledOnceWith({
      page: 1,
      pageSize: 20,
    });
  }));

  it('navega a la página siguiente', () => {
    component.totalPages = 3;
    component.page = 1;
    exerciseService.getExercises.calls.reset();

    component.nextPage();

    expect(exerciseService.getExercises).toHaveBeenCalledOnceWith({
      page: 2,
      pageSize: 20,
    });
  });

  it('muestra el estado vacío del catálogo sin filtros', () => {
    exerciseService.getExercises.and.returnValue(of(paged([])));
    component.retry();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Todavía no hay ejercicios');
  });

  it('distingue «sin resultados» cuando hay filtros', fakeAsync(() => {
    component.onName('zzz');
    exerciseService.getExercises.and.returnValue(of(paged([])));
    tick(300);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Sin resultados');
  }));

  it('muestra el error y permite reintentar', () => {
    exerciseService.getExercises.and.returnValue(throwError(() => new Error('boom')));
    component.retry();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(component.error).toBeTrue();
    expect(text).toContain('No pudimos cargar los ejercicios');
  });
});
