import {
  authMascotForUrl,
  isLoginUrl,
  isRegisterUrl,
} from './auth-layout.helpers';

/**
 * Spec del helper de ruta del layout — ANG-020 / ANG-021 (D1).
 * Normaliza query, fragmento y barras finales sin depender de Angular.
 */
describe('isLoginUrl', () => {
  it('reconoce la pantalla de login con y sin normalización', () => {
    expect(isLoginUrl('/auth/login')).toBeTrue();
    expect(isLoginUrl('/auth/login/')).toBeTrue();
    expect(isLoginUrl('/auth/login//')).toBeTrue();
    expect(isLoginUrl('/auth/login?returnUrl=/home')).toBeTrue();
    expect(isLoginUrl('/auth/login#form')).toBeTrue();
    expect(isLoginUrl('/auth/login/?returnUrl=/home#form')).toBeTrue();
  });

  it('descarta el resto de pantallas de autenticación', () => {
    expect(isLoginUrl('/auth/register')).toBeFalse();
    expect(isLoginUrl('/auth/forgot-password')).toBeFalse();
    expect(isLoginUrl('/auth/change-password')).toBeFalse();
  });

  it('no confunde prefijos ni rutas ajenas con login', () => {
    expect(isLoginUrl('/auth/login-extra')).toBeFalse();
    expect(isLoginUrl('/auth')).toBeFalse();
    expect(isLoginUrl('/')).toBeFalse();
    expect(isLoginUrl('')).toBeFalse();
  });
});

describe('isRegisterUrl', () => {
  it('reconoce la pantalla de registro con y sin normalización', () => {
    expect(isRegisterUrl('/auth/register')).toBeTrue();
    expect(isRegisterUrl('/auth/register/')).toBeTrue();
    expect(isRegisterUrl('/auth/register//')).toBeTrue();
    expect(isRegisterUrl('/auth/register?returnUrl=/home')).toBeTrue();
    expect(isRegisterUrl('/auth/register#form')).toBeTrue();
    expect(isRegisterUrl('/auth/register/?returnUrl=/home#form')).toBeTrue();
  });

  it('descarta el resto de pantallas de autenticación', () => {
    expect(isRegisterUrl('/auth/login')).toBeFalse();
    expect(isRegisterUrl('/auth/forgot-password')).toBeFalse();
    expect(isRegisterUrl('/auth/change-password')).toBeFalse();
  });

  it('no confunde prefijos ni rutas ajenas con registro', () => {
    expect(isRegisterUrl('/auth/register-extra')).toBeFalse();
    expect(isRegisterUrl('/auth')).toBeFalse();
    expect(isRegisterUrl('/')).toBeFalse();
    expect(isRegisterUrl('')).toBeFalse();
  });
});

describe('authMascotForUrl', () => {
  it('asigna login, registro y estática a cada pantalla', () => {
    expect(authMascotForUrl('/auth/login')).toBe('login');
    expect(authMascotForUrl('/auth/login/?returnUrl=/home#form')).toBe('login');
    expect(authMascotForUrl('/auth/register')).toBe('register');
    expect(
      authMascotForUrl('/auth/register/?returnUrl=/home#form'),
    ).toBe('register');
    expect(authMascotForUrl('/auth/forgot-password')).toBe('static');
    expect(authMascotForUrl('/auth/change-password')).toBe('static');
  });

  it('cae en estática para rutas ajenas o vacías', () => {
    expect(authMascotForUrl('/auth')).toBe('static');
    expect(authMascotForUrl('/')).toBe('static');
    expect(authMascotForUrl('')).toBe('static');
    expect(authMascotForUrl('/auth/register-extra')).toBe('static');
  });
});
