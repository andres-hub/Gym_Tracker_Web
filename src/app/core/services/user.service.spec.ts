import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { SKIP_GLOBAL_ERROR_ALERT, skipGlobalErrorAlert } from '../errors/alert-context';
import { ApiError, BusinessError } from '../errors/api-error.model';
import { UpdateMeDto, UserProfile } from '../models/user.model';
import { UserService } from './user.service';

/**
 * Spec de `UserService` — ANG-019 (T-ANG019-01).
 *
 * Verifica URL/verbo, ausencia de params/body extraños, body exacto del PUT,
 * resolución del envelope `Result<T>`, `BusinessError` en `success:false`,
 * defensa ante `data:null` y propagación de errores HTTP sin transformación.
 */
describe('UserService', () => {
  let service: UserService;
  let http: HttpTestingController;

  const baseUrl = 'https://localhost:7203/api';
  const profile: UserProfile = {
    id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    email: 'usuario@test.com',
    name: 'Usuario',
    username: 'usuario',
    role: 0,
    status: 1,
  };

  const updateDto: UpdateMeDto = {
    id: profile.id,
    email: 'nuevo@test.com',
    username: 'nuevo_user',
    role: 0,
    status: 1,
    name: 'Nuevo Nombre',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: baseUrl },
      ],
    });

    service = TestBed.inject(UserService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  describe('getMe', () => {
    it('hace GET /users/me sin query string, sin body y devuelve el perfil', () => {
      let result!: UserProfile;
      service.getMe().subscribe((value) => (result = value));

      const req = http.expectOne(`${baseUrl}/users/me`);
      expect(req.request.method).toBe('GET');
      expect(req.request.url).not.toContain('?');
      expect(req.request.params.keys().length).toBe(0);
      expect(req.request.body).toBeNull();
      req.flush({ success: true, message: 'Proceso exitoso', data: profile });

      expect(result).toEqual(profile);
    });

    it('propaga el HttpContext de silencio a la petición', () => {
      service.getMe(skipGlobalErrorAlert()).subscribe();

      const req = http.expectOne(`${baseUrl}/users/me`);
      expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
      req.flush({ success: true, message: 'Proceso exitoso', data: profile });
    });

    it('convierte un 200 con success:false en BusinessError con el mensaje real', () => {
      let error: unknown = null;
      service.getMe().subscribe({ error: (value: unknown) => (error = value) });

      const req = http.expectOne(`${baseUrl}/users/me`);
      req.flush({ success: false, message: 'El usuario no existe', data: null });

      expect(error).toBeInstanceOf(BusinessError);
      expect((error as BusinessError).message).toBe('El usuario no existe');
    });

    it('rechaza un 200 con data:null como respuesta no válida (no perfil vacío)', () => {
      let error: unknown = null;
      service.getMe().subscribe({ error: (value: unknown) => (error = value) });

      const req = http.expectOne(`${baseUrl}/users/me`);
      req.flush({ success: true, message: 'Proceso exitoso', data: null });

      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).kind).toBe('unknown');
      expect((error as ApiError).status).toBe(200);
    });

    it('propaga el 404 de negocio sin transformarlo en un perfil', () => {
      let error: unknown = null;
      service.getMe().subscribe({ error: (value: unknown) => (error = value) });

      const req = http.expectOne(`${baseUrl}/users/me`);
      req.flush(
        { success: false, message: 'El usuario no existe' },
        { status: 404, statusText: 'Not Found' },
      );

      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect((error as HttpErrorResponse).status).toBe(404);
    });

    it('propaga el 500 sin inventar datos', () => {
      let error: unknown = null;
      service.getMe().subscribe({ error: (value: unknown) => (error = value) });

      const req = http.expectOne(`${baseUrl}/users/me`);
      req.flush(
        {
          success: false,
          message: 'Error interno del servidor, por favor contacte con el administrador',
          errorId: '0f8fad5b-d9cb-469f-a165-70867728950e',
        },
        { status: 500, statusText: 'Server Error' },
      );

      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect((error as HttpErrorResponse).status).toBe(500);
    });

    it('propaga el 401 sin transformarlo en un perfil', () => {
      let error: unknown = null;
      service.getMe().subscribe({ error: (value: unknown) => (error = value) });

      http
        .expectOne(`${baseUrl}/users/me`)
        .flush({}, { status: 401, statusText: 'Unauthorized' });

      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect((error as HttpErrorResponse).status).toBe(401);
    });

    it('propaga un fallo de red (status 0)', () => {
      let error: unknown = null;
      service.getMe().subscribe({ error: (value: unknown) => (error = value) });

      http
        .expectOne(`${baseUrl}/users/me`)
        .error(new ProgressEvent('error'));

      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect((error as HttpErrorResponse).status).toBe(0);
    });
  });

  describe('updateMe', () => {
    it('hace PUT /users/me con exactamente { name, email, username }', () => {
      let result!: UpdateMeDto;
      service
        .updateMe({
          name: 'Nuevo Nombre',
          email: 'nuevo@test.com',
          username: 'nuevo_user',
        })
        .subscribe((value) => (result = value));

      const req = http.expectOne(`${baseUrl}/users/me`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.url).not.toContain('?');
      expect(req.request.params.keys().length).toBe(0);
      expect(req.request.body).toEqual({
        name: 'Nuevo Nombre',
        email: 'nuevo@test.com',
        username: 'nuevo_user',
      });
      expect(Object.keys(req.request.body as object)).toEqual([
        'name',
        'email',
        'username',
      ]);

      const body = req.request.body as Record<string, unknown>;
      expect(body['nombre']).toBeUndefined();
      expect(body['id']).toBeUndefined();
      expect(body['role']).toBeUndefined();
      expect(body['status']).toBeUndefined();
      expect(body['userId']).toBeUndefined();
      expect(body['password']).toBeUndefined();

      req.flush({ success: true, message: 'Proceso exitoso', data: updateDto });
      expect(result).toEqual(updateDto);
    });

    it('devuelve el name del DTO del PUT', () => {
      const withName: UpdateMeDto = {
        id: profile.id,
        email: profile.email,
        username: profile.username,
        role: 0,
        status: 1,
        name: 'Nombre Tolerante',
      };

      let result!: UpdateMeDto;
      service
        .updateMe({
          name: 'Nombre Tolerante',
          email: profile.email,
          username: profile.username,
        })
        .subscribe((value) => (result = value));

      http.expectOne(`${baseUrl}/users/me`).flush({
        success: true,
        message: 'Proceso exitoso',
        data: withName,
      });

      expect(result).toEqual(withName);
      expect(result.name).toBe('Nombre Tolerante');
    });

    it('convierte un 200 con success:false y data:null en BusinessError', () => {
      let error: unknown = null;
      service
        .updateMe({
          name: 'Nuevo',
          email: profile.email,
          username: profile.username,
        })
        .subscribe({ error: (value: unknown) => (error = value) });

      http.expectOne(`${baseUrl}/users/me`).flush({
        success: false,
        message: 'El usuario no existe',
        data: null,
      });

      expect(error).toBeInstanceOf(BusinessError);
      expect((error as BusinessError).message).toBe('El usuario no existe');
    });

    it('propaga el 400 de validación con sus mensajes reales', () => {
      let error: unknown = null;
      service
        .updateMe({
          name: 'Nuevo',
          email: 'invalido',
          username: 'ab',
        })
        .subscribe({ error: (value: unknown) => (error = value) });

      http.expectOne(`${baseUrl}/users/me`).flush(
        {
          success: false,
          message: 'Errores de validación',
          errors: [
            'El email no es válido',
            'El nombre de usuario debe tener al menos 3 caracteres',
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect((error as HttpErrorResponse).status).toBe(400);
    });

    it('no marca el PUT con skipGlobalErrorAlert (el 500 va al canal global)', () => {
      service
        .updateMe({
          name: 'Nuevo',
          email: profile.email,
          username: profile.username,
        })
        .subscribe({ error: () => undefined });

      const req = http.expectOne(`${baseUrl}/users/me`);
      expect(req.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeFalse();
      req.flush(
        {
          success: false,
          message: 'Error interno del servidor, por favor contacte con el administrador',
        },
        { status: 500, statusText: 'Server Error' },
      );
    });
  });
});
