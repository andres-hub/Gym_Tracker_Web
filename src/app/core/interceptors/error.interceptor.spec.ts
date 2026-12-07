import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { Alert } from '../errors/alert.model';
import { AlertService } from '../errors/alert.service';
import { skipGlobalErrorAlert } from '../errors/alert-context';
import { AuthService } from '../services/auth.service';
import { errorInterceptor } from './error.interceptor';

describe('errorInterceptor (ANG-004)', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let alertService: AlertService;
  let authService: { logout: jasmine.Spy };
  let router: { navigate: jasmine.Spy };

  beforeEach(() => {
    authService = { logout: jasmine.createSpy('logout') };
    router = { navigate: jasmine.createSpy('navigate') };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authService },
        { provide: Router, useValue: router },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    alertService = TestBed.inject(AlertService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function currentAlert(): Alert | null {
    let alert: Alert | null = null;
    alertService.alert$.subscribe((value) => {
      alert = value;
    });
    return alert;
  }

  it('abre alerta modal para un 500 con errorId', () => {
    http.get('/api/test').subscribe({ error: () => undefined });

    httpMock.expectOne('/api/test').flush(
      { success: false, message: 'Error interno', errorId: 'abc-123' },
      { status: 500, statusText: 'Server Error' },
    );

    const alert = currentAlert();
    expect(alert?.title).toBe('Error del servidor');
    expect(alert?.errorId).toBe('abc-123');
  });

  it('no abre alerta para un 400 de validación', () => {
    http.get('/api/test').subscribe({ error: () => undefined });

    httpMock.expectOne('/api/test').flush(
      { success: false, message: 'Errores de validación', errors: ['El email no es válido'] },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(currentAlert()).toBeNull();
  });

  it('no abre alerta para 401 y conserva logout/redirección', () => {
    http.get('/api/test').subscribe({ error: () => undefined });

    httpMock.expectOne('/api/test').flush(
      {},
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(currentAlert()).toBeNull();
    expect(authService.logout).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('respeta SKIP_GLOBAL_ERROR_ALERT', () => {
    http
      .get('/api/test', { context: skipGlobalErrorAlert() })
      .subscribe({ error: () => undefined });

    httpMock.expectOne('/api/test').flush(
      { success: false, message: 'Error interno', errorId: 'skip-123' },
      { status: 500, statusText: 'Server Error' },
    );

    expect(currentAlert()).toBeNull();
  });
});
