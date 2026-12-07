/**
 * Modelos de error centralizados (docs/api/errors.md).
 *
 * Convención del backend:
 * - HTTP 200 + `Result<T>` también en errores de negocio → `BusinessError`
 *   (resuelto desde el envelope, NO es un error HTTP; ver `result.helper.ts`).
 * - 400 validación: `{ success:false, message:"Errores de validación", errors:[...] }`
 *   (sin `data` ni `errorId`).
 * - 404: `Result<T>` fallido en recursos no encontrados (p. ej. `error-logs`).
 * - 500 plano (D-09): `{ success:false, message, errorId }` — se conserva `errorId`.
 * - 401/403 del middleware: cuerpo sin `Result<T>` (variante 401 con `Result<T>`
 *   en `renew`: «Usuario no existe» / «Usuario no autenticado»).
 * - Fallo de red: sin cuerpo del backend (E5); se distingue de las respuestas.
 */

export type ApiErrorKind =
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'server'
  | 'network'
  | 'business'
  | 'unknown';

/** Error de la API ya mapeado (sustituye a `HttpErrorResponse` en el consumo). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status: number | null = null,
    readonly errors: readonly string[] = [],
    readonly errorId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Error de negocio dentro de HTTP 200 + `Result<T>` con `success: false` (E4). */
export class BusinessError extends ApiError {
  constructor(message: string) {
    super(message, 'business', 200);
    this.name = 'BusinessError';
  }
}
