import { TestBed } from '@angular/core/testing';

import { Alert } from './alert.model';
import { AlertService } from './alert.service';
import { ApiError, BusinessError } from './api-error.model';

describe('AlertService', () => {
  let service: AlertService;
  let current: Alert | null = null;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AlertService);
    current = null;
    service.alert$.subscribe((alert) => {
      current = alert;
    });
  });

  it('ignora validación y 401', () => {
    service.showError(new ApiError('Errores de validación', 'validation', 400, ['El email no es válido']));
    service.showError(new ApiError('No autorizado', 'unauthorized', 401));

    expect(current).toBeNull();
  });

  it('ignora negocio salvo showBusiness explícito', () => {
    const business = new BusinessError('El email ya existe');

    service.showError(business);
    expect(current).toBeNull();

    service.showBusiness(business);
    expect(current?.variant).toBe('error');
    expect(current?.title).toBe('No se pudo completar la operación');
    expect(current?.message).toBe('El email ya existe');
  });

  it('mapea título, mensaje y errorId para error de servidor', () => {
    service.showError(new ApiError('Error interno', 'server', 500, [], 'abc-123'));

    expect(current).toEqual({
      variant: 'error',
      title: 'Error del servidor',
      message: 'Error interno',
      errorId: 'abc-123',
      errorKind: 'server',
      status: 500,
    });
  });

  it('mapea red sin errorId', () => {
    service.showError(new ApiError('No se pudo conectar con el servidor', 'network', 0));

    expect(current?.variant).toBe('error');
    expect(current?.title).toBe('Sin conexión');
    expect(current?.errorId).toBeNull();
  });

  it('deduplica el mismo error mientras está visible', () => {
    service.showError(new ApiError('Error interno', 'server', 500, [], null));
    service.showError(new ApiError('Error interno', 'server', 500, [], null));

    expect(current?.message).toBe('Error interno');
    service.dismiss();
    expect(current).toBeNull();
  });

  it('encola errores distintos y los muestra al cerrar', () => {
    service.showError(new ApiError('Error interno', 'server', 500));
    service.showError(new ApiError('Acceso denegado', 'forbidden', 403));

    expect(current?.title).toBe('Error del servidor');
    service.dismiss();
    expect(current?.title).toBe('Acceso denegado');
    service.dismiss();
    expect(current).toBeNull();
  });

  it('muestra éxito y resuelve la promesa al confirmar', async () => {
    const dismissed = service.showSuccess('Tu cuenta se creó correctamente', 'Registro completado');

    expect(current).toEqual({
      variant: 'success',
      title: 'Registro completado',
      message: 'Tu cuenta se creó correctamente',
      errorId: null,
      errorKind: null,
      status: null,
    });

    service.dismiss();
    await expectAsync(dismissed).toBeResolved();
    expect(current).toBeNull();
  });

  it('encola un éxito detrás de un error y lo muestra al cerrar el error', async () => {
    service.showError(new ApiError('Error interno', 'server', 500));
    const dismissed = service.showSuccess('Operación completada');

    expect(current?.variant).toBe('error');
    service.dismiss();
    expect(current?.variant).toBe('success');
    service.dismiss();
    await expectAsync(dismissed).toBeResolved();
    expect(current).toBeNull();
  });
});
