import { HttpErrorResponse } from '@angular/common/http';

import { ApiError, BusinessError } from './api-error.model';
import { mapToApiError } from './error-mapper';

describe('mapToApiError', () => {
  it('clasifica el 404 como notFound y conserva el mensaje del Result<T>', () => {
    const response = new HttpErrorResponse({
      status: 404,
      error: { success: false, message: 'Registro de error no encontrado', data: null },
    });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('notFound');
    expect(mapped.status).toBe(404);
    expect(mapped.message).toBe('Registro de error no encontrado');
  });

  it('usa un mensaje comprensible cuando el 404 no trae cuerpo', () => {
    const response = new HttpErrorResponse({ status: 404, error: null });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('notFound');
    expect(mapped.message).toBe('Recurso no encontrado');
  });

  it('clasifica el 400 de validación y conserva errors[]', () => {
    const response = new HttpErrorResponse({
      status: 400,
      error: {
        success: false,
        message: 'Errores de validación',
        errors: ['El email no es válido', 'Las contraseñas no coinciden'],
      },
    });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('validation');
    expect(mapped.errors).toEqual([
      'El email no es válido',
      'Las contraseñas no coinciden',
    ]);
  });

  it('clasifica como business el 400 sin errors[] de un sobre Result (D8b)', () => {
    const response = new HttpErrorResponse({
      status: 400,
      error: { success: false, message: 'Ya existe otra rutina con ese nombre' },
    });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('business');
    expect(mapped.status).toBe(400);
    expect(mapped.message).toBe('Ya existe otra rutina con ese nombre');
    expect(mapped.errors).toEqual([]);
  });

  it('clasifica como business el 400 con errors[] vacío de un sobre Result (D8b)', () => {
    const response = new HttpErrorResponse({
      status: 400,
      error: { success: false, message: 'No se pudo actualizar la rutina', errors: [] },
    });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('business');
    expect(mapped.status).toBe(400);
  });

  it('mantiene como validation el 400 de binding/ValidationProblemDetails', () => {
    const response = new HttpErrorResponse({
      status: 400,
      error: {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: {
          Name: ['The JSON value could not be converted to System.String.'],
        },
      },
    });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('validation');
    expect(mapped.status).toBe(400);
    expect(mapped.errors).toEqual([]);
  });

  it('clasifica el 409 como error de negocio y conserva el mensaje', () => {
    const response = new HttpErrorResponse({
      status: 409,
      error: { success: false, message: 'Ya existe una rutina con ese nombre' },
    });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('business');
    expect(mapped.status).toBe(409);
    expect(mapped.message).toBe('Ya existe una rutina con ese nombre');
  });

  it('clasifica el 500 y conserva el errorId de soporte', () => {
    const response = new HttpErrorResponse({
      status: 500,
      error: {
        success: false,
        message: 'Error interno del servidor, por favor contacte con el administrador',
        errorId: 'b53e2657-24ee-4ba2-7f13-08dc2758a44e',
      },
    });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('server');
    expect(mapped.errorId).toBe('b53e2657-24ee-4ba2-7f13-08dc2758a44e');
  });

  it('clasifica el fallo de red como status 0', () => {
    const response = new HttpErrorResponse({ status: 0, error: null });

    const mapped = mapToApiError(response);

    expect(mapped.kind).toBe('network');
    expect(mapped.status).toBe(0);
  });

  it('deja pasar los errores de negocio y ApiError ya clasificados', () => {
    const business = new BusinessError('El email ya existe');
    const apiError = new ApiError('Acceso denegado', 'forbidden', 403);

    expect(mapToApiError(business)).toBe(business);
    expect(mapToApiError(apiError)).toBe(apiError);
  });
});

