import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { SKIP_GLOBAL_ERROR_ALERT } from '../errors/alert-context';
import { SKIP_GLOBAL_LOADING, skipGlobalLoading } from '../interceptors/loading-context';
import { Exercise, ExerciseLastExecution } from '../models/exercise.model';
import { PagedResult } from '../models/paged-result.model';
import { ExerciseService } from './exercise.service';

describe('ExerciseService', () => {
  let service: ExerciseService;
  let http: HttpTestingController;

  const baseUrl = 'https://localhost:7203/api';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: baseUrl },
      ],
    });

    service = TestBed.inject(ExerciseService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  const exercise: Exercise = {
    id: 'exercise-1',
    slug: 'barbell-squat',
    name: 'Sentadilla con barra',
    description: 'Sentadilla trasera',
    primaryMuscleId: 'muscle-1',
    primaryMuscleSlug: 'cuadriceps',
    primaryMuscleName: 'Cuádriceps',
    difficulty: 2,
    equipments: [
      {
        equipmentId: 'equipment-1',
        slug: 'barra-olimpica',
        name: 'Barra olímpica',
        isOptional: false,
        note: null,
        isActive: true,
      },
    ],
    muscles: [
      {
        muscleId: 'muscle-1',
        slug: 'cuadriceps',
        name: 'Cuádriceps',
        role: 1,
        isActive: true,
      },
    ],
  };

  it('lista el catálogo sin filtros y devuelve PagedResult directo', () => {
    let result: PagedResult<Exercise> | undefined;

    service.getExercises().subscribe((value) => (result = value));

    const req = http.expectOne((request) => request.url === `${baseUrl}/exercises`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys().length).toBe(0);

    const body: PagedResult<Exercise> = {
      items: [exercise],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    };
    req.flush(body);

    expect(result).toEqual(body);
  });

  it('envía page, pageSize, name y difficulty', () => {
    service
      .getExercises({ page: 2, pageSize: 10, name: '  sentadilla  ', difficulty: 2 })
      .subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/exercises`);
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');
    expect(req.request.params.get('name')).toBe('sentadilla');
    expect(req.request.params.get('difficulty')).toBe('2');

    req.flush({ items: [], page: 2, pageSize: 10, totalCount: 0, totalPages: 0 });
  });

  it('omite los filtros vacíos', () => {
    service.getExercises({ page: 1, pageSize: 20, name: '   ' }).subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/exercises`);
    expect(req.request.params.has('name')).toBeFalse();
    expect(req.request.params.has('difficulty')).toBeFalse();

    req.flush({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 });
  });

  it('envía muscleId cuando tiene valor', () => {
    service
      .getExercises({ page: 1, pageSize: 20, name: 'press', muscleId: ' muscle-guid ' })
      .subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/exercises`);
    expect(req.request.params.get('muscleId')).toBe('muscle-guid');
    expect(req.request.params.get('name')).toBe('press');
    expect(req.request.params.get('page')).toBe('1');

    req.flush({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 });
  });

  it('omite muscleId vacío o solo espacios', () => {
    service.getExercises({ page: 1, pageSize: 20, muscleId: '   ' }).subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/exercises`);
    expect(req.request.params.has('muscleId')).toBeFalse();

    req.flush({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 });
  });

  it('combina muscleId con name, page, pageSize y difficulty', () => {
    service
      .getExercises({
        page: 3,
        pageSize: 5,
        name: 'dominada',
        difficulty: 3,
        muscleId: 'dorsales-id',
      })
      .subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/exercises`);
    expect(req.request.params.get('page')).toBe('3');
    expect(req.request.params.get('pageSize')).toBe('5');
    expect(req.request.params.get('name')).toBe('dominada');
    expect(req.request.params.get('difficulty')).toBe('3');
    expect(req.request.params.get('muscleId')).toBe('dorsales-id');

    req.flush({ items: [], page: 3, pageSize: 5, totalCount: 0, totalPages: 0 });
  });

  it('propaga el contexto de skipGlobalLoading al picker', () => {
    service.getExercises({ page: 1, pageSize: 20 }, skipGlobalLoading()).subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/exercises`);
    expect(req.request.context.get(SKIP_GLOBAL_LOADING)).toBeTrue();

    req.flush({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 });
  });

  it('obtiene el detalle y resuelve el envelope Result<T>', () => {
    let result: Exercise | undefined;

    service.getExerciseById('exercise-1').subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/exercises/exercise-1`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, message: '', data: exercise });

    expect(result).toEqual(exercise);
  });

  it('lanza BusinessError cuando el detalle viene con success=false', () => {
    let failed = false;

    service.getExerciseById('missing').subscribe({
      error: () => (failed = true),
    });

    http
      .expectOne(`${baseUrl}/exercises/missing`)
      .flush({ success: false, message: 'Ejercicio no encontrado' });

    expect(failed).toBeTrue();
  });

  it('getSlug comparte la petición para el mismo exerciseId', () => {
    const slugs: Array<string | null> = [];

    service.getSlug('exercise-1').subscribe((value) => slugs.push(value));
    service.getSlug('exercise-1').subscribe((value) => slugs.push(value));

    const req = http.expectOne(`${baseUrl}/exercises/exercise-1`);
    expect(req.request.method).toBe('GET');
    // La resolución de la animación es de fondo: no debe abrir la alerta global.
    expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    req.flush({ success: true, message: '', data: exercise });

    expect(slugs).toEqual(['barbell-squat', 'barbell-squat']);
    http.expectNone(`${baseUrl}/exercises/exercise-1`);
  });

  it('getSlug degrada a null y cachea el error', () => {
    const slugs: Array<string | null> = [];

    service.getSlug('exercise-1').subscribe((value) => slugs.push(value));

    http
      .expectOne(`${baseUrl}/exercises/exercise-1`)
      .flush(
        { success: false, message: 'Ejercicio no encontrado' },
        { status: 404, statusText: 'Not Found' },
      );

    service.getSlug('exercise-1').subscribe((value) => slugs.push(value));

    expect(slugs).toEqual([null, null]);
    http.expectNone(`${baseUrl}/exercises/exercise-1`);
  });

  it('getLatestExecutions deduplica ids, envía exerciseIds repetidos y resuelve el sobre', () => {
    let result: ExerciseLastExecution[] | undefined;

    service
      .getLatestExecutions(['exercise-1', 'exercise-2', 'exercise-1'])
      .subscribe((value) => (result = value));

    const req = http.expectOne(
      (request) => request.url === `${baseUrl}/exercises/latest-executions`,
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.params.getAll('exerciseIds')).toEqual([
      'exercise-1',
      'exercise-2',
    ]);
    expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    expect(req.request.context.get(SKIP_GLOBAL_LOADING)).toBeTrue();

    const data: ExerciseLastExecution[] = [
      { exerciseId: 'exercise-1', sets: [] },
      { exerciseId: 'exercise-2', sets: [] },
    ];
    req.flush({ success: true, message: 'ok', data });

    expect(result).toEqual(data);
  });

  it('getLatestExecutions no llama a la API sin ids', () => {
    let result: ExerciseLastExecution[] | undefined;

    service.getLatestExecutions([]).subscribe((value) => (result = value));

    expect(result).toEqual([]);
    http.expectNone(`${baseUrl}/exercises/latest-executions`);
  });
});
