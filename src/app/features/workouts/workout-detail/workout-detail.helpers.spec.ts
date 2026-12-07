import { WorkoutSetDetail, WorkoutSummary } from '../../../core/models/workout.model';
import {
  formatSeconds,
  formatSetTimes,
  formatStatus,
  formatWeight,
  isGuid,
} from './workout-detail.helpers';

function makeSet(overrides: Partial<WorkoutSetDetail> = {}): WorkoutSetDetail {
  return {
    id: '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c',
    setNumber: 1,
    weight: 80,
    repetitions: 10,
    restDuration: 60,
    startedAt: '2026-11-17T18:02:00+00:00',
    finishedAt: '2026-11-17T18:02:42+00:00',
    durationSeconds: 42,
    ...overrides,
  };
}

function makeSummary(overrides: Partial<WorkoutSummary> = {}): WorkoutSummary {
  return {
    id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    startedAt: '2026-11-17T18:00:00.000Z',
    finishedAt: '2026-11-17T19:05:00.000Z',
    routineName: 'Push A',
    status: 1,
    durationSeconds: 3900,
    ...overrides,
  };
}

describe('workout-detail.helpers', () => {
  describe('isGuid', () => {
    it('acepta un GUID válido y en mayúsculas', () => {
      expect(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afa6')).toBeTrue();
      expect(isGuid('3FA85F64-5717-4562-B3FC-2C963F66AFA6')).toBeTrue();
    });

    it('rechaza valores vacíos, nulos o con forma incorrecta', () => {
      expect(isGuid('')).toBeFalse();
      expect(isGuid(null)).toBeFalse();
      expect(isGuid(undefined)).toBeFalse();
      expect(isGuid('workout-1')).toBeFalse();
      expect(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afa')).toBeFalse();
      expect(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afa6x')).toBeFalse();
    });
  });

  describe('formatWeight', () => {
    it('muestra enteros sin decimales y con kg', () => {
      expect(formatWeight(80)).toBe('80 kg');
      expect(formatWeight(80.0)).toBe('80 kg');
    });

    it('usa la coma decimal de es-CO', () => {
      expect(formatWeight(82.5, 'es-CO')).toBe('82,5 kg');
    });

    it('usa el punto decimal de en-US', () => {
      expect(formatWeight(82.5, 'en-US')).toBe('82.5 kg');
    });

    it('no pinta valores no finitos', () => {
      expect(formatWeight(Number.NaN)).toBe('');
      expect(formatWeight(Number.POSITIVE_INFINITY)).toBe('');
    });
  });

  describe('formatSeconds', () => {
    it('formatea segundos, minutos y horas del contrato', () => {
      expect(formatSeconds(0)).toBe('0 s');
      expect(formatSeconds(42)).toBe('42 s');
      expect(formatSeconds(59)).toBe('59 s');
      expect(formatSeconds(60)).toBe('1 min');
      expect(formatSeconds(90)).toBe('1 min 30 s');
      expect(formatSeconds(3599)).toBe('59 min 59 s');
      expect(formatSeconds(3600)).toBe('1 h');
      expect(formatSeconds(3665)).toBe('1 h 1 min 5 s');
    });

    it('devuelve vacío para negativos o no finitos', () => {
      expect(formatSeconds(-1)).toBe('');
      expect(formatSeconds(Number.NaN)).toBe('');
      expect(formatSeconds(Number.POSITIVE_INFINITY)).toBe('');
    });
  });

  describe('formatSetTimes', () => {
    it('muestra solo la hora local cuando inicio y fin son del mismo día', () => {
      const times = formatSetTimes(makeSet(), 'UTC', 'es-CO');

      expect(times.start).toBe('18:02');
      expect(times.end).toBe('18:02');
    });

    it('prefija la fecha corta cuando la serie cruza de medianoche', () => {
      const times = formatSetTimes(
        makeSet({
          startedAt: '2026-11-17T23:55:00+00:00',
          finishedAt: '2026-11-18T00:10:00+00:00',
        }),
        'UTC',
        'es-CO',
      );

      expect(times.start).toContain('23:55');
      expect(times.end).toContain('00:10');
      expect(times.start).toContain('·');
      expect(times.end).toContain('·');
      expect(times.start).not.toBe(times.end);
    });

    it('aplica el mismo criterio a inicio y fin', () => {
      const sameDay = formatSetTimes(makeSet(), 'UTC', 'es-CO');
      const otherDay = formatSetTimes(
        makeSet({ startedAt: '2026-11-17T10:00:00+00:00', finishedAt: '2026-11-17T10:01:00+00:00' }),
        'UTC',
        'es-CO',
      );

      expect(sameDay.start.includes('·')).toBeFalse();
      expect(otherDay.start.includes('·')).toBeFalse();
    });

    it('devuelve vacío si alguna marca no es parseable', () => {
      const times = formatSetTimes(
        makeSet({ startedAt: 'no-fecha', finishedAt: '2026-11-17T18:02:42+00:00' }),
        'UTC',
        'es-CO',
      );

      expect(times).toEqual({ start: '', end: '' });
    });
  });

  describe('formatStatus', () => {
    it('marca «En curso» al activo y «Finalizado» al resto', () => {
      expect(
        formatStatus(makeSummary({ status: 0, finishedAt: null, durationSeconds: null })),
      ).toBe('En curso');
      expect(formatStatus(makeSummary())).toBe('Finalizado');
    });
  });
});
