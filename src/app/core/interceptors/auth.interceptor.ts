import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { API_BASE_URL } from '../config/api-base-url.token';
import { TokenService } from '../services/token.service';

/**
 * Interceptor Bearer (CA4): añade `Authorization: Bearer <token>` a las peticiones
 * que apuntan a `apiUrl` cuando hay token disponible (único medio de autenticación
 * aceptado por los contratos).
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const tokenService = inject(TokenService);
  const apiBaseUrl = inject(API_BASE_URL);
  const token = tokenService.getToken();

  if (token !== null && req.url.startsWith(apiBaseUrl)) {
    return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
  }
  return next(req);
};
