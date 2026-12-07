import { Injectable } from '@angular/core';

import { ApiError } from './api-error.model';
import { mapToApiError } from './error-mapper';
import { distributeValidationErrors } from './form-errors.helper';

/** Opciones específicas del formulario que consume la resolución de errores. */
export interface FormErrorOptions<TField extends string> {
  /** Campo al que se asocia un error de negocio (200 + `success:false`). */
  readonly businessField?: TField;
  /** Asocia un mensaje de validación del backend con un campo del formulario. */
  readonly resolveValidationField: (message: string) => TField | null;
}

/** Errores listos para pintar en un formulario: por campo y global. */
export interface FormErrorResolution<TField extends string> {
  /** Errores que corresponden a controles concretos. */
  readonly fieldErrors: Partial<Record<TField, string>>;
  /** Mensaje para el estado de error global (vacío si no corresponde). */
  readonly globalMessage: string;
}

/**
 * Fachada central para interpretar fallos y preparar su presentación.
 *
 * - `normalize`: convierte cualquier fallo (`HttpErrorResponse`, `ApiError`,
 *   `BusinessError` o desconocido) en un `ApiError` clasificado.
 * - `globalMessage`: mensaje listo para un estado de error global; conserva el
 *   `errorId` del 500 para que el usuario pueda citarlo a soporte.
 * - `resolveFormErrors`: traduce cualquier fallo a errores por campo + mensaje
 *   global, reutilizando el reparto genérico de `form-errors.helper.ts`.
 *
 * Los formularios deciden qué campo recibe cada mensaje y cómo se pinta; la
 * clasificación, normalización y construcción de mensajes no se duplica en
 * cada módulo. Los errores inline no generan notificaciones globales
 * automáticas (D6 de ANG-003).
 */
@Injectable({ providedIn: 'root' })
export class ApiErrorService {
  /** Normaliza y clasifica un fallo (400/401/403/404/500/red/negocio/desconocido). */
  normalize(error: unknown): ApiError {
    return mapToApiError(error);
  }

  /** Mensaje global comprensible; añade el código de soporte del 500 si existe. */
  globalMessage(error: unknown): string {
    const apiError = this.normalize(error);
    return apiError.errorId !== null
      ? `${apiError.message} (código de soporte: ${apiError.errorId})`
      : apiError.message;
  }

  /**
   * Traduce cualquier fallo a la forma que consume un formulario.
   *
   * - Error de negocio (200 + `success:false`): va al campo indicado por
   *   `businessField` o, si no se indica, al mensaje global.
   * - 400 de validación con `errors[]`: se reparte por campo mediante
   *   `resolveValidationField`; los mensajes no reconocidos se agrupan en el
   *   mensaje global.
   * - Resto (400 sin `errors[]`, 401/403/404/500/red): mensaje global, con el
   *   `errorId` del 500 cuando existe.
   */
  resolveFormErrors<TField extends string>(
    error: unknown,
    options: FormErrorOptions<TField>,
  ): FormErrorResolution<TField> {
    const apiError = this.normalize(error);

    if (apiError.kind === 'business') {
      const fieldErrors: Partial<Record<TField, string>> = {};
      if (options.businessField !== undefined) {
        fieldErrors[options.businessField] = apiError.message;
        return { fieldErrors, globalMessage: '' };
      }
      return { fieldErrors, globalMessage: apiError.message };
    }

    if (apiError.kind === 'validation' && apiError.errors.length > 0) {
      const { fieldErrors, unmappedMessages } = distributeValidationErrors(
        apiError.errors,
        options.resolveValidationField,
      );
      return { fieldErrors, globalMessage: unmappedMessages.join(' · ') };
    }

    return { fieldErrors: {}, globalMessage: this.globalMessage(apiError) };
  }
}
