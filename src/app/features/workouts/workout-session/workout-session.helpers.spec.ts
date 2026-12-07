import { RoutineExercise } from '../../../core/models/routine.model';
import { WorkoutSessionState } from '../../../core/models/workout.model';
import {
  applyPersistedMarks,
  applyLastExecutionSets,
  buildAddedSetRow,
  buildExerciseProgress,
  buildSetPayload,
  buildSlides,
  buildUpdatePayload,
  completedSetStates,
  countCompleted,
  countTotal,
  elapsedSince,
  firstPendingRow,
  formatCountdown,
  formatElapsed,
  isGuid,
  isValidRepetitions,
  isValidWeight,
  nextSetNumber,
  progressPercent,
  removeCompletedSet,
  removedSetState,
  sessionSetStates,
  setDurationMs,
  setRowKey,
  sortExercises,
  validExerciseIndex,
} from './workout-session.helpers';

/**
 * Spec de los helpers puros de la sesión — ANG-015 (T-ANG015-03/05/06).
 *
 * Cubre orden, construcción de series, numeración continua por `exerciseId`,
 * hidratación de marcas, payload exacto de la serie y progreso.
 */
function makeExercise(overrides: Partial<RoutineExercise> = {}): RoutineExercise {
  return {
    id: 're-1',
    routineId: 'routine-1',
    routine: 'Empuje',
    exerciseId: 'exercise-1',
    exercise: 'Press de banca',
    videoLink: null,
    animationLink: null,
    sets: 3,
    repetitions: 10,
    weight: 60,
    restTimeSeconds: 90,
    order: 1,
    ...overrides,
  };
}

describe('workout-session helpers', () => {
  it('valida la forma GUID 8-4-4-4-12', () => {
    expect(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afa6')).toBeTrue();
    expect(isGuid('3FA85F64-5717-4562-B3FC-2C963F66AFA6')).toBeTrue();
    expect(isGuid('')).toBeFalse();
    expect(isGuid(null)).toBeFalse();
    expect(isGuid('no-es-un-guid')).toBeFalse();
    expect(isGuid('3fa85f64-5717-4562-b3fc')).toBeFalse();
  });

  it('ordena por order ascendente y desempata por id', () => {
    const list = [
      makeExercise({ id: 'c', order: 2 }),
      makeExercise({ id: 'b', order: 1 }),
      makeExercise({ id: 'a', order: 1 }),
    ];

    expect(sortExercises(list).map((item) => item.id)).toEqual(['a', 'b', 'c']);
    // No muta la lista de entrada.
    expect(list.map((item) => item.id)).toEqual(['c', 'b', 'a']);
  });

  it('construye un slide por ejercicio con una fila por serie', () => {
    const slides = buildSlides([
      makeExercise({
        id: 're-2',
        exerciseId: 'exercise-2',
        order: 2,
        exercise: 'Sentadilla',
        sets: 2,
      }),
      makeExercise({ id: 're-1', order: 1 }),
    ]);

    expect(slides.length).toBe(2);
    expect(slides[0].name).toBe('Press de banca');
    expect(slides[1].name).toBe('Sentadilla');
    expect(slides[0].sets.map((row) => row.setNumber)).toEqual([1, 2, 3]);
    expect(slides[1].sets.map((row) => row.setNumber)).toEqual([1, 2]);
    expect(slides[0].sets[0]).toEqual({
      setNumber: 1,
      repetitions: 10,
      weight: 60,
      status: 'pending',
      setId: null,
      errorMessage: null,
    });
    expect(slides[0].continuesNumbering).toBeFalse();
  });

  it('trunca series y no genera filas con 0, negativos o NaN', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', sets: 0 }),
      makeExercise({ id: 're-2', sets: -2 }),
      makeExercise({ id: 're-3', sets: Number.NaN }),
      makeExercise({ id: 're-4', sets: 2.9 }),
    ]);

    expect(slides[0].sets.length).toBe(0);
    expect(slides[1].sets.length).toBe(0);
    expect(slides[2].sets.length).toBe(0);
    expect(slides[3].sets.length).toBe(2);
  });

  it('numera de forma continua cuando se repite el mismo exerciseId (R1)', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'same', sets: 2, order: 1 }),
      makeExercise({ id: 're-2', exerciseId: 'same', sets: 2, order: 2 }),
      makeExercise({ id: 're-3', exerciseId: 'other', sets: 1, order: 3 }),
    ]);

    expect(slides[0].sets.map((row) => row.setNumber)).toEqual([1, 2]);
    expect(slides[1].sets.map((row) => row.setNumber)).toEqual([3, 4]);
    expect(slides[1].continuesNumbering).toBeTrue();
    expect(slides[2].sets.map((row) => row.setNumber)).toEqual([1]);
    expect(slides[2].continuesNumbering).toBeFalse();
  });

  it('aplica marcas completed con setId y descarta series obsoletas', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 3 }),
    ]);
    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        { exerciseId: 'ex-1', setNumber: 1, status: 'completed', setId: 'set-1' },
        { exerciseId: 'ex-1', setNumber: 2, status: 'pending' },
        { exerciseId: 'ex-1', setNumber: 99, status: 'completed', setId: 'set-99' },
        { exerciseId: 'ex-other', setNumber: 3, status: 'completed', setId: 'set-3' },
      ],
    };

    const marked = applyPersistedMarks(slides, persisted);
    expect(marked[0].sets[0]).toEqual(
      jasmine.objectContaining({ status: 'completed', setId: 'set-1' }),
    );
    expect(marked[0].sets[1].status).toBe('pending');
    expect(marked[0].sets[2].status).toBe('pending');
    // El slide original no se muta.
    expect(slides[0].sets[0].status).toBe('pending');
  });

  it('restaura los valores editados de una serie completada (incluidas marcas)', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 2, repetitions: 10, weight: 60 }),
    ]);
    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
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
      ],
    };

    const marked = applyPersistedMarks(slides, persisted);

    expect(marked[0].sets[0]).toEqual(
      jasmine.objectContaining({
        status: 'completed',
        setId: 'set-1',
        weight: 72.5,
        repetitions: 6,
        startedAt: '2026-11-12T10:00:00.000Z',
        finishedAt: '2026-11-12T10:00:01.000Z',
      }),
    );
    expect(marked[0].sets[1].weight).toBe(60);
    expect(marked[0].sets[1].repetitions).toBe(10);
  });

  it('ignora valores opcionales inválidos de una entrada antigua o corrupta', () => {
    const slides = buildSlides([makeExercise({ repetitions: 10, weight: 60 })]);
    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        {
          exerciseId: 'exercise-1',
          setNumber: 1,
          status: 'completed',
          weight: Number.NaN,
          repetitions: 0,
          startedAt: 'no-fecha',
        },
      ],
    };

    const marked = applyPersistedMarks(slides, persisted);

    expect(marked[0].sets[0].status).toBe('completed');
    expect(marked[0].sets[0].weight).toBe(60);
    expect(marked[0].sets[0].repetitions).toBe(10);
    expect(marked[0].sets[0].startedAt).toBeUndefined();
  });

  it('descarta las series eliminadas en local al hidratar', () => {
    const slides = buildSlides([makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 3 })]);
    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        { exerciseId: 'ex-1', setNumber: 2, status: 'pending', removed: true },
        { exerciseId: 'ex-1', setNumber: 1, status: 'completed', setId: 'set-1' },
      ],
    };

    const marked = applyPersistedMarks(slides, persisted);

    expect(marked[0].sets.map((row) => row.setNumber)).toEqual([1, 3]);
    expect(marked[0].sets.length).toBe(2);
    expect(marked[0].series).toBe(2);
    expect(marked[0].sets[0].status).toBe('completed');
  });

  it('sin entrada persistida devuelve copias pendientes sin mutar', () => {
    const slides = buildSlides([makeExercise()]);
    const copy = applyPersistedMarks(slides, null);

    expect(copy).toEqual(slides);
    expect(copy).not.toBe(slides);
    expect(copy[0].sets).not.toBe(slides[0].sets);
  });

  it('cuenta completadas, totales y calcula el porcentaje', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 2 }),
      makeExercise({ id: 're-2', exerciseId: 'ex-2', sets: 2, order: 2 }),
    ]);
    slides[0].sets[0] = { ...slides[0].sets[0], status: 'completed' };
    slides[1].sets[0] = { ...slides[1].sets[0], status: 'completed' };

    expect(countCompleted(slides)).toBe(2);
    expect(countTotal(slides)).toBe(4);
    expect(progressPercent(2, 4)).toBe(50);
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(3, 2)).toBe(100);
  });

  it('construye un progreso por ejercicio para la barra segmentada', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 2, order: 1 }),
      makeExercise({ id: 're-2', exerciseId: 'ex-2', sets: 2, order: 2 }),
    ]);
    slides[0].sets[0] = { ...slides[0].sets[0], status: 'completed' };
    slides[1].sets[0] = { ...slides[1].sets[0], status: 'completed' };
    slides[1].sets[1] = { ...slides[1].sets[1], status: 'completed' };

    expect(buildExerciseProgress(slides)).toEqual([
      { id: 're-1', name: 'Press de banca', completed: 1, total: 2, percent: 50 },
      { id: 're-2', name: 'Press de banca', completed: 2, total: 2, percent: 100 },
    ]);
  });

  it('valida reps y peso editables', () => {
    expect(isValidRepetitions(1)).toBeTrue();
    expect(isValidRepetitions(12)).toBeTrue();
    expect(isValidRepetitions(0)).toBeFalse();
    expect(isValidRepetitions(1.5)).toBeFalse();
    expect(isValidRepetitions(Number.NaN)).toBeFalse();
    expect(isValidWeight(0)).toBeTrue();
    expect(isValidWeight(62.5)).toBeTrue();
    expect(isValidWeight(-1)).toBeFalse();
    expect(isValidWeight(Number.POSITIVE_INFINITY)).toBeFalse();
  });

  it('construye el payload del POST con los valores editados de la fila', () => {
    const slides = buildSlides([makeExercise({ weight: 60, repetitions: 10 })]);
    const row = { ...slides[0].sets[0], weight: 62.5, repetitions: 8 };
    const now = new Date('2026-11-12T10:00:01.000Z');

    const payload = buildSetPayload(slides[0], row, now);

    expect(payload).toEqual({
      exerciseId: 'exercise-1',
      setNumber: 1,
      weight: 62.5,
      repetitions: 8,
      startedAt: '2026-11-12T10:00:00.000Z',
      finishedAt: '2026-11-12T10:00:01.000Z',
    });
    expect(Object.keys(payload).sort()).toEqual([
      'exerciseId',
      'finishedAt',
      'repetitions',
      'setNumber',
      'startedAt',
      'weight',
    ]);
    expect(new Date(payload.finishedAt).getTime()).toBeGreaterThan(
      new Date(payload.startedAt).getTime(),
    );
    expect(payload.startedAt.endsWith('Z')).toBeTrue();
    expect(payload.finishedAt.endsWith('Z')).toBeTrue();
  });

  it('construye el payload del PUT con los valores y las marcas originales', () => {
    const slides = buildSlides([makeExercise()]);
    const row = {
      ...slides[0].sets[0],
      weight: 70.25,
      repetitions: 6,
      startedAt: '2026-11-12T09:00:00.000Z',
      finishedAt: '2026-11-12T09:00:30.000Z',
    };
    const now = new Date('2026-11-12T10:00:01.000Z');

    const payload = buildUpdatePayload(slides[0], row, now);

    expect(payload).toEqual({
      exerciseId: 'exercise-1',
      setNumber: 1,
      weight: 70.25,
      repetitions: 6,
      startedAt: '2026-11-12T09:00:00.000Z',
      finishedAt: '2026-11-12T09:00:30.000Z',
    });
    expect(Object.keys(payload).sort()).toEqual([
      'exerciseId',
      'finishedAt',
      'repetitions',
      'setNumber',
      'startedAt',
      'weight',
    ]);
  });

  it('usa now − 1 s/now en el PUT si faltan marcas o no son coherentes', () => {
    const slides = buildSlides([makeExercise()]);
    const now = new Date('2026-11-12T10:00:01.000Z');
    const row = {
      ...slides[0].sets[0],
      startedAt: '2026-11-12T10:00:01.000Z',
      finishedAt: '2026-11-12T10:00:00.000Z',
    };

    const payload = buildUpdatePayload(slides[0], row, now);

    expect(payload.startedAt).toBe('2026-11-12T10:00:00.000Z');
    expect(payload.finishedAt).toBe('2026-11-12T10:00:01.000Z');
  });

  it('serializa solo series completed con valores y marcas', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 3 }),
    ]);
    slides[0].sets[0] = {
      ...slides[0].sets[0],
      status: 'completed',
      setId: 'set-1',
      weight: 65,
      repetitions: 9,
      startedAt: '2026-11-12T10:00:00.000Z',
      finishedAt: '2026-11-12T10:00:01.000Z',
    };
    slides[0].sets[1] = { ...slides[0].sets[1], status: 'completed' };
    slides[0].sets[2] = { ...slides[0].sets[2], status: 'error', errorMessage: 'fallo' };

    expect(completedSetStates(slides)).toEqual([
      {
        exerciseId: 'ex-1',
        setNumber: 1,
        status: 'completed',
        setId: 'set-1',
        weight: 65,
        repetitions: 9,
        startedAt: '2026-11-12T10:00:00.000Z',
        finishedAt: '2026-11-12T10:00:01.000Z',
      },
      {
        exerciseId: 'ex-1',
        setNumber: 2,
        status: 'completed',
        weight: 60,
        repetitions: 10,
      },
    ]);
  });

  it('clave de fila y validación de índice persistido', () => {
    expect(setRowKey('ex-1', 3)).toBe('ex-1:3');
    expect(validExerciseIndex(0, 2)).toBe(0);
    expect(validExerciseIndex(1, 2)).toBe(1);
    expect(validExerciseIndex(2, 2)).toBeNull();
    expect(validExerciseIndex(-1, 2)).toBeNull();
    expect(validExerciseIndex(1.5, 2)).toBeNull();
    expect(validExerciseIndex(0, 0)).toBeNull();
  });

  it('usa el startedAt real de la ejecución en el POST y garantiza finishedAt > startedAt', () => {
    const slides = buildSlides([makeExercise()]);
    const row = {
      ...slides[0].sets[0],
      startedAt: '2026-11-12T10:00:00.000Z',
    };

    const payload = buildSetPayload(
      slides[0],
      row,
      new Date('2026-11-12T10:00:42.000Z'),
    );

    expect(payload.startedAt).toBe('2026-11-12T10:00:00.000Z');
    expect(payload.finishedAt).toBe('2026-11-12T10:00:42.000Z');
    expect(new Date(payload.finishedAt).getTime()).toBeGreaterThan(
      new Date(payload.startedAt).getTime(),
    );
  });

  it('suma 1 ms al finishedAt cuando coincide con el startedAt', () => {
    const slides = buildSlides([makeExercise()]);
    const row = {
      ...slides[0].sets[0],
      startedAt: '2026-11-12T10:00:00.000Z',
    };

    const payload = buildSetPayload(
      slides[0],
      row,
      new Date('2026-11-12T10:00:00.000Z'),
    );

    expect(payload.startedAt).toBe('2026-11-12T10:00:00.000Z');
    expect(payload.finishedAt).toBe('2026-11-12T10:00:00.001Z');
  });

  it('usa el fallback now − 1 s si la fila no tiene startedAt', () => {
    const slides = buildSlides([makeExercise()]);
    const payload = buildSetPayload(
      slides[0],
      slides[0].sets[0],
      new Date('2026-11-12T10:00:10.000Z'),
    );

    expect(payload.startedAt).toBe('2026-11-12T10:00:09.000Z');
    expect(payload.finishedAt).toBe('2026-11-12T10:00:10.000Z');
  });

  it('formatea cronómetro ascendente y cuenta atrás en mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(42_000)).toBe('00:42');
    expect(formatElapsed(90_500)).toBe('01:30');
    expect(formatElapsed(-10)).toBe('00:00');
    expect(formatElapsed(Number.NaN)).toBe('00:00');
    expect(formatCountdown(30_000)).toBe('00:30');
    expect(formatCountdown(29_001)).toBe('00:30');
    expect(formatCountdown(29_000)).toBe('00:29');
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatElapsed(3_600_000)).toBe('60:00');
  });

  it('calcula la duración de una serie completada y el tiempo transcurrido', () => {
    const slides = buildSlides([makeExercise()]);
    const row = {
      ...slides[0].sets[0],
      startedAt: '2026-11-12T10:00:00.000Z',
      finishedAt: '2026-11-12T10:00:42.000Z',
    };

    expect(setDurationMs(row)).toBe(42_000);
    expect(setDurationMs({ ...row, finishedAt: undefined })).toBeNull();
    expect(
      elapsedSince('2026-11-12T10:00:00.000Z', new Date('2026-11-12T10:00:42.000Z').getTime()),
    ).toBe(42_000);
    expect(elapsedSince(undefined, Date.now())).toBeNull();
  });

  it('encuentra la primera serie pendiente/error por setNumber', () => {
    const slides = buildSlides([makeExercise({ sets: 3 })]);
    slides[0].sets[0] = { ...slides[0].sets[0], status: 'completed' };
    slides[0].sets[1] = { ...slides[0].sets[1], status: 'error' };
    slides[0].sets[2] = { ...slides[0].sets[2], status: 'pending' };

    expect(firstPendingRow(slides[0])?.setNumber).toBe(2);
    expect(firstPendingRow(null)).toBeNull();
    expect(firstPendingRow(buildSlides([makeExercise({ sets: 0 })])[0])).toBeNull();
  });

  it('calcula el siguiente setNumber por exerciseId en todos los slides', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'same', sets: 2 }),
      makeExercise({ id: 're-2', exerciseId: 'same', sets: 2, order: 2 }),
    ]);

    expect(nextSetNumber(slides, 'same')).toBe(5);
    expect(nextSetNumber(slides, 'other')).toBe(1);
  });

  it('construye una fila añadida copiando la última serie o la configuración', () => {
    const slides = buildSlides([makeExercise({ sets: 2, repetitions: 10, weight: 60 })]);
    slides[0].sets[1] = {
      ...slides[0].sets[1],
      repetitions: 7,
      weight: 72.5,
      status: 'completed',
      setId: 'set-2',
    };

    const added = buildAddedSetRow(slides[0], 3);
    const emptySlide = buildSlides([makeExercise({ sets: 0, repetitions: 12, weight: 40 })])[0];
    const fromConfig = buildAddedSetRow(emptySlide, 1);

    expect(added).toEqual(
      jasmine.objectContaining({
        setNumber: 3,
        repetitions: 7,
        weight: 72.5,
        status: 'pending',
        setId: null,
        added: true,
      }),
    );
    expect(fromConfig).toEqual(
      jasmine.objectContaining({ setNumber: 1, repetitions: 12, weight: 40, added: true }),
    );
  });

  it('persiste las filas añadidas pendientes y las restaura al hidratar', () => {
    const slides = buildSlides([makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 2 })]);
    slides[0].sets.push(buildAddedSetRow(slides[0], 3));
    slides[0].sets[2] = { ...slides[0].sets[2], repetitions: 6, weight: 55.5 };

    const states = sessionSetStates(slides);
    expect(states).toEqual([
      jasmine.objectContaining({
        exerciseId: 'ex-1',
        setNumber: 3,
        status: 'pending',
        repetitions: 6,
        weight: 55.5,
        added: true,
      }),
    ]);

    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: states,
    };
    const restored = applyPersistedMarks(slides.slice(0, 1).map((s) => ({ ...s, sets: s.sets.slice(0, 2) })), persisted);

    expect(restored[0].sets.map((row) => row.setNumber)).toEqual([1, 2, 3]);
    expect(restored[0].sets[2]).toEqual(
      jasmine.objectContaining({
        setNumber: 3,
        status: 'pending',
        repetitions: 6,
        weight: 55.5,
        added: true,
      }),
    );
    expect(restored[0].series).toBe(3);
  });

  it('restaura una fila añadida ya completada sin duplicarla', () => {
    const slides = buildSlides([makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 1 })]);
    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        {
          exerciseId: 'ex-1',
          setNumber: 2,
          status: 'completed',
          setId: 'set-2',
          repetitions: 5,
          weight: 70,
          startedAt: '2026-11-12T10:00:00.000Z',
          finishedAt: '2026-11-12T10:00:30.000Z',
          added: true,
        },
      ],
    };

    const restored = applyPersistedMarks(slides, persisted);

    expect(restored[0].sets.length).toBe(2);
    expect(restored[0].sets[1]).toEqual(
      jasmine.objectContaining({
        setNumber: 2,
        status: 'completed',
        setId: 'set-2',
        repetitions: 5,
        weight: 70,
        added: true,
      }),
    );
    expect(setDurationMs(restored[0].sets[1])).toBe(30_000);
  });

  it('removeCompletedSet quita solo la fila objetivo, actualiza series y no renumera', () => {
    const slides = buildSlides([
      makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 4, order: 1 }),
      makeExercise({ id: 're-2', exerciseId: 'ex-2', sets: 2, order: 2 }),
    ]);

    const result = removeCompletedSet(slides, 're-1', 2);

    expect(result[0].sets.map((row) => row.setNumber)).toEqual([1, 3, 4]);
    expect(result[0].series).toBe(3);
    expect(result[0].sets).not.toBe(slides[0].sets);
    expect(result[1].sets.map((row) => row.setNumber)).toEqual([1, 2]);
    expect(result[1].series).toBe(2);
    // No muta el estado original.
    expect(slides[0].sets.map((row) => row.setNumber)).toEqual([1, 2, 3, 4]);
    expect(slides[0].series).toBe(4);
  });

  it('removeCompletedSet devuelve arrays nuevos aunque el slide no coincida', () => {
    const slides = buildSlides([makeExercise({ id: 're-1', sets: 2 })]);
    const result = removeCompletedSet(slides, 'otro', 1);

    expect(result[0].sets.map((row) => row.setNumber)).toEqual([1, 2]);
    expect(result[0].series).toBe(2);
    expect(result[0].sets).not.toBe(slides[0].sets);
  });

  it('removedSetState usa la forma persistida removed:true y no recrea la fila', () => {
    const mark = removedSetState('ex-1', 2);
    expect(mark).toEqual({
      exerciseId: 'ex-1',
      setNumber: 2,
      status: 'pending',
      removed: true,
    });

    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [mark],
    };
    const restored = applyPersistedMarks(
      buildSlides([makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 3 })]),
      persisted,
    );

    expect(restored[0].sets.map((row) => row.setNumber)).toEqual([1, 3]);
    expect(restored[0].sets.every((row) => row.status === 'pending')).toBeTrue();
    expect(restored[0].series).toBe(2);
  });

  it('applyPersistedMarks no revive una completada marcada como removed', () => {
    const persisted: WorkoutSessionState = {
      workoutId: 'workout-1',
      routineId: 'routine-1',
      routineName: 'Empuje',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        {
          exerciseId: 'ex-1',
          setNumber: 1,
          status: 'completed',
          setId: 'set-1',
          removed: true,
        },
      ],
    };

    const restored = applyPersistedMarks(
      buildSlides([makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 2 })]),
      persisted,
    );

    expect(restored[0].sets.map((row) => row.setNumber)).toEqual([2]);
    expect(restored[0].sets[0].status).toBe('pending');
  });

  it('removeCompletedSet deja el hueco y no renumera las series restantes', () => {
    const slides = buildSlides([makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 3 })]);
    const afterRemoval = removeCompletedSet(slides, 're-1', 2);

    expect(afterRemoval[0].sets.map((row) => row.setNumber)).toEqual([1, 3]);
    // El siguiente número es el máximo presente + 1: no se renumera el hueco.
    expect(nextSetNumber(afterRemoval, 'ex-1')).toBe(4);
  });

  describe('applyLastExecutionSets', () => {
    function lastSets(numbers: readonly number[]) {
      return numbers.map((setNumber) => ({
        id: `last-${setNumber}`,
        setNumber,
        weight: 60 + setNumber,
        repetitions: 10 + setNumber,
        restDuration: 90,
        startedAt: '2026-11-28T10:00:00+00:00',
        finishedAt: '2026-11-28T10:01:00+00:00',
      }));
    }

    it('añade las series de la última ejecución que superan a la rutina', () => {
      const slides = buildSlides([
        makeExercise({ sets: 2, repetitions: 10, weight: 50 }),
      ]);

      const result = applyLastExecutionSets(
        slides,
        new Map([['exercise-1', lastSets([1, 2, 3])]]),
      );

      expect(result[0].sets.map((row) => row.setNumber)).toEqual([1, 2, 3]);
      expect(result[0].series).toBe(3);
      expect(result[0].sets[2]).toEqual(
        jasmine.objectContaining({
          setNumber: 3,
          weight: 63,
          repetitions: 13,
          status: 'pending',
          added: true,
        }),
      );
    });

    it('no añade nada si la última ejecución no supera a la rutina', () => {
      const slides = buildSlides([makeExercise({ sets: 3 })]);

      const result = applyLastExecutionSets(
        slides,
        new Map([['exercise-1', lastSets([1, 2])]]),
      );

      expect(result[0].sets.map((row) => row.setNumber)).toEqual([1, 2, 3]);
      expect(result[0].series).toBe(3);
    });

    it('añade solo los números de serie por encima del máximo actual', () => {
      const slides = buildSlides([makeExercise({ sets: 2 })]);

      const result = applyLastExecutionSets(
        slides,
        new Map([['exercise-1', lastSets([1, 3])]]),
      );

      expect(result[0].sets.map((row) => row.setNumber)).toEqual([1, 2, 3]);
      expect(result[0].sets[2].weight).toBe(63);
    });

    it('añade las extra al último slide si el ejercicio se repite', () => {
      const slides = buildSlides([
        makeExercise({ id: 're-1', exerciseId: 'ex-1', sets: 2, order: 1 }),
        makeExercise({ id: 're-2', exerciseId: 'ex-1', sets: 2, order: 2 }),
      ]);

      const result = applyLastExecutionSets(
        slides,
        new Map([['ex-1', lastSets([1, 2, 3, 4, 5])]]),
      );

      expect(result[0].sets.map((row) => row.setNumber)).toEqual([1, 2]);
      expect(result[1].sets.map((row) => row.setNumber)).toEqual([3, 4, 5]);
      expect(result[1].series).toBe(3);
    });
  });
});
