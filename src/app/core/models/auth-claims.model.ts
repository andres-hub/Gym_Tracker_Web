/**
 * Claims del JWT (docs/api/auth.md): `ClaimTypes.NameIdentifier`,
 * `ClaimTypes.Email` y `ClaimTypes.Role` (roles `User` | `Admin`).
 */

/** Roles documentados en los contratos. */
export type UserRole = 'User' | 'Admin';

/** Claims decodificados del payload del token. */
export interface AuthClaims {
  /** Claim `ClaimTypes.NameIdentifier` (GUID del usuario). */
  userId: string;
  /** Claim `ClaimTypes.Email`; `null` si el token no lo incluye. */
  email: string | null;
  /** Claim `ClaimTypes.Role`; `null` si falta o no es un rol documentado. */
  role: UserRole | null;
}

/**
 * Claves de serialización de los ClaimTypes .NET en el payload del JWT.
 *
 * DISCREPANCIA REGISTRADA (pendiente de verificación con un token real):
 * `docs/api/auth.md` documenta los ClaimTypes .NET, pero no la clave JSON exacta
 * del payload. .NET puede serializarlos como nombre corto (`nameid`, `email`,
 * `role`) o como URI completa del ClaimType. Se resuelven ambas formas estándar
 * del MISMO claim documentado; la clave efectiva debe confirmarse con un token
 * de `POST /api/auth/login` cuando el backend esté disponible (no inventar campos).
 */
export const AUTH_CLAIM_KEYS = {
  nameIdentifier: [
    'nameid',
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier',
  ],
  email: [
    'email',
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress',
  ],
  role: [
    'role',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
  ],
} as const;
