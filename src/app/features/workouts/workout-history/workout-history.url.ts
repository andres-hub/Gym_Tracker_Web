import { ParamMap } from '@angular/router';

import { WorkoutHistoryFilter } from './workout-history.helpers';

/**
 * Estado del historial persistido en la URL — ANG-017 (D6(a)).
 *
 * `page` es la última página cargada (no la máxima del historial); `fromDay` y
 * `toDay` son días locales `YYYY-MM-DD`, no instantes ISO. `page = 1` y los
 * filtros vacíos se omiten para mantener la URL limpia.
 */
export interface WorkoutHistoryUrlState extends WorkoutHistoryFilter {
  readonly page: number;
}

/** Resultado del parseo/normalización de los query params. */
export interface ParsedHistoryUrl {
  readonly state: WorkoutHistoryUrlState;
  /** Algún valor inválido se corrigió (`page` o fechas) y debe reemplazarse la URL. */
  readonly normalized: boolean;
  /** `from > to`: se muestran los campos y el error, pero no se llama al backend. */
  readonly invalidRange: boolean;
}

const PAGE_PATTERN = /^[1-9]\d*$/;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Lee `page`, `from` y `to`; los valores inválidos se normalizan, no se inventan. */
export function parseHistoryUrl(params: ParamMap): ParsedHistoryUrl {
  let normalized = false;

  const rawPage = params.get('page');
  let page = 1;

  if (rawPage !== null) {
    if (PAGE_PATTERN.test(rawPage)) {
      page = Number(rawPage);
    } else {
      normalized = true;
    }
  }

  const rawFrom = params.get('from');
  const rawTo = params.get('to');
  const fromDay = parseDay(rawFrom);
  const toDay = parseDay(rawTo);

  if (rawFrom !== null && fromDay === null) {
    normalized = true;
  }
  if (rawTo !== null && toDay === null) {
    normalized = true;
  }

  const invalidRange =
    fromDay !== null && toDay !== null && fromDay > toDay;

  return {
    state: { page, fromDay, toDay },
    normalized,
    invalidRange,
  };
}

/** Query params que representan el estado; omite `page=1` y los días vacíos. */
export function historyQuery(
  state: WorkoutHistoryUrlState,
): Record<string, string> {
  const query: Record<string, string> = {};

  if (state.page > 1) {
    query['page'] = String(state.page);
  }
  if (state.fromDay !== null) {
    query['from'] = state.fromDay;
  }
  if (state.toDay !== null) {
    query['to'] = state.toDay;
  }

  return query;
}

/** Día de calendario real o `null`; descarta formatos y fechas imposibles. */
function parseDay(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const match = DAY_PATTERN.exec(value);
  if (match === null) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return value;
}
