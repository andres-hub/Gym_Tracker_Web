import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AlertService } from '../errors/alert.service';
import { ApiErrorService } from '../errors/api-error.service';
import { SKIP_GLOBAL_ERROR_ALERT } from '../errors/alert-context';
import { AuthService } from '../services/auth.service';

/**
 * Interceptor de errores (CA6/ANG-004): centraliza la clasificación con
 * `ApiErrorService`/`mapToApiError` según `docs/api/errors.md`.
 *
 * - 401 (cualquiera de sus dos formas de cuerpo: middleware sin envelope o
 *   variante `Result<T>` de `renew`): cierra la sesión y navega a `/auth/login`
 *   (E1: sin ventana de gracia, un token caducado obliga a loguearse). **Nunca**
 *   abre modal.
 * - 400 de validación: se propaga para el tratamiento inline; el servicio de
 *   alertas lo ignora.
 * - 403, 404, 500, red y desconocidos: se propagan clasificados y se envía una
 *   alerta modal global, salvo que la petición esté marcada con
 *   `SKIP_GLOBAL_ERROR_ALERT` (la pantalla ya la trata inline).
 * - Los errores de negocio HTTP 200 con `success: false` no pasan por aquí.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const apiErrorService = inject(ApiErrorService);
  const alertService = inject(AlertService);
  const authService = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: unknown) => {
      const apiError = apiErrorService.normalize(error);
      if (apiError.kind === 'unauthorized') {
        authService.logout();
        void router.navigate(['/auth/login']);
      } else if (!req.context.get(SKIP_GLOBAL_ERROR_ALERT)) {
        alertService.showError(apiError);
      }
      return throwError(() => apiError);
    }),
  );
};
