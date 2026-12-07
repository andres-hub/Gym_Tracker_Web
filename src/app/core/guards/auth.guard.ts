import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { TokenService } from '../services/token.service';

/**
 * Guard de autenticación (CA5): exige sesión válida (token vigente).
 * Sin sesión válida redirige a `/auth/login`.
 */
export const authGuard: CanActivateFn = () => {
  const tokenService = inject(TokenService);
  const router = inject(Router);

  return tokenService.isSessionValid() ? true : router.createUrlTree(['/auth/login']);
};
