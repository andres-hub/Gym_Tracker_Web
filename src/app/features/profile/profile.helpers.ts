/**
 * Helpers puros de la pantalla de configuración — ANG-019.
 *
 * Sin Angular, sin HTTP y sin almacenamiento: iniciales (D4(a)), límites y
 * validación local alineada con el contrato real (`update-me-endpoint.md`),
 * comparación de cambios, construcción del body, mapeo desde `UserProfile` y
 * asociación de los mensajes reales de FluentValidation a un campo.
 */

import {
  ProfileField,
  ProfileFormValue,
  UpdateMeRequest,
  UserProfile,
} from '../../core/models/user.model';

/** Valores confirmados por el servidor (GET inicial o GET de refresco). */
export interface ProfileBaseline {
  readonly name: string;
  readonly username: string;
  readonly email: string;
}

/** Límites reales del validador de `PUT /api/users/me` (REQ-017). */
export const PROFILE_LIMITS = {
  nameMax: 100,
  usernameMin: 3,
  usernameMax: 50,
} as const;

/** Solo para validar el formato; el backend es la autoridad final. */
export const PROFILE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Primera letra visible (segura con caracteres fuera del BMP). */
function firstLetter(value: string): string {
  const chars = Array.from(value);
  return chars.length > 0 ? chars[0] : '';
}

/**
 * Iniciales del avatar (D4(a)): primera letra de la primera y de la última
 * palabra de `name`; con una sola palabra, su primera letra; sin `name`, la
 * primera letra de `username`; sin ambos, `''` (la vista pinta el icono).
 *
 * El correo nunca se usa como fuente.
 */
export function profileInitials(name: string, username: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  if (words.length > 1) {
    return (
      firstLetter(words[0]) + firstLetter(words[words.length - 1])
    ).toLocaleUpperCase('es');
  }

  if (words.length === 1) {
    return firstLetter(words[0]).toLocaleUpperCase('es');
  }

  return firstLetter(username.trim()).toLocaleUpperCase('es');
}

/** `true` si el formulario difiere exactamente del baseline (sin normalizar). */
export function isProfileDirty(
  form: ProfileFormValue,
  baseline: ProfileBaseline,
): boolean {
  return (
    form.name !== baseline.name ||
    form.username !== baseline.username ||
    form.email !== baseline.email
  );
}

/**
 * Validación local con las reglas reales del backend:
 * nombre no vacío y ≤ 100, username 3–50, email obligatorio y con formato.
 *
 * La longitud se mide sobre la cadena sin recortar (como `MaximumLength`/
 * `Length`); el `trim()` solo decide si está vacío (como `NotEmpty`).
 */
export function validateProfile(
  form: ProfileFormValue,
): Partial<Record<ProfileField, string>> {
  const errors: Partial<Record<ProfileField, string>> = {};

  if (form.name.trim().length === 0) {
    errors.name = 'El nombre es obligatorio.';
  } else if (form.name.length > PROFILE_LIMITS.nameMax) {
    errors.name = 'El nombre no puede superar los 100 caracteres.';
  }

  if (form.username.trim().length === 0) {
    errors.username = 'El nombre de usuario es obligatorio.';
  } else if (form.username.length < PROFILE_LIMITS.usernameMin) {
    errors.username =
      'El nombre de usuario debe tener al menos 3 caracteres.';
  } else if (form.username.length > PROFILE_LIMITS.usernameMax) {
    errors.username =
      'El nombre de usuario no puede superar los 50 caracteres.';
  }

  if (form.email.trim().length === 0) {
    errors.email = 'El correo electrónico es obligatorio.';
  } else if (!PROFILE_EMAIL_PATTERN.test(form.email.trim())) {
    errors.email = 'El correo electrónico no es válido.';
  }

  return errors;
}

/**
 * Body exacto del `PUT`: `{ name, email, username }`. No recorta ni añade
 * `nombre`, `id`, `role`, `status` ni `userId`.
 */
export function buildUpdateMeRequest(
  form: ProfileFormValue,
): UpdateMeRequest {
  return {
    name: form.name,
    email: form.email,
    username: form.username,
  };
}

/** Copia local editable desde el `GET` (descarta `id`, `role` y `status`). */
export function toProfileForm(profile: UserProfile): ProfileFormValue {
  return {
    name: profile.name,
    username: profile.username,
    email: profile.email,
  };
}

/** Baseline desde el `GET` (descarta `id`, `role` y `status`). */
export function toProfileBaseline(profile: UserProfile): ProfileBaseline {
  return {
    name: profile.name,
    username: profile.username,
    email: profile.email,
  };
}

/**
 * Asocia un mensaje real de validación a un campo.
 *
 * El orden importa: «El nombre de usuario…» contiene «nombre», por eso se
 * comprueba `usuario`/`username` antes que `nombre`.
 */
export function resolveProfileValidationField(
  message: string,
): ProfileField | null {
  const text = message.toLocaleLowerCase('es');

  if (text.includes('usuario') || text.includes('username')) {
    return 'username';
  }
  if (text.includes('email') || text.includes('correo')) {
    return 'email';
  }
  if (text.includes('nombre')) {
    return 'name';
  }

  return null;
}
