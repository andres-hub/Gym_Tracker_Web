import { InjectionToken } from '@angular/core';

import { environment } from '../../../environments/environment';

/**
 * URL base de la API resuelta por entorno (`fileReplacements` en `angular.json`):
 * - desarrollo: `https://localhost:7203/api` (docs/api/auth.md).
 * - producción: placeholder `/api` (URL real NO DETERMINABLE en esta fase).
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiUrl,
});
