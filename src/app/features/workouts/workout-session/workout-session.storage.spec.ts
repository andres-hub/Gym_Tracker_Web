import { WorkoutSessionState } from '../../../core/models/workout.model';
import {
  WORKOUT_SESSION_PREFIX,
  clearWorkoutSession,
  defaultSessionStorage,
  isWorkoutSessionState,
  readWorkoutSession,
  workoutSessionKey,
  writeWorkoutSession,
} from './workout-session.storage';

/**
 * Spec del helper de `sessionStorage` — ANG-015 (T-ANG015-06 / D8(b)).
 *
 * Verifica clave y forma, lectura validada, escritura/borrado, entrada ajena,
 * corrupción y degradación silenciosa sin excepciones.
 */
class FakeStorage implements Storage {
  private readonly data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  /** Acceso directo para preparar casos corruptos. */
  raw(key: string): string | null {
    return this.getItem(key);
  }
}

function makeSession(overrides: Partial<WorkoutSessionState> = {}): WorkoutSessionState {
  return {
    workoutId: 'workout-1',
    routineId: 'routine-1',
    routineName: 'Empuje',
    startedAtLocal: '2026-11-12T10:00:00.000Z',
    currentExerciseIndex: 1,
    sets: [
      { exerciseId: 'ex-1', setNumber: 1, status: 'completed', setId: 'set-1' },
      { exerciseId: 'ex-1', setNumber: 2, status: 'pending' },
    ],
    ...overrides,
  };
}

describe('workout-session storage', () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
  });

  it('usa la clave gym-tracker.workout-session.<workoutId>', () => {
    expect(workoutSessionKey('abc')).toBe('gym-tracker.workout-session.abc');
    expect(WORKOUT_SESSION_PREFIX).toBe('gym-tracker.workout-session.');
  });

  it('escribe y lee una entrada válida', () => {
    const session = makeSession();

    expect(writeWorkoutSession(session, storage)).toBeTrue();
    expect(storage.raw(workoutSessionKey('workout-1'))).not.toBeNull();
    expect(readWorkoutSession('workout-1', storage)).toEqual(session);
  });

  it('no guarda tokens ni datos sensibles', () => {
    writeWorkoutSession(makeSession({ routineName: 'Empuje' }), storage);
    const raw = storage.raw(workoutSessionKey('workout-1')) ?? '';

    expect(raw).not.toContain('token');
    expect(raw).not.toContain('Authorization');
    expect(raw).not.toContain('password');
    expect(raw).not.toContain('email');
    expect(Object.keys(JSON.parse(raw) as object).sort()).toEqual([
      'currentExerciseIndex',
      'routineId',
      'routineName',
      'sets',
      'startedAtLocal',
      'workoutId',
    ]);
  });

  it('devuelve null si no existe la entrada', () => {
    expect(readWorkoutSession('missing', storage)).toBeNull();
  });

  it('ignora JSON inválido sin lanzar', () => {
    storage.setItem(workoutSessionKey('workout-1'), '{no-json');

    expect(readWorkoutSession('workout-1', storage)).toBeNull();
  });

  it('ignora una entrada de otro workoutId aunque esté bajo la misma clave', () => {
    storage.setItem(
      workoutSessionKey('workout-1'),
      JSON.stringify(makeSession({ workoutId: 'workout-other' })),
    );

    expect(readWorkoutSession('workout-1', storage)).toBeNull();
  });

  it('valida la forma: null, arrays, estados e índice inválidos', () => {
    expect(isWorkoutSessionState(null)).toBeFalse();
    expect(isWorkoutSessionState([])).toBeFalse();
    expect(isWorkoutSessionState('texto')).toBeFalse();
    expect(
      isWorkoutSessionState(makeSession({ currentExerciseIndex: -1 })),
    ).toBeFalse();
    expect(
      isWorkoutSessionState(makeSession({ currentExerciseIndex: 1.5 })),
    ).toBeFalse();
    expect(
      isWorkoutSessionState(
        makeSession({
          sets: [{ exerciseId: 'ex-1', setNumber: 0, status: 'completed' }],
        }),
      ),
    ).toBeFalse();
    expect(
      isWorkoutSessionState(
        makeSession({
          sets: [{ exerciseId: 'ex-1', setNumber: 1, status: 'unknown' as never }],
        }),
      ),
    ).toBeFalse();
    expect(
      isWorkoutSessionState(
        makeSession({
          sets: [
            {
              exerciseId: 'ex-1',
              setNumber: 1,
              status: 'completed',
              setId: 42 as unknown as string,
            },
          ],
        }),
      ),
    ).toBeFalse();
    expect(
      isWorkoutSessionState(
        makeSession({
          sets: [{ exerciseId: '', setNumber: 1, status: 'completed' }],
        }),
      ),
    ).toBeFalse();
  });

  it('acepta los cuatro estados y setId opcional', () => {
    const states = ['pending', 'saving', 'completed', 'error'] as const;
    const session = makeSession({
      sets: states.map((status, index) => ({
        exerciseId: 'ex-1',
        setNumber: index + 1,
        status,
      })),
    });

    expect(isWorkoutSessionState(session)).toBeTrue();
    expect(writeWorkoutSession(session, storage)).toBeTrue();
  });

  it('acepta y conserva los valores editados y las marcas opcionales', () => {
    const session = makeSession({
      sets: [
        {
          exerciseId: 'ex-1',
          setNumber: 1,
          status: 'completed',
          setId: 'set-1',
          weight: 72.5,
          repetitions: 6,
          startedAt: '2026-11-12T10:00:00.000Z',
          finishedAt: '2026-11-12T10:00:01.000Z',
        },
        { exerciseId: 'ex-1', setNumber: 2, status: 'pending', removed: true },
      ],
    });

    expect(isWorkoutSessionState(session)).toBeTrue();
    expect(writeWorkoutSession(session, storage)).toBeTrue();
    expect(readWorkoutSession('workout-1', storage)).toEqual(session);
  });

  it('acepta y conserva la marca added de las filas añadidas', () => {
    const session = makeSession({
      sets: [
        {
          exerciseId: 'ex-1',
          setNumber: 4,
          status: 'pending',
          repetitions: 8,
          weight: 65,
          added: true,
        },
      ],
    });

    expect(isWorkoutSessionState(session)).toBeTrue();
    expect(writeWorkoutSession(session, storage)).toBeTrue();
    expect(readWorkoutSession('workout-1', storage)).toEqual(session);
  });

  it('rechaza added con un valor distinto de true', () => {
    expect(
      isWorkoutSessionState(
        makeSession({
          sets: [
            {
              exerciseId: 'ex-1',
              setNumber: 1,
              status: 'pending',
              added: false as unknown as true,
            },
          ],
        }),
      ),
    ).toBeFalse();
  });

  it('rechaza valores opcionales con tipos o rangos inválidos', () => {
    const invalidValues: readonly Partial<WorkoutSessionState['sets'][number]>[] = [
      { weight: -1 },
      { weight: '60' as unknown as number },
      { repetitions: 0 },
      { repetitions: 2.5 },
      { startedAt: 42 as unknown as string },
      { finishedAt: '' },
    ];

    for (const invalid of invalidValues) {
      const session = makeSession({
        sets: [{ exerciseId: 'ex-1', setNumber: 1, status: 'completed', ...invalid }],
      });
      expect(isWorkoutSessionState(session)).toBeFalse();
    }
  });

  it('no escribe una entrada con forma inválida', () => {
    expect(
      writeWorkoutSession(
        makeSession({ workoutId: '' }),
        storage,
      ),
    ).toBeFalse();
    expect(storage.length).toBe(0);
  });

  it('degrada si el almacenamiento no está disponible', () => {
    expect(readWorkoutSession('workout-1', null)).toBeNull();
    expect(writeWorkoutSession(makeSession(), null)).toBeFalse();
    expect(() => clearWorkoutSession('workout-1', null)).not.toThrow();
  });

  it('degrada si getItem lanza', () => {
    spyOn(storage, 'getItem').and.throwError('bloqueado');

    expect(readWorkoutSession('workout-1', storage)).toBeNull();
  });

  it('degrada si setItem lanza (cuota o bloqueo)', () => {
    spyOn(storage, 'setItem').and.throwError('QuotaExceededError');

    expect(writeWorkoutSession(makeSession(), storage)).toBeFalse();
  });

  it('degrada si removeItem lanza', () => {
    spyOn(storage, 'removeItem').and.throwError('bloqueado');

    expect(() => clearWorkoutSession('workout-1', storage)).not.toThrow();
  });

  it('borra solo la clave del workoutId actual', () => {
    writeWorkoutSession(makeSession(), storage);
    writeWorkoutSession(makeSession({ workoutId: 'workout-2' }), storage);

    clearWorkoutSession('workout-1', storage);

    expect(readWorkoutSession('workout-1', storage)).toBeNull();
    expect(readWorkoutSession('workout-2', storage)).not.toBeNull();
  });

  it('sobrescribe la entrada de la misma sesión', () => {
    writeWorkoutSession(makeSession(), storage);
    const updated = makeSession({
      currentExerciseIndex: 0,
      sets: [{ exerciseId: 'ex-1', setNumber: 1, status: 'completed', setId: 'set-9' }],
    });

    writeWorkoutSession(updated, storage);

    expect(readWorkoutSession('workout-1', storage)).toEqual(updated);
  });

  it('prefiere sessionStorage (nunca localStorage) por defecto', () => {
    const localSet = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const storageRef = defaultSessionStorage();

    expect(storageRef).not.toBeNull();
    writeWorkoutSession(makeSession(), storageRef);
    clearWorkoutSession('workout-1', storageRef);

    const keys = localSet.calls.allArgs().map((args) => args[0]);
    expect(keys).toContain(workoutSessionKey('workout-1'));
    expect(keys.some((key) => key.includes('local'))).toBeFalse();
  });
});
