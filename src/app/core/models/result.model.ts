/**
 * Envoltorio transversal de respuestas de la API (docs/api/auth.md, docs/api/errors.md).
 * Éxito y errores de negocio llegan como HTTP 200 con este envelope.
 */
export interface Result<T> {
  success: boolean;
  message: string;
  data: T | null;
}
