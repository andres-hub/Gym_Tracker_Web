import { ProfileFormValue, UserProfile } from '../../core/models/user.model';
import {
  PROFILE_EMAIL_PATTERN,
  PROFILE_LIMITS,
  ProfileBaseline,
  buildUpdateMeRequest,
  isProfileDirty,
  profileInitials,
  resolveProfileValidationField,
  toProfileBaseline,
  toProfileForm,
  validateProfile,
} from './profile.helpers';

/**
 * Helpers puros de ANG-019: iniciales (D4(a)), validación local, estado sucio,
 * body exacto del PUT, mapeo desde el GET y asociación de mensajes reales.
 */
describe('profile.helpers', () => {
  const profile: UserProfile = {
    id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    email: 'usuario@test.com',
    name: 'Ana López',
    username: 'ana_lopez',
    role: 1,
    status: 1,
  };

  const form: ProfileFormValue = {
    name: 'Ana López',
    username: 'ana_lopez',
    email: 'usuario@test.com',
  };

  const baseline: ProfileBaseline = { ...form };

  describe('profileInitials', () => {
    it('usa la primera letra de la primera y de la última palabra', () => {
      expect(profileInitials('Ana López', 'ana_lopez')).toBe('AL');
    });

    it('con una sola palabra usa su primera letra', () => {
      expect(profileInitials('Ana', 'ana_lopez')).toBe('A');
    });

    it('ignora espacios sobrantes', () => {
      expect(profileInitials('  Ana   López  ', '')).toBe('AL');
    });

    it('con name vacío usa la primera letra de username', () => {
      expect(profileInitials('', 'ana_lopez')).toBe('A');
      expect(profileInitials('   ', 'ana_lopez')).toBe('A');
    });

    it('con ambos vacíos devuelve cadena vacía (la vista pinta el icono)', () => {
      expect(profileInitials('', '')).toBe('');
      expect(profileInitials('   ', '   ')).toBe('');
    });

    it('conserva acentos en mayúscula', () => {
      expect(profileInitials('Érica Núñez', '')).toBe('ÉN');
    });

    it('no rompe con caracteres fuera del BMP', () => {
      expect(profileInitials('🐱 Gato', '')).toBe('🐱G');
      expect(() => profileInitials('🐱', '')).not.toThrow();
    });

    it('nunca usa el correo como fuente', () => {
      expect(profileInitials('', '')).toBe('');
    });
  });

  describe('validateProfile', () => {
    it('acepta un formulario válido', () => {
      expect(validateProfile(form)).toEqual({});
    });

    it('exige el nombre y limita a 100 caracteres', () => {
      expect(validateProfile({ ...form, name: '' }).name).toBe(
        'El nombre es obligatorio.',
      );
      expect(validateProfile({ ...form, name: '   ' }).name).toBe(
        'El nombre es obligatorio.',
      );

      const exactlyMax = 'a'.repeat(PROFILE_LIMITS.nameMax);
      const overMax = 'a'.repeat(PROFILE_LIMITS.nameMax + 1);

      expect(validateProfile({ ...form, name: exactlyMax }).name).toBeUndefined();
      expect(validateProfile({ ...form, name: overMax }).name).toBe(
        'El nombre no puede superar los 100 caracteres.',
      );
    });

    it('exige el username y aplica el rango 3–50', () => {
      expect(validateProfile({ ...form, username: '' }).username).toBe(
        'El nombre de usuario es obligatorio.',
      );
      expect(validateProfile({ ...form, username: '  ' }).username).toBe(
        'El nombre de usuario es obligatorio.',
      );
      expect(validateProfile({ ...form, username: 'ab' }).username).toBe(
        'El nombre de usuario debe tener al menos 3 caracteres.',
      );
      expect(
        validateProfile({ ...form, username: 'abc' }).username,
      ).toBeUndefined();

      const exactlyMax = 'a'.repeat(PROFILE_LIMITS.usernameMax);
      const overMax = 'a'.repeat(PROFILE_LIMITS.usernameMax + 1);

      expect(
        validateProfile({ ...form, username: exactlyMax }).username,
      ).toBeUndefined();
      expect(validateProfile({ ...form, username: overMax }).username).toBe(
        'El nombre de usuario no puede superar los 50 caracteres.',
      );
    });

    it('exige el correo y valida su formato', () => {
      expect(validateProfile({ ...form, email: '' }).email).toBe(
        'El correo electrónico es obligatorio.',
      );
      expect(validateProfile({ ...form, email: '   ' }).email).toBe(
        'El correo electrónico es obligatorio.',
      );

      for (const invalid of ['a@b', 'a@b.', 'a b@c.com', 'sin-arroba']) {
        expect(validateProfile({ ...form, email: invalid }).email).toBe(
          'El correo electrónico no es válido.',
        );
      }

      expect(
        validateProfile({ ...form, email: 'usuario@test.com' }).email,
      ).toBeUndefined();
      expect(
        PROFILE_EMAIL_PATTERN.test('usuario@test.com'),
      ).toBeTrue();
    });

    it('devuelve errores independientes por campo', () => {
      const errors = validateProfile({ name: '', username: 'ab', email: 'x' });

      expect(Object.keys(errors).sort()).toEqual([
        'email',
        'name',
        'username',
      ]);
    });
  });

  describe('isProfileDirty', () => {
    it('es falso con valores idénticos', () => {
      expect(isProfileDirty({ ...form }, { ...baseline })).toBeFalse();
    });

    it('un espacio adicional cuenta como cambio', () => {
      expect(
        isProfileDirty({ ...form, name: `${form.name} ` }, baseline),
      ).toBeTrue();
    });

    it('vuelve a falso al revertir todos los valores', () => {
      const edited = { ...form, username: 'otro_usuario' };

      expect(isProfileDirty(edited, baseline)).toBeTrue();
      expect(isProfileDirty({ ...edited, username: form.username }, baseline)).toBeFalse();
    });

    it('detecta cambios en cada uno de los tres campos', () => {
      expect(isProfileDirty({ ...form, name: 'Otra' }, baseline)).toBeTrue();
      expect(
        isProfileDirty({ ...form, username: 'otro_usuario' }, baseline),
      ).toBeTrue();
      expect(isProfileDirty({ ...form, email: 'otro@test.com' }, baseline)).toBeTrue();
    });
  });

  describe('buildUpdateMeRequest', () => {
    it('incluye exactamente name, email y username en ese orden', () => {
      const request = buildUpdateMeRequest(form);

      expect(Object.keys(request)).toEqual(['name', 'email', 'username']);
      expect(request).toEqual({
        name: 'Ana López',
        email: 'usuario@test.com',
        username: 'ana_lopez',
      });
    });

    it('no recorta los valores (el backend los normaliza al leer)', () => {
      const padded = {
        name: '  Ana  ',
        username: ' ana ',
        email: ' usuario@test.com ',
      };

      expect(buildUpdateMeRequest(padded)).toEqual({
        name: '  Ana  ',
        email: ' usuario@test.com ',
        username: ' ana ',
      });
    });
  });

  describe('mapeo desde el GET', () => {
    it('toProfileForm copia solo los tres campos editables', () => {
      expect(toProfileForm(profile)).toEqual(form);
    });

    it('toProfileBaseline copia solo los tres valores confirmados', () => {
      expect(toProfileBaseline(profile)).toEqual(baseline);
    });

    it('mantiene los valores vacíos tal cual (sin textos inventados)', () => {
      const empty: UserProfile = {
        ...profile,
        name: '',
        username: '',
        email: '',
      };

      expect(toProfileForm(empty)).toEqual({ name: '', username: '', email: '' });
    });
  });

  describe('resolveProfileValidationField', () => {
    it('asocia «nombre de usuario» a username antes que a name', () => {
      expect(
        resolveProfileValidationField(
          'El nombre de usuario debe tener al menos 3 caracteres',
        ),
      ).toBe('username');
      expect(resolveProfileValidationField('The username is invalid')).toBe(
        'username',
      );
    });

    it('asocia los mensajes de correo a email', () => {
      expect(resolveProfileValidationField('El email no es válido')).toBe(
        'email',
      );
      expect(
        resolveProfileValidationField('El correo electrónico no es válido'),
      ).toBe('email');
    });

    it('asocia los mensajes de nombre a name', () => {
      expect(resolveProfileValidationField('El nombre es obligatorio')).toBe(
        'name',
      );
    });

    it('devuelve null para mensajes no reconocidos', () => {
      expect(resolveProfileValidationField('Errores de validación')).toBeNull();
      expect(resolveProfileValidationField('')).toBeNull();
    });
  });
});
