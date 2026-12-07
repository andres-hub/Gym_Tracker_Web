import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { TokenService } from '../services/token.service';

/**
 * Guard de zonas públicas (CA5): con sesión válida expulsa de login/registro/
 * recuperación y redirige a la zona autenticada por defecto (`/home`).
 */
export const noAuthGuard: CanActivateFn = () => {
  const tokenService = inject(TokenService);
  const router = inject(Router);

  return tokenService.isSessionValid() ? router.createUrlTree(['/home']) : true;
};
