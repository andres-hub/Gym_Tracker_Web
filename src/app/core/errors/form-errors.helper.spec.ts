import { distributeValidationErrors } from './form-errors.helper';

type TestField = 'email' | 'password' | 'confirmPassword';

describe('distributeValidationErrors', () => {
  it('asocia cada mensaje a su campo y agrupa los no reconocidos', () => {
    const result = distributeValidationErrors<TestField>(
      [
        'El email no es válido',
        'Las contraseñas no coinciden',
        'El email ya está registrado',
        'Mensaje sin campo',
      ],

      (message) => {
        const text = message.toLowerCase();
        if (text.includes('coinciden')) {
          return 'confirmPassword';
        }
        if (text.includes('email')) {
          return 'email';
        }
        if (text.includes('contrase')) {
          return 'password';
        }
        return null;
      },
    );

    expect(result.fieldErrors).toEqual({
      email: 'El email no es válido',
      confirmPassword: 'Las contraseñas no coinciden',
    });
    // El segundo mensaje de email no sobrescribe al primero; el mensaje sin
    // campo reconocible queda para el error global.
    expect(result.unmappedMessages).toEqual(['Mensaje sin campo']);
  });

  it('devuelve un reparto vacío cuando no hay mensajes', () => {
    const result = distributeValidationErrors<TestField>([], () => null);

    expect(result.fieldErrors).toEqual({});
    expect(result.unmappedMessages).toEqual([]);
  });
});
