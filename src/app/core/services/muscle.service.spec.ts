import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { SKIP_GLOBAL_LOADING, skipGlobalLoading } from '../interceptors/loading-context';
import { Muscle } from '../models/muscle.model';
import { PagedResult } from '../models/paged-result.model';
import { MuscleService } from './muscle.service';

function muscle(id: string, name: string, isActive = true): Muscle {
  return { id, slug: name.toLowerCase().replace(/\s+/g, '-'), name, isActive };
}

function paged(
  items: readonly Muscle[],
  page = 1,
  totalPages = 1,
): PagedResult<Muscle> {
  return { items: [...items], page, pageSize: 100, totalCount: items.length, totalPages };
}

describe('MuscleService', () => {
  let service: MuscleService;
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

    service = TestBed.inject(MuscleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('lista músculos con page, pageSize y name, y devuelve PagedResult directo', () => {
    let result: PagedResult<Muscle> | undefined;

    service
      .getMuscles({ page: 2, pageSize: 10, name: '  cuád  ' })
      .subscribe((value) => (result = value));

    const req = http.expectOne((request) => request.url === `${baseUrl}/muscles`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');
    expect(req.request.params.get('name')).toBe('cuád');

    const body = paged([muscle('m1', 'Cuádriceps')], 2, 1);
    req.flush(body);

    expect(result).toEqual(body);
  });

  it('omite los parámetros opcionales vacíos', () => {
    service.getMuscles({ name: '   ' }).subscribe();

    const req = http.expectOne((request) => request.url === `${baseUrl}/muscles`);
    expect(req.request.params.has('page')).toBeFalse();
    expect(req.request.params.has('pageSize')).toBeFalse();
    expect(req.request.params.has('name')).toBeFalse();

    req.flush(paged([]));
  });

  it('propaga el contexto de skipGlobalLoading a todas las páginas', () => {
    service.getAllActiveMuscles(skipGlobalLoading()).subscribe();

    const first = http.expectOne(
      (request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '1',
    );
    expect(first.request.context.get(SKIP_GLOBAL_LOADING)).toBeTrue();
    first.flush({
      items: [muscle('m1', 'Pecho')],
      page: 1,
      pageSize: 100,
      totalCount: 2,
      totalPages: 2,
    });

    const second = http.expectOne(
      (request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '2',
    );
    expect(second.request.context.get(SKIP_GLOBAL_LOADING)).toBeTrue();
    second.flush(paged([muscle('m2', 'Dorsales')], 2, 2));
  });

  it('carga todos los activos con pageSize=100 en una sola página', () => {
    let result: Muscle[] | undefined;

    service.getAllActiveMuscles().subscribe((value) => (result = value));

    const req = http.expectOne((request) => request.url === `${baseUrl}/muscles`);
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('100');

    req.flush(paged([muscle('m1', 'Pecho'), muscle('m2', 'Glúteos')]));

    expect(result?.map((item) => item.id)).toEqual(['m1', 'm2']);
  });

  it('recorre las páginas restantes sin reordenar', () => {
    let result: Muscle[] | undefined;

    service.getAllActiveMuscles().subscribe((value) => (result = value));

    http
      .expectOne((request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '1')
      .flush({ items: [muscle('m1', 'Abdomen')], page: 1, pageSize: 100, totalCount: 2, totalPages: 2 });

    const second = http.expectOne(
      (request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '2',
    );
    expect(second.request.params.get('pageSize')).toBe('100');
    second.flush({ items: [muscle('m2', 'Bíceps')], page: 2, pageSize: 100, totalCount: 2, totalPages: 2 });

    expect(result?.map((item) => item.name)).toEqual(['Abdomen', 'Bíceps']);
  });

  it('aplica un tope defensivo de 10 páginas', () => {
    let completed = false;
    service.getAllActiveMuscles().subscribe({ complete: () => (completed = true) });

    for (let page = 1; page <= 10; page += 1) {
      http
        .expectOne(
          (request) =>
            request.url === `${baseUrl}/muscles` && request.params.get('page') === String(page),
        )
        .flush({
          items: [muscle(`m${page}`, `Músculo ${page}`)],
          page,
          pageSize: 100,
          totalCount: 3000,
          totalPages: 30,
        });
    }

    http.expectNone((request) => request.url === `${baseUrl}/muscles`);
    expect(completed).toBeTrue();
  });

  it('deduplica por id y descarta inactivos de forma defensiva', () => {
    let result: Muscle[] | undefined;

    service.getAllActiveMuscles().subscribe((value) => (result = value));

    http
      .expectOne((request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '1')
      .flush({
        items: [muscle('m1', 'Pecho'), muscle('m2', 'Dorsales')],
        page: 1,
        pageSize: 100,
        totalCount: 3,
        totalPages: 2,
      });
    http
      .expectOne((request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '2')
      .flush({
        items: [muscle('m2', 'Dorsales'), muscle('m3', 'Glúteos'), muscle('m4', 'Inactivo', false)],
        page: 2,
        pageSize: 100,
        totalCount: 3,
        totalPages: 2,
      });

    expect(result?.map((item) => item.id)).toEqual(['m1', 'm2', 'm3']);
  });

  it('devuelve [] con un catálogo vacío', () => {
    let result: Muscle[] | undefined;

    service.getAllActiveMuscles().subscribe((value) => (result = value));
    http.expectOne((request) => request.url === `${baseUrl}/muscles`).flush(paged([]));

    expect(result).toEqual([]);
  });

  it('propaga el error de cualquier página', () => {
    let failed = false;

    service.getAllActiveMuscles().subscribe({ error: () => (failed = true) });

    http
      .expectOne((request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '1')
      .flush({ items: [muscle('m1', 'Pecho')], page: 1, pageSize: 100, totalCount: 2, totalPages: 2 });
    http
      .expectOne((request) => request.url === `${baseUrl}/muscles` && request.params.get('page') === '2')
      .flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });

    expect(failed).toBeTrue();
  });
});
