import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { SKIP_GLOBAL_ERROR_ALERT } from '../errors/alert-context';
import { SKIP_GLOBAL_LOADING } from '../interceptors/loading-context';
import { PagedResult } from '../models/paged-result.model';
import { Routine } from '../models/routine.model';
import {
  ActiveWorkout,
  ActiveWorkoutPointer,
  WorkoutSummary,
} from '../models/workout.model';
import { ActiveWorkoutService } from './active-workout.service';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';

const BASE_URL = 'https://localhost:7203/api';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const WORKOUT_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_WORKOUT_ID = '44444444-4444-4444-8444-444444444444';
const ROUTINE_ID = '55555555-5555-4555-8555-555555555555';
const ROUTINE_NAME = 'Push A';

function makeToken(userId: string): string {
  const payload = btoa(JSON.stringify({ nameid: userId, email: 'e2e@demo.com' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `e30.${payload}.firma-spec`;
}

function makeSummary(overrides: Partial<WorkoutSummary> = {}): WorkoutSummary {
  return {
    id: WORKOUT_ID,
    startedAt: '2026-11-12T10:00:00.000Z',
    finishedAt: null,
    routineName: ROUTINE_NAME,
    status: 0,
    durationSeconds: null,
    ...overrides,
  };
}

function makeRoutine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: ROUTINE_ID,
    name: ROUTINE_NAME,
    description: null,
    frequencyType: null,
    daysOfWeek: null,
    intervalDays: null,
    ...overrides,
  };
}

function workoutPage(items: readonly WorkoutSummary[]): PagedResult<WorkoutSummary> {
  return {
    items: [...items],
    page: 1,
    pageSize: 1,
    totalCount: items.length,
    totalPages: items.length > 0 ? 1 : 0,
  };
}

function routinePage(items: readonly Routine[]): PagedResult<Routine> {
  return {
    items: [...items],
    page: 1,
    pageSize: 100,
    totalCount: items.length,
    totalPages: 1,
  };
}

/**
 * Spec de `ActiveWorkoutService` — ampliación ANG-015 (T-ANG015-09).
 *
 * Cubre detección por API, resolución por puntero/nombre, punteros ajenos o
 * corruptos, `clear` selectivo, deduplicación en vuelo, conservación ante error
 * de red y limpieza al cerrar sesión. Nunca se guardan tokens.
 */
describe('ActiveWorkoutService', () => {
  let http: HttpTestingController;
  let tokenService: TokenService;

  const pointerKey = (userId: string) => `gym-tracker.active-workout.${userId}`;

  function saveSession(userId = USER_ID): void {
    tokenService.saveSession({
      userId,
      email: 'e2e@demo.com',
      token: makeToken(userId),
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
  }

  function makeService(userId = USER_ID): ActiveWorkoutService {
    saveSession(userId);
    return TestBed.inject(ActiveWorkoutService);
  }

  function writePointer(pointer: ActiveWorkoutPointer, userId = USER_ID): void {
    localStorage.setItem(pointerKey(userId), JSON.stringify(pointer));
  }

  function activeRequest() {
    return http.expectOne(
      (request) =>
        request.url === `${BASE_URL}/workouts` &&
        request.params.get('page') === '1' &&
        request.params.get('pageSize') === '1',
    );
  }

  function lookupRequest(name = ROUTINE_NAME) {
    return http.expectOne(
      (request) =>
        request.url === `${BASE_URL}/routines` &&
        request.params.get('name') === name &&
        request.params.get('pageSize') === '100',
    );
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: BASE_URL },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    tokenService = TestBed.inject(TokenService);
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('detecta el activo más reciente con page=1&pageSize=1 y usa el puntero propio', () => {
    writePointer({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: ROUTINE_NAME,
      startedAt: '2026-11-12T10:00:00.000Z',
    });
    const service = makeService();
    const values: (ActiveWorkout | null)[] = [];
    service.active$.subscribe((value) => values.push(value));

    let result!: ActiveWorkout | null;
    service.refresh().subscribe((value) => (result = value));

    activeRequest().flush(workoutPage([makeSummary()]));

    expect(result).toEqual({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: ROUTINE_NAME,
      startedAt: '2026-11-12T10:00:00.000Z',
    });
    expect(values[values.length - 1]).toEqual(result);
    http.expectNone(`${BASE_URL}/routines`);
  });

  it('sin activo (status 1) emite null y elimina el puntero', () => {
    writePointer({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: ROUTINE_NAME,
      startedAt: '2026-11-12T10:00:00.000Z',
    });
    const service = makeService();
    let result: ActiveWorkout | null = {} as ActiveWorkout;

    service.refresh().subscribe((value) => (result = value));
    activeRequest().flush(
      workoutPage([
        makeSummary({ status: 1, finishedAt: '2026-11-12T11:00:00.000Z' }),
      ]),
    );

    expect(result).toBeNull();
    expect(localStorage.getItem(pointerKey(USER_ID))).toBeNull();
  });

  it('resuelve por nombre exacto e insensible a mayúsculas si no hay puntero', () => {
    const service = makeService();
    let result!: ActiveWorkout | null;

    service.refresh().subscribe((value) => (result = value));
    activeRequest().flush(workoutPage([makeSummary({ routineName: 'push a' })]));

    lookupRequest('push a').flush(
      routinePage([makeRoutine({ name: 'Otra' }), makeRoutine({ name: 'PUSH A' })]),
    );

    expect(result?.routineId).toBe(ROUTINE_ID);
    expect(result?.routineName).toBe('push a');

    const stored = JSON.parse(localStorage.getItem(pointerKey(USER_ID)) ?? 'null') as
      | ActiveWorkoutPointer
      | null;
    expect(stored?.routineId).toBe(ROUTINE_ID);
    expect(JSON.stringify(stored)).not.toContain('token');
  });

  it('no acepta una coincidencia parcial del nombre', () => {
    const service = makeService();
    let result!: ActiveWorkout | null;

    service.refresh().subscribe((value) => (result = value));
    activeRequest().flush(workoutPage([makeSummary({ routineName: 'Push' })]));
    lookupRequest('Push').flush(
      routinePage([makeRoutine({ name: 'Push A' }), makeRoutine({ name: 'Push B' })]),
    );

    expect(result?.routineId).toBeNull();
    expect(localStorage.getItem(pointerKey(USER_ID))).toBeNull();
  });

  it('si el nombre no coincide, mantiene el activo con routineId null', () => {
    const service = makeService();
    let result!: ActiveWorkout | null;

    service.refresh().subscribe((value) => (result = value));
    activeRequest().flush(workoutPage([makeSummary({ routineName: 'Renombrada' })]));
    lookupRequest('Renombrada').flush(routinePage([]));

    expect(result).toEqual({
      workoutId: WORKOUT_ID,
      routineId: null,
      routineName: 'Renombrada',
      startedAt: '2026-11-12T10:00:00.000Z',
    });
  });

  it('ignora un puntero de otro workout y usa el respaldo por nombre', () => {
    writePointer({
      workoutId: OTHER_WORKOUT_ID,
      routineId: 'otra-rutina',
      routineName: 'Otra',
      startedAt: '2026-11-11T10:00:00.000Z',
    });
    const service = makeService();
    let result!: ActiveWorkout | null;

    service.refresh().subscribe((value) => (result = value));
    activeRequest().flush(workoutPage([makeSummary()]));
    lookupRequest().flush(routinePage([makeRoutine()]));

    expect(result?.routineId).toBe(ROUTINE_ID);
  });

  it('descarta un puntero corrupto o ajeno sin romper la detección', () => {
    localStorage.setItem(pointerKey(USER_ID), '{no-json');
    writePointer(
      {
        workoutId: WORKOUT_ID,
        routineId: 'ajena',
        routineName: 'Ajena',
        startedAt: '2026-11-12T10:00:00.000Z',
      },
      OTHER_USER_ID,
    );
    const service = makeService();
    let result!: ActiveWorkout | null;

    service.refresh().subscribe((value) => (result = value));
    activeRequest().flush(workoutPage([makeSummary()]));
    lookupRequest().flush(routinePage([makeRoutine()]));

    expect(result?.routineId).toBe(ROUTINE_ID);
    expect(JSON.parse(localStorage.getItem(pointerKey(USER_ID)) ?? 'null')).toEqual({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: ROUTINE_NAME,
      startedAt: '2026-11-12T10:00:00.000Z',
    });
  });

  it('conserva el último estado ante un error de red', () => {
    writePointer({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: ROUTINE_NAME,
      startedAt: '2026-11-12T10:00:00.000Z',
    });
    const service = makeService();
    const values: (ActiveWorkout | null)[] = [];
    service.active$.subscribe((value) => values.push(value));

    service.refresh().subscribe();
    activeRequest().flush(workoutPage([makeSummary()]));

    let afterError!: ActiveWorkout | null;
    service.refresh().subscribe((value) => (afterError = value));
    activeRequest().error(new ProgressEvent('error'), {
      status: 0,
      statusText: 'Unknown Error',
    });

    expect(afterError?.workoutId).toBe(WORKOUT_ID);
    expect(values[values.length - 1]?.workoutId).toBe(WORKOUT_ID);
  });

  it('clear sin id limpia; con otro id no toca el activo', () => {
    const service = makeService();
    service.setActiveFromStart(WORKOUT_ID, ROUTINE_ID, ROUTINE_NAME);
    let result: ActiveWorkout | null = service.isCurrent(WORKOUT_ID)
      ? { workoutId: WORKOUT_ID, routineId: ROUTINE_ID, routineName: ROUTINE_NAME, startedAt: '' }
      : null;

    service.clear(OTHER_WORKOUT_ID);
    expect(service.isCurrent(WORKOUT_ID)).toBeTrue();
    expect(localStorage.getItem(pointerKey(USER_ID))).not.toBeNull();

    service.active$.subscribe((value) => (result = value));
    service.clear(WORKOUT_ID);

    expect(result).toBeNull();
    expect(service.isCurrent(WORKOUT_ID)).toBeFalse();
    expect(localStorage.getItem(pointerKey(USER_ID))).toBeNull();
  });

  it('deduplica refresh en vuelo y comparte una sola petición', () => {
    writePointer({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: ROUTINE_NAME,
      startedAt: '2026-11-12T10:00:00.000Z',
    });
    const service = makeService();
    let first!: ActiveWorkout | null;
    let second!: ActiveWorkout | null;

    service.refresh().subscribe((value) => (first = value));
    service.refresh().subscribe((value) => (second = value));

    activeRequest().flush(workoutPage([makeSummary()]));

    expect(first?.workoutId).toBe(WORKOUT_ID);
    expect(second?.workoutId).toBe(WORKOUT_ID);
    http.expectNone(`${BASE_URL}/workouts`);
  });

  it('muestra loading en el refresco pero silencia solo la alerta global', () => {
    const service = makeService();
    service.refresh().subscribe();

    const active = activeRequest();
    expect(active.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    expect(active.request.context.get(SKIP_GLOBAL_LOADING)).toBeFalse();
    active.flush(workoutPage([makeSummary()]));

    const lookup = lookupRequest();
    expect(lookup.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    expect(lookup.request.context.get(SKIP_GLOBAL_LOADING)).toBeFalse();
    lookup.flush(routinePage([makeRoutine()]));
  });

  it('sin token no consulta ni emite activo', () => {
    const service = TestBed.inject(ActiveWorkoutService);
    let result: ActiveWorkout | null = {} as ActiveWorkout;

    service.refresh().subscribe((value) => (result = value));

    expect(result).toBeNull();
    http.expectNone(`${BASE_URL}/workouts`);
  });

  it('escribe el puntero al iniciar con solo ids/nombre/fecha (sin tokens)', () => {
    const service = makeService();
    let result!: ActiveWorkout | null;
    service.active$.subscribe((value) => (result = value));

    service.setActiveFromStart(WORKOUT_ID, ROUTINE_ID, ROUTINE_NAME);

    const raw = localStorage.getItem(pointerKey(USER_ID));
    expect(raw).not.toBeNull();
    expect(Object.keys(JSON.parse(raw ?? '{}')).sort()).toEqual([
      'routineId',
      'routineName',
      'startedAt',
      'workoutId',
    ]);
    expect(raw).not.toContain('token');
    expect(raw).not.toContain('firma-spec');
    expect(result?.workoutId).toBe(WORKOUT_ID);
    expect(service.isCurrent(WORKOUT_ID)).toBeTrue();
  });

  it('degrada en silencio si localStorage bloquea la escritura', () => {
    const service = makeService();
    spyOn(Storage.prototype, 'setItem').and.callFake((key: string) => {
      if (key.startsWith('gym-tracker.active-workout.')) {
        throw new Error('Storage bloqueado');
      }
    });

    let result!: ActiveWorkout | null;
    service.active$.subscribe((value) => (result = value));

    expect(() =>
      service.setActiveFromStart(WORKOUT_ID, ROUTINE_ID, ROUTINE_NAME),
    ).not.toThrow();
    expect(result?.workoutId).toBe(WORKOUT_ID);
  });

  it('al cerrar la sesión emite null y limpia el puntero del usuario anterior', () => {
    const service = makeService();
    service.setActiveFromStart(WORKOUT_ID, ROUTINE_ID, ROUTINE_NAME);
    expect(localStorage.getItem(pointerKey(USER_ID))).not.toBeNull();

    let result!: ActiveWorkout | null;
    service.active$.subscribe((value) => (result = value));

    TestBed.inject(AuthService).logout();

    expect(result).toBeNull();
    expect(localStorage.getItem(pointerKey(USER_ID))).toBeNull();
  });
});
