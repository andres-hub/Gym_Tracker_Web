import { HttpContext, HttpContextToken } from '@angular/common/http';

import { skipGlobalErrorAlert } from '../errors/alert-context';

/**
 * Marca una petición para que no cuente en el loading global (ANG-023, D1).
 * El valor por defecto es mostrar loading: una petición sin marcar se cuenta.
 * Es independiente de `SKIP_GLOBAL_ERROR_ALERT`.
 */
export const SKIP_GLOBAL_LOADING = new HttpContextToken<boolean>(() => false);

/** Contexto HTTP que excluye la petición del loading global. */
export function skipGlobalLoading(): HttpContext {
  return new HttpContext().set(SKIP_GLOBAL_LOADING, true);
}

/**
 * Contexto para peticiones de fondo: no abren alerta global ni muestran
 * el loading de pantalla completa.
 *
 * Utilidad disponible para futuras peticiones silenciosas. Desde el ajuste de
 * ANG-023 ninguna petición de producción lo usa: `ActiveWorkoutService` cuenta
 * en el loading global para que **todas** las llamadas al backend lo muestren.
 */
export function skipBackgroundRequest(): HttpContext {
  return skipGlobalErrorAlert().set(SKIP_GLOBAL_LOADING, true);
}
