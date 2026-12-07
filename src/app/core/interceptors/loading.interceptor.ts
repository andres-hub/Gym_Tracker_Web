import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { defer, finalize } from 'rxjs';

import { LoadingService } from '../services/loading.service';
import { SKIP_GLOBAL_LOADING } from './loading-context';

/**
 * Interceptor de carga global (ANG-023, D1).
 *
 * Cuenta cada petición no excluida y libera exactamente una vez cuando el
 * observable finaliza: éxito, error HTTP, error de red o cancelación. No clona
 * ni altera la petición, la respuesta ni el error; solo observa.
 *
 * Se registra como el interceptor más interno para que `finalize` se ejecute
 * antes de que `errorInterceptor` abra la alerta global.
 */
export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.context.get(SKIP_GLOBAL_LOADING)) {
    return next(req);
  }

  const loadingService = inject(LoadingService);
  const release = loadingService.begin();

  return defer(() => next(req)).pipe(finalize(release));
};
