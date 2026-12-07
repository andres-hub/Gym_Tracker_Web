import { WorkoutSummary } from '../../../core/models/workout.model';
import {
  endOfLocalDay,
  formatDuration,
  formatStartedAt,
  isActiveSummary,
  startOfLocalDay,
  toApiRange,
} from './workout-history.helpers';

function makeWorkout(overrides: Partial<WorkoutSummary> = {}): WorkoutSummary {
  return {
    id: 'workout-1',
    startedAt: '2026-11-06T18:00:00.000Z',
    finishedAt: '2026-11-06T19:05:00.000Z',
    routineName: 'Push A',
    status: 1,
    durationSeconds: 3900,
    ...overrides,
  };
}

describe('workout-history.helpers', () => {
  describe('formatDuration', () => {
    it('formatea segundos por debajo de un minuto', () => {
      expect(formatDuration(0)).toBe('< 1 min');
      expect(formatDuration(1)).toBe('< 1 min');
      expect(formatDuration(59)).toBe('< 1 min');
    });

    it('formatea minutos completos', () => {
      expect(formatDuration(60)).toBe('1 min');
      expect(formatDuration(3599)).toBe('59 min');
    });

    it('formatea horas y minutos', () => {
      expect(formatDuration(3600)).toBe('1 h');
      expect(formatDuration(3660)).toBe('1 h 1 min');
      expect(formatDuration(3900)).toBe('1 h 5 min');
    });

    it('no pinta duración cuando el dato no existe', () => {
      expect(formatDuration(null)).toBe('');
      expect(formatDuration(-1)).toBe('');
    });
  });

  describe('formatStartedAt', () => {
    it('muestra fecha y hora locales unidas por un punto medio', () => {
      const label = formatStartedAt(
        '2026-11-06T18:00:00.000Z',
        'UTC',
        'es-ES',
      );

      expect(label).toContain('2026');
      expect(label).toContain('nov');
      expect(label).toContain('18:00');
      expect(label).toContain('·');
    });

    it('devuelve cadena vacía para una fecha inválida', () => {
      expect(formatStartedAt('no-es-fecha', 'UTC')).toBe('');
    });
  });

  describe('isActiveSummary', () => {
    it('considera activo solo status 0 con finishedAt null', () => {
      expect(
        isActiveSummary(
          makeWorkout({ status: 0, finishedAt: null, durationSeconds: null }),
        ),
      ).toBeTrue();
      expect(isActiveSummary(makeWorkout())).toBeFalse();
      expect(
        isActiveSummary(makeWorkout({ status: 1, finishedAt: null })),
      ).toBeFalse();
    });
  });

  describe('días locales e instantes ISO', () => {
    it('construye el inicio y el fin del día local', () => {
      const start = startOfLocalDay('2026-11-06');
      const end = endOfLocalDay('2026-11-06');

      expect(start.getFullYear()).toBe(2026);
      expect(start.getMonth()).toBe(10);
      expect(start.getDate()).toBe(6);
      expect(start.getHours()).toBe(0);
      expect(start.getMinutes()).toBe(0);
      expect(start.getSeconds()).toBe(0);
      expect(start.getMilliseconds()).toBe(0);

      expect(end.getHours()).toBe(23);
      expect(end.getMinutes()).toBe(59);
      expect(end.getSeconds()).toBe(59);
      expect(end.getMilliseconds()).toBe(999);
    });

    it('convierte solo los extremos informados a ISO', () => {
      expect(toApiRange({ fromDay: null, toDay: null })).toEqual({});
      expect(toApiRange({ fromDay: '2026-11-06', toDay: null })).toEqual({
        from: startOfLocalDay('2026-11-06').toISOString(),
      });
      expect(toApiRange({ fromDay: null, toDay: '2026-11-06' })).toEqual({
        to: endOfLocalDay('2026-11-06').toISOString(),
      });
      expect(
        toApiRange({ fromDay: '2026-11-06', toDay: '2026-11-06' }),
      ).toEqual({
        from: startOfLocalDay('2026-11-06').toISOString(),
        to: endOfLocalDay('2026-11-06').toISOString(),
      });
    });
  });
});
