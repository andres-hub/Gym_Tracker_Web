/**
 * Helpers puros de rutas del layout de autenticación — ANG-020 / ANG-021.
 *
 * Deciden qué mascota monta el layout según la URL: la animación de cruce de
 * brazos en login (ANG-020), la del pulgar arriba en registro (ANG-021) o la
 * mascota estática en el resto. Normalizan query, fragmento y barras finales;
 * no dependen de Angular ni del DOM.
 */

/** Tipo de mascota que corresponde a la ruta activa. */
export type AuthMascotKind = 'login' | 'register' | 'static';

/** `/auth/login`: animación de brazos cruzados de ANG-020. */
export function isLoginUrl(url: string): boolean {
  const [path] = url.split(/[?#]/);
  return path.replace(/\/+$/, '') === '/auth/login';
}

/** `/auth/register`: animación de pulgar arriba de ANG-021. */
export function isRegisterUrl(url: string): boolean {
  const [path] = url.split(/[?#]/);
  return path.replace(/\/+$/, '') === '/auth/register';
}

/**
 * Mapa estable ruta → mascota. Devuelve una cadena para que
 * `distinctUntilChanged()` no remonte el componente en cada `NavigationEnd`.
 */
export function authMascotForUrl(url: string): AuthMascotKind {
  if (isLoginUrl(url)) {
    return 'login';
  }
  if (isRegisterUrl(url)) {
    return 'register';
  }
  return 'static';
}
