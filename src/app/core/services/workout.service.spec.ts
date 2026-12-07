import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { SKIP_GLOBAL_ERROR_ALERT, skipGlobalErrorAlert } from '../errors/alert-context';
import { ApiError, BusinessError } from '../errors/api-error.model';
import { PagedResult } from '../models/paged-result.model';
import {
  RegisterWorkoutSetRequest,
  UpdateWorkoutSetRequest,
  WorkoutExerciseDetail,
  WorkoutSummary,
} from '../models/workout.model';
import { WorkoutService } from './workout.service';

/**
 * Spec de `WorkoutService` — ANG-015 (T-ANG015-01).
 *
 * Verifica URL/verbo, bodies exactos (inicio, serie y corrección), `PATCH` y
 * `DELETE` sin body, resolución de `Result<Guid>` y propagación de errores sin
 * transformación propia. No existe `GET` de detalle ni de series.
 */
describe('WorkoutService', () => {
  let service: WorkoutService;
  let http: HttpTestingController;

  const baseUrl = 'https://localhost:7203/api';
  const workoutId = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
  const setId = '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c';

  const setPayload: RegisterWorkoutSetRequest = {
    exerciseId: '8d1c7a52-42b0-4f8e-a6d1-1f0e2b3c4d5e',
    setNumber: 2,
    weight: 60.5,
    repetitions: 10,
    startedAt: '2026-11-12T10:00:00.000Z',
    finishedAt: '2026-11-12T10:00:01.000Z',
  };

  const updatePayload: UpdateWorkoutSetRequest = {
    ...setPayload,
    weight: 55.25,
    repetitions: 8,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: baseUrl },
      ],
    });

    service = TestBed.inject(WorkoutService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('inicia con POST /workouts y el body exacto { routineId }', () => {
    let result = '';
    service.startWorkout({ routineId: 'routine-1' }).subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/workouts`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ routineId: 'routine-1' });
    expect(Object.keys(req.request.body as object)).toEqual(['routineId']);
    expect(req.request.url).not.toContain('?');
    req.flush({ success: true, message: 'Entrenamiento iniciado correctamente', data: workoutId });

    expect(result).toBe(workoutId);
  });

  it('registra una serie con los seis campos exactos y sin extras', () => {
    let result = '';
    service.registerSet(workoutId, setPayload).subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/workouts/${workoutId}/sets`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      exerciseId: setPayload.exerciseId,
      setNumber: 2,
      weight: 60.5,
      repetitions: 10,
      startedAt: '2026-11-12T10:00:00.000Z',
      finishedAt: '2026-11-12T10:00:01.000Z',
    });
    expect(Object.keys(req.request.body as object).sort()).toEqual([
      'exerciseId',
      'finishedAt',
      'repetitions',
      'setNumber',
      'startedAt',
      'weight',
    ]);
    expect((req.request.body as Record<string, unknown>)['restDuration']).toBeUndefined();
    expect((req.request.body as Record<string, unknown>)['workoutId']).toBeUndefined();
    expect((req.request.body as Record<string, unknown>)['userId']).toBeUndefined();
    expect((req.request.body as Record<string, unknown>)['routineExerciseId']).toBeUndefined();
    req.flush({ success: true, message: 'Serie registrada correctamente', data: setId });

    expect(result).toBe(setId);
  });

  it('corrige una serie con PUT /workouts/{id}/sets/{setId} y los seis campos', () => {
    let result = '';
    service.updateSet(workoutId, setId, updatePayload).subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      exerciseId: updatePayload.exerciseId,
      setNumber: 2,
      weight: 55.25,
      repetitions: 8,
      startedAt: '2026-11-12T10:00:00.000Z',
      finishedAt: '2026-11-12T10:00:01.000Z',
    });
    expect(Object.keys(req.request.body as object).sort()).toEqual([
      'exerciseId',
      'finishedAt',
      'repetitions',
      'setNumber',
      'startedAt',
      'weight',
    ]);
    expect((req.request.body as Record<string, unknown>)['restDuration']).toBeUndefined();
    expect((req.request.body as Record<string, unknown>)['workoutId']).toBeUndefined();
    expect((req.request.body as Record<string, unknown>)['setId']).toBeUndefined();
    req.flush({ success: true, message: 'Serie actualizada correctamente', data: setId });

    expect(result).toBe(setId);
  });

  it('lanza BusinessError cuando la corrección responde 200 con success:false', () => {
    let error: unknown = null;
    service.updateSet(workoutId, setId, updatePayload).subscribe({
      error: (value: unknown) => (error = value),
    });

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`)
      .flush({ success: false, message: 'Serie no encontrada', data: null });

    expect(error instanceof BusinessError).toBeTrue();
    expect((error as BusinessError).message).toBe('Serie no encontrada');
  });

  const updateErrorCases: readonly { status: number; label: string }[] = [
    { status: 400, label: '400' },
    { status: 401, label: '401' },
    { status: 404, label: '404' },
    { status: 409, label: '409' },
    { status: 500, label: '500' },
  ];

  for (const { status, label } of updateErrorCases) {
    it(`propaga el ${label} de la corrección sin transformarlo`, () => {
      let received: unknown = null;
      service.updateSet(workoutId, setId, updatePayload).subscribe({
        error: (value: unknown) => (received = value),
      });

      http.expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`).flush(
        { success: false, message: `Error ${label}` },
        { status, statusText: `Status ${label}` },
      );

      expect(received).toBeTruthy();
      expect((received as { status?: number }).status).toBe(status);
      expect(received instanceof ApiError).toBeFalse();
    });
  }

  it('propaga un fallo de red de la corrección (status 0)', () => {
    let received: unknown = null;
    service.updateSet(workoutId, setId, updatePayload).subscribe({
      error: (value: unknown) => (received = value),
    });

    http.expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`).error(
      new ProgressEvent('error'),
      { status: 0, statusText: 'Unknown Error' },
    );

    expect((received as { status?: number }).status).toBe(0);
    expect(received instanceof ApiError).toBeFalse();
  });

  it('elimina una serie con DELETE exacto, sin body ni params, y devuelve data', () => {
    let result = '';
    service.deleteSet(workoutId, setId).subscribe((value) => (result = value));

    const req = http.expectOne(
      (request) =>
        request.method === 'DELETE' &&
        request.url === `${baseUrl}/workouts/${workoutId}/sets/${setId}`,
    );
    expect(req.request.body).toBeNull();
    expect(req.request.params.keys().length).toBe(0);
    expect(req.request.url).not.toContain('?');
    req.flush({ success: true, message: 'Serie eliminada correctamente', data: setId });

    expect(result).toBe(setId);
  });

  it('trata el 200 idempotente de una serie inexistente igual que el borrado real', () => {
    let result = '';
    service.deleteSet(workoutId, setId).subscribe((value) => (result = value));

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`)
      .flush({ success: true, message: 'Serie eliminada correctamente', data: setId });

    expect(result).toBe(setId);
  });

  it('lanza BusinessError cuando el DELETE responde 200 con success:false', () => {
    let error: unknown = null;
    service.deleteSet(workoutId, setId).subscribe({
      error: (value: unknown) => (error = value),
    });

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`)
      .flush({ success: false, message: 'No se pudo eliminar', data: null });

    expect(error instanceof BusinessError).toBeTrue();
    expect((error as BusinessError).message).toBe('No se pudo eliminar');
  });

  it('elimina el entrenamiento activo con DELETE exacto, sin body ni params, y devuelve data', () => {
    let result = '';
    service.deleteWorkout(workoutId).subscribe((value) => (result = value));

    const req = http.expectOne(
      (request) =>
        request.method === 'DELETE' &&
        request.url === `${baseUrl}/workouts/${workoutId}`,
    );
    expect(req.request.body).toBeNull();
    expect(req.request.params.keys().length).toBe(0);
    expect(req.request.url).not.toContain('?');
    req.flush({
      success: true,
      message: 'Entrenamiento eliminado correctamente',
      data: workoutId,
    });

    expect(result).toBe(workoutId);
  });

  it('propaga el 409 del DELETE de entrenamiento sin transformarlo', () => {
    let received: unknown = null;
    service.deleteWorkout(workoutId).subscribe({
      error: (value: unknown) => (received = value),
    });

    http.expectOne(`${baseUrl}/workouts/${workoutId}`).flush(
      { success: false, message: 'El entrenamiento no está activo' },
      { status: 409, statusText: 'Conflict' },
    );

    expect((received as { status?: number }).status).toBe(409);
    expect(received instanceof ApiError).toBeFalse();
  });

  const deleteErrorCases: readonly { status: number; label: string }[] = [
    { status: 400, label: '400' },
    { status: 401, label: '401' },
    { status: 404, label: '404' },
    { status: 409, label: '409' },
    { status: 500, label: '500' },
  ];

  for (const { status, label } of deleteErrorCases) {
    it(`propaga el ${label} del DELETE sin transformarlo`, () => {
      let received: unknown = null;
      service.deleteSet(workoutId, setId).subscribe({
        error: (value: unknown) => (received = value),
      });

      http.expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`).flush(
        { success: false, message: `Error ${label}` },
        { status, statusText: `Status ${label}` },
      );

      expect(received).toBeTruthy();
      expect((received as { status?: number }).status).toBe(status);
      expect(received instanceof ApiError).toBeFalse();
    });
  }

  it('propaga un fallo de red del DELETE (status 0)', () => {
    let received: unknown = null;
    service.deleteSet(workoutId, setId).subscribe({
      error: (value: unknown) => (received = value),
    });

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/sets/${setId}`)
      .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    expect((received as { status?: number }).status).toBe(0);
    expect(received instanceof ApiError).toBeFalse();
  });

  it('finaliza con PATCH /workouts/{id}/finish y body null', () => {
    let result = '';
    service.finishWorkout(workoutId).subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/workouts/${workoutId}/finish`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toBeNull();
    req.flush({
      success: true,
      message: 'Entrenamiento finalizado correctamente',
      data: workoutId,
    });

    expect(result).toBe(workoutId);
  });

  it('lanza BusinessError cuando el inicio responde 200 con success:false', () => {
    let error: unknown = null;
    service.startWorkout({ routineId: 'routine-1' }).subscribe({
      error: (value: unknown) => (error = value),
    });

    http
      .expectOne(`${baseUrl}/workouts`)
      .flush({ success: false, message: 'No se pudo iniciar', data: null });

    expect(error instanceof BusinessError).toBeTrue();
    expect((error as BusinessError).message).toBe('No se pudo iniciar');
  });

  it('lanza BusinessError cuando la serie responde 200 con success:false', () => {
    let error: unknown = null;
    service.registerSet(workoutId, setPayload).subscribe({
      error: (value: unknown) => (error = value),
    });

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/sets`)
      .flush({ success: false, message: 'Serie duplicada', data: null });

    expect(error instanceof BusinessError).toBeTrue();
    expect((error as BusinessError).message).toBe('Serie duplicada');
  });

  it('lanza BusinessError cuando la finalización responde 200 con success:false', () => {
    let error: unknown = null;
    service.finishWorkout(workoutId).subscribe({
      error: (value: unknown) => (error = value),
    });

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/finish`)
      .flush({ success: false, message: 'El entrenamiento ya está finalizado', data: null });

    expect(error instanceof BusinessError).toBeTrue();
  });

  const errorCases: readonly { status: number; label: string }[] = [
    { status: 400, label: '400' },
    { status: 401, label: '401' },
    { status: 404, label: '404' },
    { status: 409, label: '409' },
    { status: 500, label: '500' },
  ];

  for (const { status, label } of errorCases) {
    it(`propaga el ${label} del inicio sin transformarlo`, () => {
      let received: unknown = null;
      service.startWorkout({ routineId: 'routine-1' }).subscribe({
        error: (value: unknown) => (received = value),
      });

      http.expectOne(`${baseUrl}/workouts`).flush(
        { success: false, message: `Error ${label}` },
        { status, statusText: `Status ${label}` },
      );

      expect(received).toBeTruthy();
      expect((received as { status?: number }).status).toBe(status);
      expect(received instanceof ApiError).toBeFalse();
    });
  }

  it('propaga un fallo de red del inicio (status 0)', () => {
    let received: unknown = null;
    service.startWorkout({ routineId: 'routine-1' }).subscribe({
      error: (value: unknown) => (received = value),
    });

    http
      .expectOne(`${baseUrl}/workouts`)
      .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    expect((received as { status?: number }).status).toBe(0);
    expect(received instanceof ApiError).toBeFalse();
  });

  it('propaga un 409 de la serie y un 400 de la finalización', () => {
    let setError: unknown = null;
    let finishError: unknown = null;

    service.registerSet(workoutId, setPayload).subscribe({
      error: (value: unknown) => (setError = value),
    });
    http.expectOne(`${baseUrl}/workouts/${workoutId}/sets`).flush(
      { success: false, message: 'Ya existe una serie con ese número para este ejercicio' },
      { status: 409, statusText: 'Conflict' },
    );

    service.finishWorkout(workoutId).subscribe({
      error: (value: unknown) => (finishError = value),
    });
    http.expectOne(`${baseUrl}/workouts/${workoutId}/finish`).flush(
      { success: false, message: 'El entrenamiento ya está finalizado' },
      { status: 400, statusText: 'Bad Request' },
    );

    expect((setError as { status?: number }).status).toBe(409);
    expect((finishError as { status?: number }).status).toBe(400);
  });

  it('consulta el histórico con page/pageSize y responde PagedResult directo', () => {
    const summary: WorkoutSummary = {
      id: workoutId,
      startedAt: '2026-11-12T10:00:00.000Z',
      finishedAt: null,
      routineName: 'Push A',
      status: 0,
      durationSeconds: null,
    };
    const page: PagedResult<WorkoutSummary> = {
      items: [summary],
      page: 1,
      pageSize: 1,
      totalCount: 1,
      totalPages: 1,
    };
    let result!: PagedResult<WorkoutSummary> | null;

    service.getWorkouts({ page: 1, pageSize: 1 }).subscribe((value) => (result = value));

    const req = http.expectOne(
      (request) =>
        request.url === `${baseUrl}/workouts` &&
        request.params.get('page') === '1' &&
        request.params.get('pageSize') === '1',
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.body).toBeNull();
    req.flush(page);

    expect(result).toEqual(page);
    expect(result?.items[0].status).toBe(0);
  });

  it('envía from/to solo cuando están definidos y respeta el contexto', () => {
    service
      .getWorkouts(
        { page: 2, pageSize: 10, from: '2026-11-01', to: '2026-11-12' },
        skipGlobalErrorAlert(),
      )
      .subscribe();

    const req = http.expectOne(`${baseUrl}/workouts?page=2&pageSize=10&from=2026-11-01&to=2026-11-12`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('from')).toBe('2026-11-01');
    expect(req.request.params.get('to')).toBe('2026-11-12');
    expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    req.flush({ items: [], page: 2, pageSize: 10, totalCount: 0, totalPages: 0 });

    service.getWorkouts().subscribe();
    const empty = http.expectOne(`${baseUrl}/workouts`);
    expect(empty.request.params.keys().length).toBe(0);
    empty.flush({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 });
  });

  it('no resuelve Result<T> en el histórico (success:false no es BusinessError)', () => {
    let received!: PagedResult<WorkoutSummary> | null;

    service.getWorkouts({ page: 1, pageSize: 1 }).subscribe((value) => (received = value));

    http.expectOne(`${baseUrl}/workouts?page=1&pageSize=1`).flush({
      success: false,
      message: 'No es un envelope del histórico',
      items: [],
      page: 1,
      pageSize: 1,
      totalCount: 0,
      totalPages: 0,
    });

    expect(received).not.toBeNull();
    expect((received as unknown as { success?: boolean }).success).toBeFalse();
  });

  it('propaga el 500 del histórico sin transformarlo', () => {
    let received: unknown = null;
    service.getWorkouts({ page: 1, pageSize: 1 }).subscribe({
      error: (value: unknown) => (received = value),
    });

    http
      .expectOne(`${baseUrl}/workouts?page=1&pageSize=1`)
      .flush(
        { success: false, message: 'Error interno', errorId: 'e2e' },
        { status: 500, statusText: 'Internal Server Error' },
      );

    expect((received as { status?: number }).status).toBe(500);
    expect(received instanceof ApiError).toBeFalse();
  });

  it('no añade cabeceras manuales ni toca sessionStorage', () => {
    const getItem = spyOn(Storage.prototype, 'getItem').and.callThrough();
    const setItem = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const removeItem = spyOn(Storage.prototype, 'removeItem').and.callThrough();

    service.finishWorkout(workoutId).subscribe();
    const req = http.expectOne(`${baseUrl}/workouts/${workoutId}/finish`);

    expect(req.request.headers.has('Authorization')).toBeFalse();
    expect(req.request.headers.has('Content-Type')).toBeFalse();
    req.flush({ success: true, message: 'ok', data: workoutId });

    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });

  it('obtiene los ejercicios del entrenamiento con GET, sin params ni body', () => {
    const exercises: WorkoutExerciseDetail[] = [
      {
        exerciseId: '8d1c7a52-42b0-4f8e-a6d1-1f0e2b3c4d5e',
        exerciseName: 'Press de banca',
        sets: [
          {
            id: setId,
            setNumber: 1,
            weight: 80,
            repetitions: 10,
            restDuration: 60,
            startedAt: '2026-11-17T18:02:00+00:00',
            finishedAt: '2026-11-17T18:02:42+00:00',
            durationSeconds: 42,
          },
        ],
      },
    ];
    let result!: WorkoutExerciseDetail[] | null;

    service
      .getWorkoutExercises(workoutId, skipGlobalErrorAlert())
      .subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/workouts/${workoutId}/exercises`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys().length).toBe(0);
    expect(req.request.body).toBeNull();
    expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();

    req.flush({
      success: true,
      message: 'Ejercicios del entrenamiento obtenidos correctamente',
      data: exercises,
    });

    expect(result).toEqual(exercises);
  });

  it('desenvuelve data: [] como lista vacía y no como error', () => {
    let result!: WorkoutExerciseDetail[] | null;

    service
      .getWorkoutExercises(workoutId)
      .subscribe((value) => (result = value));

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/exercises`)
      .flush({
        success: true,
        message: 'Ejercicios del entrenamiento obtenidos correctamente',
        data: [],
      });

    expect(result).toEqual([]);
  });

  it('convierte success:false en BusinessError', () => {
    let received: unknown = null;

    service.getWorkoutExercises(workoutId).subscribe({
      error: (value: unknown) => (received = value),
    });

    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/exercises`)
      .flush({ success: false, message: 'Entrenamiento no encontrado' });

    expect(received instanceof BusinessError).toBeTrue();
    expect((received as BusinessError).message).toBe(
      'Entrenamiento no encontrado',
    );
  });

  it('propaga 404/500 del detalle sin transformarlos en vacío', () => {
    const errors: unknown[] = [];

    service.getWorkoutExercises(workoutId).subscribe({
      error: (value: unknown) => errors.push(value),
    });
    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/exercises`)
      .flush(
        { success: false, message: 'Entrenamiento no encontrado' },
        { status: 404, statusText: 'Not Found' },
      );

    service.getWorkoutExercises(workoutId).subscribe({
      error: (value: unknown) => errors.push(value),
    });
    http
      .expectOne(`${baseUrl}/workouts/${workoutId}/exercises`)
      .flush(
        { success: false, message: 'Error interno', errorId: 'e2e' },
        { status: 500, statusText: 'Internal Server Error' },
      );

    expect((errors[0] as { status?: number }).status).toBe(404);
    expect((errors[1] as { status?: number }).status).toBe(500);
  });
});
