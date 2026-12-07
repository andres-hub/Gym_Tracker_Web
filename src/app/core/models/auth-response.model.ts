/**
 * Respuesta de autenticación (docs/api/auth.md, docs/api/renew-token.md).
 * Limitada a los 4 campos que constan en los contratos; sin refresh tokens.
 */
export interface AuthResponse {
  /** GUID del usuario (claim `ClaimTypes.NameIdentifier`). */
  userId: string;
  email: string;
  /** JWT emitido por el backend. Nunca se registra en logs. */
  token: string;
  /** Caducidad del token en ISO 8601 UTC (sufijo `Z`); 24 h desde su emisión. */
  expiresAt: string;
}
