import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LoadingService } from '../services/loading.service';
import { skipGlobalLoading } from './loading-context';
import { loadingInterceptor } from './loading.interceptor';

/**
 * Spec de `loadingInterceptor` (ANG-023, D1).
 *
 * Verifica el conteo único por petición, la liberación en éxito, error HTTP,
 * error de red y cancelación, la exclusión por `SKIP_GLOBAL_LOADING` y que la
 * petición y la respuesta no se alteran.
 */
describe('loadingInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  let begin: jasmine.Spy<() => () => void>;
  let release: jasmine.Spy<() => void>;

  beforeEach(() => {
    release = jasmine.createSpy('release');
    begin = jasmine
      .createSpy<() => () => void>('begin')
      .and.returnValue(release);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([loadingInterceptor])),
        provideHttpClientTesting(),
        {
          provide: LoadingService,
          useValue: { begin, visible: signal(false) },
        },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    http.verify();
  });

  it('cuenta una vez y libera al completar con éxito', () => {
    let body: unknown;
    client.get('/api/test').subscribe((response) => (body = response));

    const request = http.expectOne('/api/test');
    expect(begin).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();

    request.flush({ ok: true });

    expect(body).toEqual({ ok: true });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('libera una vez ante un error HTTP y propaga el error', () => {
    let error: HttpErrorResponse | undefined;
    client.get('/api/test').subscribe({
      error: (value: HttpErrorResponse) => (error = value),
    });

    http
      .expectOne('/api/test')
      .flush('fallo', { status: 500, statusText: 'Server Error' });

    expect(error?.status).toBe(500);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('libera una vez ante un error de red', () => {
    let error: unknown;
    client.get('/api/test').subscribe({
      error: (value: unknown) => (error = value),
    });

    http.expectOne('/api/test').error(new ProgressEvent('error'));

    expect(error).toBeTruthy();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('libera una vez si el consumidor cancela antes de la respuesta', () => {
    const subscription = client.get('/api/test').subscribe();

    http.expectOne('/api/test');
    subscription.unsubscribe();

    expect(release).toHaveBeenCalledTimes(1);
  });

  it('no cuenta ni libera las peticiones marcadas con SKIP_GLOBAL_LOADING', () => {
    client
      .get('/api/background', { context: skipGlobalLoading() })
      .subscribe();

    http.expectOne('/api/background').flush({ ok: true });

    expect(begin).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });

  it('no altera la petición ni la respuesta', () => {
    const payload = { name: 'Push A' };
    let response: unknown;

    client
      .post('/api/routines', payload, { headers: { 'X-Test': '1' } })
      .subscribe((value) => (response = value));

    const request = http.expectOne('/api/routines');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    expect(request.request.headers.get('X-Test')).toBe('1');

    const body = { id: 'routine-1' };
    request.flush(body);

    expect(response).toEqual(body);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('cuenta cada petición concurrente y libera al terminar la última', () => {
    client.get('/api/first').subscribe();
    client.get('/api/second').subscribe();

    const first = http.expectOne('/api/first');
    const second = http.expectOne('/api/second');
    expect(begin).toHaveBeenCalledTimes(2);

    first.flush({});
    expect(release).toHaveBeenCalledTimes(1);

    second.flush({});
    expect(release).toHaveBeenCalledTimes(2);
  });
});
