import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { RoutineMusclesService } from './routine-muscles.service';

const BASE = 'https://api.test/api';

function catalog(items: { id: string; slugs: string[] }[]) {
  return {
    items: items.map((item) => ({
      id: item.id,
      muscles: item.slugs.map((slug) => ({ slug })),
    })),
    page: 1,
    pageSize: 100,
    totalCount: items.length,
    totalPages: 1,
  };
}

describe('RoutineMusclesService', () => {
  let service: RoutineMusclesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: BASE },
      ],
    });

    service = TestBed.inject(RoutineMusclesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('une y deduplica los músculos de todos los ejercicios de la rutina', () => {
    let result: readonly string[] = [];

    service.muscles('r1').subscribe((muscles) => (result = muscles));

    http.expectOne(`${BASE}/routines/r1/exercises`).flush({
      success: true,
      message: '',
      data: [{ exerciseId: 'e1' }, { exerciseId: 'e2' }, { exerciseId: 'e3' }],
    });
    http
      .expectOne(`${BASE}/exercises?page=1&pageSize=100`)
      .flush(
        catalog([
          { id: 'e1', slugs: ['pectoral', 'triceps'] },
          { id: 'e2', slugs: ['triceps', 'hombro-anterior'] },
          { id: 'e3', slugs: [] },
        ]),
      );

    expect(result).toEqual(['pectoral', 'triceps', 'hombro-anterior']);
  });

  it('pide el catálogo una sola vez para varias rutinas', () => {
    service.muscles('r1').subscribe();
    service.muscles('r2').subscribe();

    http
      .expectOne(`${BASE}/routines/r1/exercises`)
      .flush({ success: true, message: '', data: [{ exerciseId: 'e1' }] });
    http
      .expectOne(`${BASE}/routines/r2/exercises`)
      .flush({ success: true, message: '', data: [{ exerciseId: 'e2' }] });
    http
      .expectOne(`${BASE}/exercises?page=1&pageSize=100`)
      .flush(catalog([{ id: 'e1', slugs: ['pectoral'] }]));

    http.expectNone(`${BASE}/exercises?page=1&pageSize=100`);
  });

  it('devuelve una lista vacía si falla la lectura de la rutina', () => {
    let result: readonly string[] = ['pending'];

    service.muscles('r1').subscribe((muscles) => (result = muscles));

    http
      .expectOne(`${BASE}/routines/r1/exercises`)
      .flush('error', { status: 500, statusText: 'Server Error' });
    http
      .expectOne(`${BASE}/exercises?page=1&pageSize=100`)
      .flush(catalog([{ id: 'e1', slugs: ['pectoral'] }]));

    expect(result).toEqual([]);
  });

  it('resuelve los músculos por nombre de rutina del historial', () => {
    let result: readonly string[] = [];

    service
      .musclesForRoutineName('Espalda')
      .subscribe((muscles) => (result = muscles));

    http.expectOne(`${BASE}/routines?pageSize=100&name=Espalda`).flush({
      items: [{ id: 'r1', name: 'Espalda' }],
      page: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
    });
    http
      .expectOne(`${BASE}/routines/r1/exercises`)
      .flush({ success: true, message: '', data: [{ exerciseId: 'e1' }] });
    http
      .expectOne(`${BASE}/exercises?page=1&pageSize=100`)
      .flush(catalog([{ id: 'e1', slugs: ['back', 'rear-delts'] }]));

    expect(result).toEqual(['back', 'rear-delts']);
  });

  it('deja la mascota sin glow si la rutina ya no existe', () => {
    let result: readonly string[] = ['pending'];

    service
      .musclesForRoutineName('Rutina borrada')
      .subscribe((muscles) => (result = muscles));

    http.expectOne(`${BASE}/routines?pageSize=100&name=Rutina%20borrada`).flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
      totalPages: 0,
    });

    expect(result).toEqual([]);
  });
});
