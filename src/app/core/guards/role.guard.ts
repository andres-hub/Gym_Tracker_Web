import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';

import { TokenService } from '../services/token.service';

/**
 * Guard de autorización por rol (CA5): compara el claim `ClaimTypes.Role` del JWT
 * (`User` / `Admin`) con los roles declarados en `data['roles']` de la ruta.
 * Sin el rol requerido redirige a la zona autenticada por defecto (`/home`).
 *
 * Justificado por los endpoints Admin de los contratos (`GET /api/users`,
 * `PUT /api/users/{id}/status`, `GET|DELETE /api/error-logs/{id}`).
 */
export const roleGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const tokenService = inject(TokenService);
  const router = inject(Router);

  const requiredRoles = readRoles(route.data['roles']);
  const role = tokenService.getClaims()?.role ?? null;

  return role !== null && requiredRoles.includes(role)
    ? true
    : router.createUrlTree(['/home']);
};

/** Roles de la ruta (`data['roles']`); lista vacía si la declaración no es válida. */
function readRoles(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}
