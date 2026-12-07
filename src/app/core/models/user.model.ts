/**
 * Modelos del perfil propio — ANG-019 (REQ-016/REQ-017).
 *
 * Solo se declaran los campos que documentan los contratos reales:
 * `docs/api/get-me-endpoint.md` (lectura) y
 * `docs/api/update-me-endpoint.md` (escritura). No se añaden campos,
 * endpoints ni códigos que el backend no exponga.
 */

/** `data` de `Result<UserDto>` de `GET /api/users/me` (REQ-016). */
export interface UserProfile {
  readonly id: string;
  /** `User.Email.Trim()`; es el valor canónico del backend. */
  readonly email: string;
  /** `User.Name.Trim()`; fuente del campo «Nombre» y del avatar. */
  readonly name: string;
  /** `User.Username.Trim()`; respaldo del avatar. */
  readonly username: string;
  /** `0` = User, `1` = Admin. No se muestra (D3(a)). */
  readonly role: number;
  /** `0` = Inactive, `1` = Active. No se muestra ni bloquea la pantalla (D3(a)). */
  readonly status: number;
}

/** Cuerpo real de `PUT /api/users/me` (REQ-017): tres campos obligatorios. */
export interface UpdateMeRequest {
  readonly name: string;
  readonly email: string;
  readonly username: string;
}

/**
 * `data` de `Result<UserDto>` del `PUT`.
 *
 * El contrato de escritura y el de lectura usan `name` en inglés.
 * La vista no usa este tipo para pintarse: solo el `GET` de refresco alimenta
 * el formulario (ver plan ANG-019 §3.3).
 */
export interface UpdateMeDto {
  readonly id: string;
  readonly email: string;
  readonly username: string;
  readonly role: number;
  readonly status: number;
  readonly name: string;
}

/** Modelo local editable de la pantalla (no es un DTO del backend). */
export interface ProfileFormValue {
  readonly name: string;
  readonly username: string;
  readonly email: string;
}

/** Campos con error inline posible. */
export type ProfileField = 'name' | 'username' | 'email';

/** Orden visual y de foco: Nombre, Nombre de usuario, Correo electrónico. */
export const PROFILE_FIELD_ORDER: readonly ProfileField[] = [
  'name',
  'username',
  'email',
];
