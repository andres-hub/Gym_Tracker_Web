import { Result } from '../models/result.model';
import { BusinessError } from './api-error.model';

/**
 * Utilidades del envelope `Result<T>` (docs/api/errors.md).
 *
 * Los errores de negocio llegan en HTTP 200 con `success: false` y NO son un
 * error HTTP: se resuelven desde el envelope en este punto centralizado (E4).
 */

/** Comprueba si un valor desconocido tiene la forma `Result<T>`. */
export function isResult<T>(value: unknown): value is Result<T> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<Result<unknown>>;
  return typeof candidate.success === 'boolean' && typeof candidate.message === 'string';
}

/**
 * Resuelve el envelope: devuelve `data` cuando `success` es verdadero y
 * lanza `BusinessError` (no HTTP) cuando `success` es falso.
 */
export function resolveResult<T>(result: Result<T>): T {
  if (!result.success) {
    throw new BusinessError(result.message);
  }
  // En éxito, los contratos documentan `data` poblado (p. ej. `AuthResponse`).
  return result.data as T;
}
