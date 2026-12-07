import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { skipGlobalErrorAlert, SKIP_GLOBAL_ERROR_ALERT } from '../errors/alert-context';
import { BusinessError } from '../errors/api-error.model';
import { PagedResult } from '../models/paged-result.model';
import { Routine } from '../models/routine.model';
import { RoutineService } from './routine.service';

/**
 * Spec de `RoutineService` — ANG-008.
 *
 * Verifica la URL, el body exacto del contrato y la resolución de
 * `Result<Guid>` (éxito y error de negocio 200).
 */
describe('RoutineService', () => {
  let service: RoutineService;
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

    service = TestBed.inject(RoutineService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('crea una rutina con nombre y devuelve el Guid', () => {
    let id = '';
    service.createRoutine({ name: 'Pecho y tríceps' }).subscribe((result) => {
      id = result;
    });

    const req = http.expectOne(`${baseUrl}/routines`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Pecho y tríceps' });
    req.flush({
      success: true,
      message: 'Rutina creada correctamente',
      data: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    });

    expect(id).toBe('3fa85f64-5717-4562-b3fc-2c963f66afa6');
  });

  it('envía frequencyType numérico y daysOfWeek canónico', () => {
    service
      .createRoutine({ name: 'Pecho', frequencyType: 1, daysOfWeek: 'Monday,Thursday' })
      .subscribe();

    const req = http.expectOne(`${baseUrl}/routines`);
    expect(req.request.body).toEqual({
      name: 'Pecho',
      frequencyType: 1,
      daysOfWeek: 'Monday,Thursday',
    });
    req.flush({ success: true, message: 'ok', data: 'id' });
  });

  it('envía intervalDays para EveryXDays', () => {
    service.createRoutine({ name: 'Full body', frequencyType: 2, intervalDays: 3 }).subscribe();

    const req = http.expectOne(`${baseUrl}/routines`);
    expect(req.request.body).toEqual({
      name: 'Full body',
      frequencyType: 2,
      intervalDays: 3,
    });
    req.flush({ success: true, message: 'ok', data: 'id' });
  });

  it('lanza BusinessError si el envelope 200 trae success:false', () => {
    let error: unknown = null;
    service.createRoutine({ name: 'Duplicada' }).subscribe({
      error: (value: unknown) => {
        error = value;
      },
    });

    const req = http.expectOne(`${baseUrl}/routines`);
    req.flush({ success: false, message: 'Ya existe una rutina con ese nombre', data: null });

    expect(error instanceof BusinessError).toBeTrue();
    expect((error as BusinessError).message).toBe('Ya existe una rutina con ese nombre');
  });

  it('lista rutinas con page, pageSize y name normalizado', () => {
    let result: PagedResult<Routine> | undefined;

    service.getMyRoutines({ page: 2, pageSize: 10, name: '  empuje  ' }).subscribe((value) => {
      result = value;
    });

    const req = http.expectOne((request) => request.url === `${baseUrl}/routines`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');
    expect(req.request.params.get('name')).toBe('empuje');

    const body: PagedResult<Routine> = {
      items: [
        {
          id: '7c3c5336-3f9b-4f5a-9e1b-2a2f5f1d3a01',
          name: 'Empuje',
          description: null,
          frequencyType: 1,
          daysOfWeek: 'Tuesday,Friday',
          intervalDays: null,
        },
      ],
      page: 2,
      pageSize: 10,
      totalCount: 1,
      totalPages: 2,
    };
    req.flush(body);

    expect(result).toEqual(body);
  });

  it('omite name vacío y no espera un envelope Result<T>', () => {
    service.getMyRoutines({ page: 1, pageSize: 20, name: '   ' }).subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/routines`);
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('20');
    expect(req.request.params.has('name')).toBeFalse();

    req.flush({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 });
  });

  it('lista los ejercicios de una rutina resolviendo Result<List>', () => {
    let result: unknown;
    const dto = {
      id: 're-1',
      routineId: 'routine-1',
      routine: 'Empuje',
      exerciseId: 'exercise-1',
      exercise: 'Press de banca',
      videoLink: null,
      animationLink: null,
      sets: 3,
      repetitions: 10,
      weight: 50,
      restTimeSeconds: 90,
      order: 1,
    };

    service.getRoutineExercises('routine-1').subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/routines/routine-1/exercises`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, message: 'Proceso exitoso', data: [dto] });

    expect(result).toEqual([dto]);
  });

  it('propaga el HttpContext opcional de skipGlobalErrorAlert (ANG-015)', () => {
    service
      .getRoutineExercises('routine-1', skipGlobalErrorAlert())
      .subscribe();

    const req = http.expectOne(`${baseUrl}/routines/routine-1/exercises`);
    expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    req.flush({ success: true, message: 'Proceso exitoso', data: [] });
  });

  it('mantiene el contexto global por defecto sin el parámetro opcional', () => {
    service.getRoutineExercises('routine-1').subscribe();

    const req = http.expectOne(`${baseUrl}/routines/routine-1/exercises`);
    expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeFalse();
    req.flush({ success: true, message: 'Proceso exitoso', data: [] });
  });

  it('agrega un ejercicio a la rutina y devuelve el id de la asociación', () => {
    let id = '';
    const payload = {
      exerciseId: 'exercise-1',
      sets: 3,
      repetitions: 10,
      weight: 50,
      restTimeSeconds: 90,
    };

    service.addRoutineExercise('routine-1', payload).subscribe((value) => (id = value));

    const req = http.expectOne(`${baseUrl}/routines/routine-1/exercises`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({ success: true, message: 'Ejercicio agregado a la rutina', data: 're-1' });

    expect(id).toBe('re-1');
  });

  it('actualiza un ejercicio de la rutina con el body exacto', () => {
    let result: unknown;
    const payload = { sets: 4, repetitions: 12, weight: 60, restTimeSeconds: 120 };

    service.updateRoutineExercise('routine-1', 're-1', payload).subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/routines/routine-1/exercises/re-1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(payload);

    const dto = {
      id: 're-1',
      routineId: 'routine-1',
      routine: '',
      exerciseId: 'exercise-1',
      exercise: '',
      videoLink: null,
      animationLink: null,
      sets: 4,
      repetitions: 12,
      weight: 60,
      restTimeSeconds: 120,
      order: 1,
    };
    req.flush({ success: true, message: 'Configuracion actualizada con exito', data: dto });

    expect(result).toEqual(dto);
  });

  it('elimina un ejercicio usando la ruta sin routineId', () => {
    let id = '';

    service.deleteRoutineExercise('re-1').subscribe((value) => (id = value));

    const req = http.expectOne(`${baseUrl}/routines/exercises/re-1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, message: 'Ejercicio quitado de la rutina', data: 're-1' });

    expect(id).toBe('re-1');
  });

  it('reordena los ejercicios con PUT, body completo y devuelve el routineId', () => {
    let result = '';
    const payload = {
      items: [
        { routineExerciseId: 're-3', order: 1 },
        { routineExerciseId: 're-1', order: 2 },
        { routineExerciseId: 're-2', order: 3 },
      ],
    };

    service.reorderRoutineExercises('routine-1', payload).subscribe((value) => (result = value));

    const req = http.expectOne(`${baseUrl}/routines/routine-1/exercises/order`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      items: [
        { routineExerciseId: 're-3', order: 1 },
        { routineExerciseId: 're-1', order: 2 },
        { routineExerciseId: 're-2', order: 3 },
      ],
    });
    expect(Object.keys(req.request.body as object)).toEqual(['items']);
    req.flush({
      success: true,
      message: 'Orden de los ejercicios actualizado correctamente',
      data: 'routine-1',
    });

    expect(result).toBe('routine-1');
  });

  it('lanza BusinessError si el reordenamiento devuelve 200 con success:false', () => {
    let error: unknown = null;

    service
      .reorderRoutineExercises('routine-1', {
        items: [{ routineExerciseId: 're-1', order: 1 }],
      })
      .subscribe({
        error: (value: unknown) => {
          error = value;
        },
      });

    const req = http.expectOne(`${baseUrl}/routines/routine-1/exercises/order`);
    req.flush({
      success: false,
      message: 'La lista debe incluir todos los ejercicios de la rutina',
      data: null,
    });

    expect(error instanceof BusinessError).toBeTrue();
    expect((error as BusinessError).message).toBe(
      'La lista debe incluir todos los ejercicios de la rutina',
    );
  });

  it('actualiza una rutina con el body completo de cinco campos', () => {
    let id = '';
    const payload = {
      name: 'Pecho y tríceps',
      description: 'Bloque de fuerza',
      frequencyType: 1 as const,
      daysOfWeek: 'Monday,Thursday',
      intervalDays: null,
    };

    service.updateRoutine('routine-1', payload).subscribe((value) => (id = value));

    const req = http.expectOne(`${baseUrl}/routines/routine-1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(payload);
    req.flush({ success: true, message: 'Proceso exitoso', data: 'routine-1' });

    expect(id).toBe('routine-1');
  });

  it('lanza BusinessError si el PUT devuelve 200 con success:false', () => {
    let error: unknown = null;
    service
      .updateRoutine('routine-1', {
        name: 'Duplicada',
        description: null,
        frequencyType: null,
        daysOfWeek: null,
        intervalDays: null,
      })
      .subscribe({
        error: (value: unknown) => {
          error = value;
        },
      });

    const req = http.expectOne(`${baseUrl}/routines/routine-1`);
    req.flush({ success: false, message: 'Ya existe otra rutina con ese nombre', data: null });

    expect(error instanceof BusinessError).toBeTrue();
  });

  describe('deleteRoutine', () => {
    const routineId = '3f7d5c62-8b1e-4a9f-b2c3-1d4e5f6a7b8c';

    function expectDelete() {
      return http.expectOne(`${baseUrl}/routines/${routineId}`);
    }

    it('ejecuta DELETE sin body ni query params y devuelve el routineId', () => {
      let result = '';

      service.deleteRoutine(routineId).subscribe((value) => (result = value));

      const req = expectDelete();
      expect(req.request.method).toBe('DELETE');
      expect(req.request.body).toBeNull();
      expect(req.request.params.keys().length).toBe(0);
      expect(req.request.headers.has('Content-Type')).toBeFalse();

      req.flush({
        success: true,
        message: 'Rutina desactivada correctamente',
        data: routineId,
      });

      expect(result).toBe(routineId);
    });

    it('lanza BusinessError si el envelope 200 trae success:false', () => {
      let error: unknown = null;

      service.deleteRoutine(routineId).subscribe({
        error: (value: unknown) => {
          error = value;
        },
      });

      expectDelete().flush({ success: false, message: 'Rutina no encontrada', data: null });

      expect(error instanceof BusinessError).toBeTrue();
      expect((error as BusinessError).message).toBe('Rutina no encontrada');
    });

    it('propaga sin transformar los errores 401, 403, 404, 500 y red', () => {
      const cases: readonly { readonly status: number; readonly statusText: string }[] = [
        { status: 401, statusText: 'Unauthorized' },
        { status: 403, statusText: 'Forbidden' },
        { status: 404, statusText: 'Not Found' },
        { status: 500, statusText: 'Server Error' },
      ];

      for (const { status, statusText } of cases) {
        let received: { status?: number } | undefined;

        service.deleteRoutine(routineId).subscribe({
          error: (value: { status?: number }) => {
            received = value;
          },
        });

        expectDelete().flush({ success: false, message: statusText }, { status, statusText });

        expect(received?.status).toBe(status);
      }

      let networkError: unknown = null;
      service.deleteRoutine(routineId).subscribe({
        error: (value: unknown) => {
          networkError = value;
        },
      });

      expectDelete().error(new ProgressEvent('error'));

      expect((networkError as { status?: number } | undefined)?.status).toBe(0);
    });

    it('trata dos DELETE consecutivos como idempotentes', () => {
      const results: string[] = [];

      service.deleteRoutine(routineId).subscribe((value) => results.push(value));
      expectDelete().flush({
        success: true,
        message: 'Rutina desactivada correctamente',
        data: routineId,
      });

      service.deleteRoutine(routineId).subscribe((value) => results.push(value));
      expectDelete().flush({
        success: true,
        message: 'Rutina desactivada correctamente',
        data: routineId,
      });

      expect(results).toEqual([routineId, routineId]);
      http.expectNone((request) => request.url.startsWith(`${baseUrl}/routines/${routineId}`));
    });
  });

  describe('getNextRoutine', () => {
    it('consulta GET /routines/next sin parámetros y devuelve la recomendación', () => {
      let result: { id: string; name: string } | null | undefined;
      service.getNextRoutine().subscribe((value) => (result = value));

      const request = http.expectOne(`${baseUrl}/routines/next`);
      expect(request.request.method).toBe('GET');
      expect(request.request.params.keys().length).toBe(0);
      expect(request.request.body).toBeNull();

      request.flush({
        success: true,
        message: 'Próximo entrenamiento obtenido correctamente',
        data: { id: 'routine-1', name: 'Pecho' },
      });

      expect(result).toEqual({ id: 'routine-1', name: 'Pecho' });
    });

    it('devuelve null cuando no hay rutinas activas', () => {
      let result: { id: string; name: string } | null | undefined;
      service.getNextRoutine().subscribe((value) => (result = value));

      http
        .expectOne(`${baseUrl}/routines/next`)
        .flush({ success: true, message: 'No hay rutinas activas', data: null });

      expect(result).toBeNull();
    });

    it('propaga el contexto de petición de fondo', () => {
      service.getNextRoutine(skipGlobalErrorAlert()).subscribe();

      const request = http.expectOne(`${baseUrl}/routines/next`);
      expect(request.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
      request.flush({ success: true, message: 'No hay rutinas activas', data: null });
    });
  });

  describe('findMyRoutineById', () => {
    function expectLookup(page: number) {
      return http.expectOne(
        (request) =>
          request.url === `${baseUrl}/routines` &&
          request.method === 'GET' &&
          request.params.get('page') === String(page) &&
          request.params.get('pageSize') === '100',
      );
    }

    function pageResult(items: readonly Routine[], page: number, totalPages: number) {
      return {
        items: [...items],
        page,
        pageSize: 100,
        totalCount: items.length,
        totalPages,
      };
    }

    it('encuentra la rutina en la primera página', () => {
      let result: Routine | null | undefined;
      service.findMyRoutineById('routine-2').subscribe((value) => (result = value));

      expectLookup(1).flush(
        pageResult(
          [
            { ...routineDto, id: 'routine-1' },
            { ...routineDto, id: 'routine-2', name: 'Tirón' },
          ],
          1,
          3,
        ),
      );

      expect(result?.id).toBe('routine-2');
      http.expectNone((request) => request.url === `${baseUrl}/routines`);
    });

    it('recorre hasta una página posterior y corta al encontrarla', () => {
      let result: Routine | null | undefined;
      service.findMyRoutineById('routine-3').subscribe((value) => (result = value));

      expectLookup(1).flush(pageResult([routineDto], 1, 3));
      expectLookup(2).flush(
        pageResult([{ ...routineDto, id: 'routine-3', name: 'Pierna' }], 2, 3),
      );

      expect(result?.id).toBe('routine-3');
      expect(result?.name).toBe('Pierna');
      http.expectNone((request) => request.url === `${baseUrl}/routines`);
    });

    it('devuelve null tras agotar las páginas', () => {
      let result: Routine | null | undefined;
      service.findMyRoutineById('routine-x').subscribe((value) => (result = value));

      expectLookup(1).flush(pageResult([routineDto], 1, 2));
      expectLookup(2).flush(pageResult([routineDto], 2, 2));

      expect(result).toBeNull();
    });

    it('respeta el tope defensivo de páginas sin entrar en bucles', () => {
      let result: Routine | null | undefined;
      service.findMyRoutineById('routine-x').subscribe((value) => (result = value));

      for (let page = 1; page <= 50; page++) {
        expectLookup(page).flush(pageResult([routineDto], page, 100));
      }

      expect(result).toBeNull();
      http.expectNone((request) => request.url === `${baseUrl}/routines`);
    });
  });
});

const routineDto: Routine = {
  id: 'routine-1',
  name: 'Empuje',
  description: 'Bloque de fuerza',
  frequencyType: 1,
  daysOfWeek: 'Monday',
  intervalDays: null,
};

