import { HttpErrorResponse } from '@angular/common/http';

import { Result } from '../models/result.model';
import { ApiError } from './api-error.model';
import { isResult } from './result.helper';

/**
 * Mapeo centralizado de fallos según `docs/api/errors.md`:
 *
 * - 400 validación (FluentValidation): `errors[]`; sin `data` ni `errorId`.
 * - 400 de negocio (D8b de ANG-012): sobre `Result<T>` con `success:false` y
 *   sin `errors[]`, p. ej. nombre de rutina duplicado. Los 400 de binding de
 *   `[ApiController]` (`ValidationProblemDetails`, sin sobre `Result`) siguen
 *   siendo `validation`.
 * - 401: middleware sin envelope (cuerpo vacío) o variante `Result<T>` de `renew`
 *   («Usuario no existe» / «Usuario no autenticado»).
 * - 403: middleware de autorización, sin envelope.
 * - 404: recurso no encontrado; el cuerpo puede ser un `Result<T>` fallido
 *   (`error-logs`, `get-me`, etc.) o un 404 de middleware sin envelope.
 * - 500 (D-09): objeto plano con `errorId`, que se conserva para soporte; la
 *   variante de `docs/api/auth.md` sin `errorId` también se tolera (discrepancia
 *   registrada). El detalle técnico nunca llega al cliente.
 * - Red (E5): `status = 0`, sin cuerpo del backend; se distingue de las respuestas.
 *
 * Los errores de negocio HTTP 200 con `success: false` NO pasan por aquí: se
 * resuelven desde el envelope `Result<T>` (`result.helper.ts`). `GET /api/health`
 * devuelve un objeto plano (sin `Result<T>`): sus respuestas tampoco se resuelven
 * con `result.helper`.
 */
export function mapToApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (error instanceof HttpErrorResponse) {
    return mapHttpError(error);
  }
  return new ApiError('Error inesperado', 'unknown');
}

function mapHttpError(error: HttpErrorResponse): ApiError {
  const body: unknown = error.error;

  // Fallo de red o backend no disponible (E5): sin respuesta del backend.
  if (error.status === 0) {
    return new ApiError('No se pudo conectar con el servidor', 'network', 0);
  }

  switch (error.status) {
    case 400:
      return mapBadRequest(body);
    case 401:
      return new ApiError(readMessage(body) ?? 'No autorizado', 'unauthorized', 401);
    case 403:
      return new ApiError(readMessage(body) ?? 'Acceso denegado', 'forbidden', 403);
    case 404:
      return new ApiError(readMessage(body) ?? 'Recurso no encontrado', 'notFound', 404);
    case 409:
      // Conflicto de negocio (p. ej. nombre de rutina duplicado): la pantalla
      // lo presenta con `AlertService.showBusiness`; el interceptor no lo muestra.
      return new ApiError(
        readMessage(body) ?? 'No se pudo completar la operación',
        'business',
        409,
      );
    case 500:
      return new ApiError(
        readMessage(body) ?? 'Error interno del servidor, por favor contacte con el administrador',
        'server',
        500,
        [],
        readErrorId(body),
      );
    default:
      return new ApiError(readMessage(body) ?? `Error HTTP ${error.status}`, 'unknown', error.status);
  }
}

/**
 * Clasifica un HTTP 400 (D8b de ANG-012):
 *
 * - con `errors[]` de strings → `validation` (FluentValidation);
 * - sobre `Result` con `success:false` y sin `errors[]` → `business` (nombre
 *   duplicado de rutina, que el contrato devuelve como 400 y no como 409);
 * - cualquier otro cuerpo (binding/`ValidationProblemDetails`) → `validation`.
 */
function mapBadRequest(body: unknown): ApiError {
  const errors = readStringArrayField(body, 'errors');

  if (errors.length > 0) {
    return new ApiError(readMessage(body) ?? 'Errores de validación', 'validation', 400, errors);
  }

  if (isFailedResult(body)) {
    return new ApiError(
      readMessage(body) ?? 'No se pudo completar la operación',
      'business',
      400,
    );
  }

  return new ApiError(readMessage(body) ?? 'Errores de validación', 'validation', 400, []);
}

/** ¿Es un sobre `Result<T>` fallido (`success:false`)? */
function isFailedResult(body: unknown): boolean {
  return isResult<Result<unknown>>(body) && body.success === false;
}

/** Mensaje del cuerpo (`Result<T>` o texto plano); `null` si no hay mensaje utilizable. */
function readMessage(body: unknown): string | null {
  if (typeof body === 'string') {
    return body.length > 0 ? body : null;
  }
  if (isResult<Result<unknown>>(body)) {
    return body.message.length > 0 ? body.message : null;
  }
  return null;
}

/** `errorId` del 500 plano (`docs/api/errors.md`); `null` si no viene (variante de `auth.md`). */
function readErrorId(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }
  const value = (body as Record<string, unknown>)['errorId'];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Lista de mensajes de un campo array de string (p. ej. `errors` del 400). */
function readStringArrayField(body: unknown, field: string): string[] {
  if (typeof body !== 'object' || body === null) {
    return [];
  }
  const value = (body as Record<string, unknown>)[field];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}
