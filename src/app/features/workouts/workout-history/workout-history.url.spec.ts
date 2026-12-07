import { convertToParamMap } from '@angular/router';

import { historyQuery, parseHistoryUrl } from './workout-history.url';

describe('workout-history.url', () => {
  describe('parseHistoryUrl', () => {
    it('usa page=1 y sin filtros cuando no hay query params', () => {
      const parsed = parseHistoryUrl(convertToParamMap({}));

      expect(parsed.state).toEqual({ page: 1, fromDay: null, toDay: null });
      expect(parsed.normalized).toBeFalse();
      expect(parsed.invalidRange).toBeFalse();
    });

    it('acepta page como entero positivo', () => {
      const parsed = parseHistoryUrl(convertToParamMap({ page: '3' }));

      expect(parsed.state.page).toBe(3);
      expect(parsed.normalized).toBeFalse();
    });

    it('normaliza page=1 sin marcarlo como inválido', () => {
      const parsed = parseHistoryUrl(convertToParamMap({ page: '1' }));

      expect(parsed.state.page).toBe(1);
      expect(parsed.normalized).toBeFalse();
    });

    it('normaliza páginas no numéricas, negativas o con decimales', () => {
      for (const value of ['0', '-2', 'abc', '1.5', '']) {
        const parsed = parseHistoryUrl(convertToParamMap({ page: value }));

        expect(parsed.state.page).withContext(value).toBe(1);
        expect(parsed.normalized).withContext(value).toBeTrue();
      }
    });

    it('acepta días de calendario válidos', () => {
      const parsed = parseHistoryUrl(
        convertToParamMap({ from: '2026-11-01', to: '2026-11-17' }),
      );

      expect(parsed.state.fromDay).toBe('2026-11-01');
      expect(parsed.state.toDay).toBe('2026-11-17');
      expect(parsed.normalized).toBeFalse();
      expect(parsed.invalidRange).toBeFalse();
    });

    it('descarta días con formato o fecha imposibles', () => {
      for (const value of ['2026-02-30', '2026-13-01', '17/11/2026', '2026-1-1']) {
        const parsed = parseHistoryUrl(convertToParamMap({ from: value }));

        expect(parsed.state.fromDay).withContext(value).toBeNull();
        expect(parsed.normalized).withContext(value).toBeTrue();
      }
    });

    it('marca from > to como rango inválido sin descartar los días', () => {
      const parsed = parseHistoryUrl(
        convertToParamMap({ from: '2026-11-17', to: '2026-11-01' }),
      );

      expect(parsed.state.fromDay).toBe('2026-11-17');
      expect(parsed.state.toDay).toBe('2026-11-01');
      expect(parsed.invalidRange).toBeTrue();
    });

    it('acepta un único día como rango válido', () => {
      const parsed = parseHistoryUrl(
        convertToParamMap({ from: '2026-11-17', to: '2026-11-17' }),
      );

      expect(parsed.invalidRange).toBeFalse();
    });

    it('ignora parámetros desconocidos', () => {
      const parsed = parseHistoryUrl(
        convertToParamMap({ page: '2', routineId: 'x', search: 'push' }),
      );

      expect(parsed.state).toEqual({ page: 2, fromDay: null, toDay: null });
    });
  });

  describe('historyQuery', () => {
    it('omite page=1 y los filtros vacíos', () => {
      expect(historyQuery({ page: 1, fromDay: null, toDay: null })).toEqual({});
    });

    it('incluye solo lo informado', () => {
      expect(
        historyQuery({ page: 2, fromDay: '2026-11-01', toDay: null }),
      ).toEqual({ page: '2', from: '2026-11-01' });

      expect(
        historyQuery({ page: 1, fromDay: null, toDay: '2026-11-17' }),
      ).toEqual({ to: '2026-11-17' });
    });
  });
});
