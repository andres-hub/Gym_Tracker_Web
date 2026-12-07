import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ExerciseAnimationEntry } from '../../../core/models/exercise-animation.model';
import { Exercise } from '../../../core/models/exercise.model';
import { ExerciseAnimationService } from '../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../core/services/exercise.service';
import { ExerciseDetailComponent } from './exercise-detail.component';

const exercise: Exercise = {
  id: 'ex-1',
  slug: 'barbell-squat',
  name: 'Sentadilla con barra',
  description: 'Baja hasta que los muslos queden paralelos.',
  primaryMuscleId: 'm1',
  primaryMuscleSlug: 'cuadriceps',
  primaryMuscleName: 'Cuádriceps',
  difficulty: 2,
  equipments: [
    {
      equipmentId: 'eq1',
      slug: 'barra-olimpica',
      name: 'Barra olímpica',
      isOptional: false,
      note: null,
      isActive: true,
    },
  ],
  muscles: [
    { muscleId: 'm1', slug: 'cuadriceps', name: 'Cuádriceps', role: 1, isActive: true },
    { muscleId: 'm2', slug: 'gluteo-mayor', name: 'Glúteo mayor', role: 2, isActive: true },
  ],
};

const animation: ExerciseAnimationEntry = {
  slug: 'barbell-squat',
  name: 'Sentadilla con barra',
  tier: 'A',
  group: 'legs',
  view: 'front',
  muscles: ['quads', 'abs'],
  frames: 4,
  fps: 3.3,
  loop: true,
  sheet: 'sheet.png',
  poster: 'poster.png',
  cell: [512, 768],
  hash: 'abc',
  bytes: 100,
};

describe('ExerciseDetailComponent', () => {
  let fixture: ComponentFixture<ExerciseDetailComponent>;
  let component: ExerciseDetailComponent;
  let exerciseService: jasmine.SpyObj<ExerciseService>;
  let animationService: jasmine.SpyObj<ExerciseAnimationService>;

  async function setup(
    entry: ExerciseAnimationEntry | null,
    exerciseResult: Exercise = exercise,
  ): Promise<void> {
    exerciseService = jasmine.createSpyObj<ExerciseService>('ExerciseService', [
      'getExerciseById',
    ]);
    exerciseService.getExerciseById.and.returnValue(of(exerciseResult));

    animationService = jasmine.createSpyObj<ExerciseAnimationService>(
      'ExerciseAnimationService',
      ['entry', 'sheetUrl', 'posterUrl'],
    );
    animationService.entry.and.returnValue(of(entry));
    animationService.sheetUrl.and.returnValue('/assets/mascot/exercises/barbell-squat/sheet.png');
    animationService.posterUrl.and.returnValue(
      '/assets/mascot/exercises/barbell-squat/poster.png',
    );

    await TestBed.configureTestingModule({
      imports: [ExerciseDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ExerciseService, useValue: exerciseService },
        { provide: ExerciseAnimationService, useValue: animationService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'ex-1' }) } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ExerciseDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('carga el detalle y muestra los campos', async () => {
    await setup(animation);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(exerciseService.getExerciseById).toHaveBeenCalledOnceWith('ex-1');
    expect(text).toContain('Sentadilla con barra');
    expect(text).toContain('Baja hasta que los muslos');
    expect(text).toContain('Cuádriceps');
    expect(text).toContain('Glúteo mayor');
    expect(text).toContain('Barra olímpica');
    expect(text).toContain('Intermedio');
  });

  it('monta la animación cuando el slug está en el manifiesto', async () => {
    await setup(animation);

    expect(fixture.nativeElement.querySelector('app-exercise-demo')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.exercise-detail__poster')).toBeNull();
  });

  it('usa el póster de reserva si no hay animación publicada', async () => {
    await setup(null);

    const poster = fixture.nativeElement.querySelector(
      '.exercise-detail__poster',
    ) as HTMLImageElement | null;

    expect(poster).not.toBeNull();
    expect(poster?.getAttribute('src')).toBe('/assets/mascot/mascot-front-down.png');
    expect(fixture.nativeElement.querySelector('app-exercise-demo')).toBeNull();
  });

  it('muestra el estado de error si el detalle falla', async () => {
    exerciseService = jasmine.createSpyObj<ExerciseService>('ExerciseService', [
      'getExerciseById',
    ]);
    exerciseService.getExerciseById.and.returnValue(throwError(() => new Error('404')));

    animationService = jasmine.createSpyObj<ExerciseAnimationService>(
      'ExerciseAnimationService',
      ['entry', 'sheetUrl', 'posterUrl'],
    );
    animationService.entry.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      imports: [ExerciseDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ExerciseService, useValue: exerciseService },
        { provide: ExerciseAnimationService, useValue: animationService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'missing' }) } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ExerciseDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.error).toBeTrue();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No encontramos este ejercicio',
    );
  });
});
