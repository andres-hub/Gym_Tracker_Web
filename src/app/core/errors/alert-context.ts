import { HttpContext, HttpContextToken } from '@angular/common/http';

/**
 * Marca una petición como «tratada por la pantalla» para que el interceptor
 * global no abra la alerta de error. Se usa cuando el componente muestra el
 * error inline (campos de formulario o `app-error-state`) y no debe duplicarse.
 */
export const SKIP_GLOBAL_ERROR_ALERT = new HttpContextToken<boolean>(() => false);

/** Contexto HTTP que excluye la petición de la alerta de error global. */
export function skipGlobalErrorAlert(): HttpContext {
  return new HttpContext().set(SKIP_GLOBAL_ERROR_ALERT, true);
}
