import { Injectable, NgZone, inject } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

import { ApiError, ApiErrorKind } from './api-error.model';
import { ApiErrorService } from './api-error.service';
import { Alert } from './alert.model';

/** Títulos de error por tipo (D8 de ANG-004). */
const ERROR_TITLES: Record<ApiErrorKind, string> = {
  validation: 'Errores de validación',
  unauthorized: 'Sesión no válida',
  forbidden: 'Acceso denegado',
  notFound: 'Recurso no encontrado',
  server: 'Error del servidor',
  network: 'Sin conexión',
  business: 'No se pudo completar la operación',
  unknown: 'Algo salió mal',
};

interface QueuedAlert {
  readonly alert: Alert;
  readonly onDismiss?: () => void;
}

/**
 * Servicio central de alertas modales de error y éxito (ANG-004).
 *
 * - Normaliza y clasifica errores con `ApiErrorService`; no duplica esa lógica.
 * - Ignora `validation` (inline) y `unauthorized` (flujo 401 del interceptor).
 * - Los errores de negocio solo se muestran con `showBusiness` (D6).
 * - `showSuccess` permite mensajes de éxito explícitos desde cualquier módulo.
 * - Deduplica por variante/título/estado/mensaje/`errorId` y mantiene una sola
 *   alerta visible, con cola FIFO para alertas distintas (D2).
 * - El `errorId` se expone aparte; la vista lo pinta como código de soporte.
 */
@Injectable({ providedIn: 'root' })
export class AlertService {
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly zone = inject(NgZone);

  private readonly alertSubject = new BehaviorSubject<Alert | null>(null);
  private readonly queue: QueuedAlert[] = [];
  private activeKey: string | null = null;
  private activeOnDismiss: (() => void) | null = null;

  /** Alerta visible actual; consumir con `async pipe`. */
  readonly alert$: Observable<Alert | null> = this.alertSubject.asObservable();

  /**
   * Muestra un error global. Los errores de validación, 401 y negocio
   * (salvo `allowBusiness`) se ignoran.
   */
  showError(error: unknown, options: { allowBusiness?: boolean } = {}): void {
    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'validation' || apiError.kind === 'unauthorized') {
      return;
    }
    if (apiError.kind === 'business' && options.allowBusiness !== true) {
      return;
    }

    this.enqueue(this.toErrorAlert(apiError));
  }

  /** Muestra explícitamente un error de negocio (D6). */
  showBusiness(error: unknown): void {
    this.showError(error, { allowBusiness: true });
  }

  /**
   * Muestra un mensaje de éxito. La promesa se resuelve al cerrar la alerta,
   * para que el módulo pueda navegar o continuar después de la confirmación.
   */
  showSuccess(message: string, title = 'Operación completada'): Promise<void> {
    return new Promise((resolve) => {
      this.enqueue(
        {
          variant: 'success',
          title,
          message,
          errorId: null,
          errorKind: null,
          status: null,
        },
        resolve,
      );
    });
  }

  /** Cierra la alerta visible y muestra la siguiente de la cola, si existe. */
  dismiss(): void {
    const resolve = this.activeOnDismiss;
    this.activeOnDismiss = null;

    const next = this.queue.shift() ?? null;
    this.activeKey = next === null ? null : this.keyOf(next.alert);
    this.activeOnDismiss = next?.onDismiss ?? null;
    this.emit(next?.alert ?? null);

    resolve?.();
  }

  private enqueue(alert: Alert, onDismiss?: () => void): void {
    const key = this.keyOf(alert);

    if (key === this.activeKey || this.queue.some((queued) => this.keyOf(queued.alert) === key)) {
      // Una alerta idéntica ya está visible o encolada: no se duplica.
      onDismiss?.();
      return;
    }

    if (this.alertSubject.value === null) {
      this.activeKey = key;
      this.activeOnDismiss = onDismiss ?? null;
      this.emit(alert);
      return;
    }

    this.queue.push({ alert, onDismiss });
  }

  /** Emite dentro de Angular para actualizar el host aunque el error venga de fuera de la zona. */
  private emit(alert: Alert | null): void {
    this.zone.run(() => this.alertSubject.next(alert));
  }

  private toErrorAlert(apiError: ApiError): Alert {
    return {
      variant: 'error',
      title: ERROR_TITLES[apiError.kind],
      message: apiError.message,
      errorId: apiError.errorId,
      errorKind: apiError.kind,
      status: apiError.status,
    };
  }

  private keyOf(alert: Alert): string {
    return `${alert.variant}|${alert.title}|${alert.status ?? ''}|${alert.message}|${alert.errorId ?? ''}`;
  }
}
