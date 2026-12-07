import { HttpErrorResponse } from '@angular/common/http';

import { ApiError, BusinessError } from './api-error.model';
import { ApiErrorService } from './api-error.service';

type TestField = 'username' | 'email' | 'password' | 'confirmPassword';

function resolveValidationField(message: string): TestField | null {
  const text = message.toLowerCase();
  if (text.includes('coinciden')) {
    return 'confirmPassword';
  }
  if (text.includes('email') || text.includes('correo')) {
    return 'email';
  }
  if (text.includes('contrase')) {
    return 'password';
  }
  if (text.includes('usuario')) {
    return 'username';
  }
  return null;
}

describe('ApiErrorService', () => {
  const service = new ApiErrorService();

  describe('globalMessage', () => {
    it('añade el código de soporte del 500 al mensaje global', () => {
      const error = new ApiError('Error interno', 'server', 500, [], 'abc-123');

      expect(service.globalMessage(error)).toBe('Error interno (código de soporte: abc-123)');
    });

    it('no añade código de soporte si el error no lo trae', () => {
      const error = new ApiError('No se pudo conectar con el servidor', 'network', 0);

      expect(service.globalMessage(error)).toBe('No se pudo conectar con el servidor');
    });
  });

  describe('resolveFormErrors', () => {
    it('asocia el error de negocio al campo indicado por el formulario', () => {
      const result = service.resolveFormErrors<TestField>(new BusinessError('El email ya existe'), {
        businessField: 'email',
        resolveValidationField,
      });

      expect(result.fieldErrors).toEqual({ email: 'El email ya existe' });
      expect(result.globalMessage).toBe('');
    });

    it('deja el error de negocio en global si el formulario no indica campo', () => {
      const result = service.resolveFormErrors<TestField>(new BusinessError('El email ya existe'), {
        resolveValidationField,
      });

      expect(result.fieldErrors).toEqual({});
      expect(result.globalMessage).toBe('El email ya existe');
    });

    it('reparte el 400 de validación y agrupa los mensajes no mapeados', () => {
      const response = new HttpErrorResponse({
        status: 400,
        error: {
          success: false,
          message: 'Errores de validación',
          errors: [
            'El email no es válido',
            'Las contraseñas no coinciden',
            'Mensaje sin campo',
          ],
        },
      });

      const result = service.resolveFormErrors<TestField>(response, { resolveValidationField });

      expect(result.fieldErrors).toEqual({
        email: 'El email no es válido',
        confirmPassword: 'Las contraseñas no coinciden',
      });
      expect(result.globalMessage).toBe('Mensaje sin campo');
    });

    it('usa el mensaje global para un 400 sin errors[]', () => {
      const response = new HttpErrorResponse({
        status: 400,
        error: { success: false, message: 'Errores de validación' },
      });

      const result = service.resolveFormErrors<TestField>(response, { resolveValidationField });

      expect(result.fieldErrors).toEqual({});
      expect(result.globalMessage).toBe('Errores de validación');
    });

    it('usa el mensaje global del 500 y conserva el errorId', () => {
      const response = new HttpErrorResponse({
        status: 500,
        error: {
          success: false,
          message: 'Error interno del servidor',
          errorId: 'abc-123',
        },
      });

      const result = service.resolveFormErrors<TestField>(response, { resolveValidationField });

      expect(result.fieldErrors).toEqual({});
      expect(result.globalMessage).toBe('Error interno del servidor (código de soporte: abc-123)');
    });

    it('usa el mensaje global para un fallo de red', () => {
      const response = new HttpErrorResponse({ status: 0, error: null });

      const result = service.resolveFormErrors<TestField>(response, { resolveValidationField });

      expect(result.fieldErrors).toEqual({});
      expect(result.globalMessage).toBe('No se pudo conectar con el servidor');
    });
  });
});
