import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Navigation,
  convertToParamMap,
  provideRouter,
  Router,
  withDisabledInitialNavigation,
} from '@angular/router';

import { API_BASE_URL } from '../../../core/config/api-base-url.token';
import { SKIP_GLOBAL_ERROR_ALERT } from '../../../core/errors/alert-context';
import { Exercise } from '../../../core/models/exercise.model';
import { Muscle } from '../../../core/models/muscle.model';
import {
  WorkoutExerciseDetail,
  WorkoutSetDetail,
} from '../../../core/models/workout.model';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { WorkoutSummaryComponent } from './workout-summary.component';

const BASE_URL = 'https://localhost:7203/api';
const WORKOUT_ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

function set(
  setNumber: number,
  weight: number,
  repetitions: number,
): WorkoutSetDetail {
  return {
    id: `set-${setNumber}`,
    setNumber,
    weight,
    repetitions,
    restDuration: 90,
    startedAt: '2026-11-30T10:00:00+00:00',
    finishedAt: '2026-11-30T10:01:00+00:00',
    durationSeconds: 60,
  };
}

function exerciseDetails(): WorkoutExerciseDetail[] {
  return [
    {
      exerciseId: 'ex-1',
      exerciseName: 'Press de banca',
      sets: [set(1, 60, 10), set(2, 65, 8)],
    },
    {
      exerciseId: 'ex-2',
      exerciseName: 'Remo con barra',
      sets: [set(1, 50, 12)],
    },
    {
      exerciseId: 'ex-3',
      exerciseName: 'Curl de bíceps',
      sets: [set(1, 20, 12)],
    },
  ];
}

const MUSCLES: Muscle[] = [
  { id: 'm-pecho', slug: 'pectoral', name: 'Pecho', isActive: true },
  { id: 'm-triceps', slug: 'triceps', name: 'Tríceps', isActive: true },
  { id: 'm-espalda', slug: 'back', name: 'Espalda', isActive: true },
  { id: 'm-biceps', slug: 'biceps', name: 'Bíceps', isActive: true },
];

const MUSCLE_SLUGS: Readonly<Record<string, string>> = {
  'm-pecho': 'pectoral',
  'm-triceps': 'triceps',
  'm-espalda': 'back',
  'm-biceps': 'biceps',
};

function catalogExercise(
  id: string,
  name: string,
  primaryId: string,
  primaryName: string,
  secondary: readonly { id: string; name: string }[] = [],
): Exercise {
  const primarySlug = MUSCLE_SLUGS[primaryId] ?? primaryId;

  return {
    id,
    slug: id,
    name,
    description: '',
    primaryMuscleId: primaryId,
    primaryMuscleSlug: primarySlug,
    primaryMuscleName: primaryName,
    difficulty: 1,
    equipments: [],
    muscles: [
      {
        muscleId: primaryId,
        slug: primarySlug,
        name: primaryName,
        role: 1,
        isActive: true,
      },
      ...secondary.map((muscle) => ({
        muscleId: muscle.id,
        slug: MUSCLE_SLUGS[muscle.id] ?? muscle.id,
        name: muscle.name,
        role: 2 as const,
        isActive: true,
      })),
    ],
  };
}

const DETAILS: Exercise[] = [
  catalogExercise('ex-1', 'Press de banca', 'm-pecho', 'Pecho', [
    { id: 'm-triceps', name: 'Tríceps' },
  ]),
  catalogExercise('ex-2', 'Remo con barra', 'm-espalda', 'Espalda'),
  catalogExercise('ex-3', 'Curl de bíceps', 'm-biceps', 'Bíceps'),
];

describe('WorkoutSummaryComponent', () => {
  let fixture: ComponentFixture<WorkoutSummaryComponent>;
  let component: WorkoutSummaryComponent;
  let http: HttpTestingController;
  let topbar: TopbarContextService;

  afterEach(() => {
    http.verify();
  });

  async function setup(
    options: {
      readonly workoutId?: string;
      readonly navState?: { readonly routineName?: string } | null;
    } = {},
  ): Promise<void> {
    const workoutId = options.workoutId ?? WORKOUT_ID;
    const paramMap = convertToParamMap({ workoutId });

    await TestBed.configureTestingModule({
      imports: [WorkoutSummaryComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([], withDisabledInitialNavigation()),
        provideLocationMocks(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap } } as unknown as ActivatedRoute,
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    topbar = TestBed.inject(TopbarContextService);

    const state =
      options.navState === undefined
        ? { routineName: 'Push A' }
        : options.navState;
    spyOn(TestBed.inject(Router), 'getCurrentNavigation').and.returnValue(
      state === null
        ? null
        : ({ extras: { state } } as unknown as Navigation),
    );

    fixture = TestBed.createComponent(WorkoutSummaryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function exercisesRequest(id = WORKOUT_ID): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'GET' &&
        request.url === `${BASE_URL}/workouts/${id}/exercises`,
    );
  }

  function flushExercises(list = exerciseDetails()): void {
    exercisesRequest().flush({
      success: true,
      message: 'ok',
      data: list,
    });
    fixture.detectChanges();
  }

  function flushMuscles(): void {
    http
      .expectOne(
        (request) =>
          request.url === `${BASE_URL}/muscles` &&
          request.params.get('page') === '1',
      )
      .flush({
        items: MUSCLES,
        page: 1,
        pageSize: 100,
        totalCount: MUSCLES.length,
        totalPages: 1,
      });
  }

  function flushDetail(detail: Exercise): void {
    http
      .expectOne(`${BASE_URL}/exercises/${detail.id}`)
      .flush({ success: true, message: 'ok', data: detail });
  }

  function flushCatalog(details = DETAILS): void {
    flushMuscles();
    for (const detail of details) {
      flushDetail(detail);
    }
    fixture.detectChanges();
  }

  function muscleButtons(): HTMLButtonElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '.workout-summary__muscle',
      ) as NodeListOf<HTMLButtonElement>,
    );
  }

  function exerciseNames(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '.workout-summary__exercise-name',
      ) as NodeListOf<HTMLElement>,
    ).map((element) => element.textContent?.trim() ?? '');
  }

  it('carga las series realizadas y publica el resumen en la topbar', async () => {
    await setup();

    expect(component.phase).toBe('loading');
    expect(fixture.nativeElement.querySelector('app-spinner')).not.toBeNull();
    expect(topbar.context()?.title).toBe('Push A');
    expect(topbar.context()?.subtitle).toBe('Entrenamiento completado');
    expect(topbar.context()?.backLink).toBe('/workouts');

    const request = exercisesRequest();
    expect(request.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();

    request.flush({
      success: true,
      message: 'ok',
      data: exerciseDetails(),
    });
    fixture.detectChanges();
    expect(component.phase).toBe('ready');
    expect(component.totalSets).toBe(4);
    expect(component.totalVolume).toBe(1960);

    flushCatalog();

    expect(component.groups.map((group) => group.name)).toEqual([
      'Pecho',
      'Tríceps',
      'Espalda',
      'Bíceps',
    ]);
    expect(component.selectedMuscleId).toBe('m-pecho');
    expect(exerciseNames()).toEqual(['Press de banca']);
    expect(fixture.nativeElement.textContent).toContain('10 × 60 kg');
    expect(fixture.nativeElement.textContent).toContain('1.960');
  });

  it('al seleccionar un músculo muestra sus ejercicios y cambia la vista de la mascota', async () => {
    await setup();
    flushExercises();
    flushCatalog();

    const espalda = muscleButtons().find(
      (button) => button.textContent?.includes('Espalda') ?? false,
    );
    expect(espalda).not.toBeUndefined();
    espalda?.click();
    fixture.detectChanges();

    expect(component.selectedMuscleId).toBe('m-espalda');
    expect(component.view).toBe('back');
    expect(exerciseNames()).toEqual(['Remo con barra']);
    expect(
      espalda?.classList.contains('workout-summary__muscle--active'),
    ).toBeTrue();

    const pecho = muscleButtons().find(
      (button) => button.textContent?.includes('Pecho') ?? false,
    );
    pecho?.click();
    fixture.detectChanges();

    expect(component.view).toBe('front');
    expect(exerciseNames()).toEqual(['Press de banca']);
    expect(component.announcement).toContain('Pecho');
  });

  it('ilumina todos los músculos trabajados y gira la tarjeta al elegir uno', async () => {
    await setup();
    flushExercises();
    flushCatalog();

    expect(component.affectedMuscleIds).toEqual([
      'm-pecho',
      'm-triceps',
      'm-espalda',
      'm-biceps',
    ]);
    expect(
      fixture.nativeElement.querySelectorAll('.muscle-map__glow').length,
    ).toBeGreaterThan(1);

    const flip = fixture.nativeElement.querySelector(
      '.workout-summary__flip',
    ) as HTMLElement;
    expect(component.flipped).toBeFalse();

    const pecho = muscleButtons().find(
      (button) => button.textContent?.includes('Pecho') ?? false,
    );
    pecho?.click();
    fixture.detectChanges();

    expect(component.flipped).toBeTrue();
    expect(flip.classList).toContain('workout-summary__flip--back');
    expect(
      fixture.nativeElement
        .querySelector('.workout-summary__face--back')
        ?.getAttribute('aria-hidden'),
    ).toBeNull();
    expect(
      fixture.nativeElement
        .querySelector('.workout-summary__face--front')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');

    const backButton = Array.from(
      fixture.nativeElement.querySelectorAll(
        'button',
      ) as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.includes('Ver músculos'));
    expect(backButton).not.toBeUndefined();
    backButton?.click();
    fixture.detectChanges();

    expect(component.flipped).toBeFalse();
    expect(flip.classList).not.toContain('workout-summary__flip--back');
  });

  it('incluye los músculos secundarios en los afectados', async () => {
    await setup();
    flushExercises();
    flushCatalog();

    const triceps = muscleButtons().find(
      (button) => button.textContent?.includes('Tríceps') ?? false,
    );
    expect(triceps).not.toBeUndefined();
    triceps?.click();
    fixture.detectChanges();

    expect(exerciseNames()).toEqual(['Press de banca']);
    expect(fixture.nativeElement.textContent).toContain('Secundario');
  });

  it('muestra el vacío si el entrenamiento no tiene series', async () => {
    await setup();
    flushExercises([]);

    expect(component.phase).toBe('empty');
    expect(fixture.nativeElement.textContent).toContain(
      'no tiene series registradas',
    );
    http.expectNone(`${BASE_URL}/muscles`);
  });

  it('muestra error con reintento y vuelve a pedir las series', async () => {
    await setup();

    exercisesRequest().flush(
      { success: false, message: 'Error interno' },
      { status: 500, statusText: 'Server Error' },
    );
    fixture.detectChanges();

    expect(component.phase).toBe('error');
    expect(
      fixture.nativeElement.querySelector('app-error-state'),
    ).not.toBeNull();

    const retry = Array.from(
      fixture.nativeElement.querySelectorAll(
        'button',
      ) as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.includes('Reintentar'));
    retry?.click();

    flushExercises();
    flushCatalog();

    expect(component.phase).toBe('ready');
  });

  it('no hace peticiones con un id inválido', async () => {
    await setup({ workoutId: 'no-es-guid' });

    http.expectNone((request) => request.url.includes('/exercises'));
    expect(component.phase).toBe('invalidId');
    expect(fixture.nativeElement.textContent).toContain(
      'El identificador del entrenamiento no es válido',
    );
  });

  it('usa solo los músculos afectados en las zonas de la mascota', async () => {
    await setup();
    flushExercises();
    flushCatalog();

    expect(
      component.frontZones.some((zone) => zone.muscleId === 'm-pecho'),
    ).toBeTrue();
    expect(
      component.backZones.some((zone) => zone.muscleId === 'm-espalda'),
    ).toBeTrue();
    expect(
      [...component.frontZones, ...component.backZones].every((zone) =>
        component.groups.some((group) => group.muscleId === zone.muscleId),
      ),
    ).toBeTrue();
  });
});
