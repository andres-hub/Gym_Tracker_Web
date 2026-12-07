import { ApiErrorKind } from './api-error.model';

/** Variantes soportadas por la alerta modal global. */
export type AlertVariant = 'error' | 'success';

/** Alerta lista para pintar en el modal global. */
export interface Alert {
  /** Error o éxito. */
  readonly variant: AlertVariant;
  /** Título comprensible. */
  readonly title: string;
  /** Mensaje del backend, del servicio de éxito o de la normalización central. */
  readonly message: string;
  /** Código de soporte del 500, si el backend lo devolvió. */
  readonly errorId: string | null;
  /** Clasificación original del error; `null` en una alerta de éxito. */
  readonly errorKind: ApiErrorKind | null;
  /** Estado HTTP, o `null` para errores sin respuesta o mensajes de éxito. */
  readonly status: number | null;
}
