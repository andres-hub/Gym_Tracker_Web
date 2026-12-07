import { Routes } from '@angular/router';

import { authGuard } from '../../core/guards/auth.guard';
import { noAuthGuard } from '../../core/guards/no-auth.guard';

/**
 * Rutas de la zona de autenticación (cada página se carga con `loadComponent`).
 * Solo esqueleto: componentes placeholder sin lógica ni datos (ANG-002).
 */
export const AUTH_ROUTES: Routes = [
  {
    path: 'login',
    canActivate: [noAuthGuard],
    loadComponent: () => import('./login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    canActivate: [noAuthGuard],
    loadComponent: () => import('./register/register.component').then((m) => m.RegisterComponent),
  },
  {
    // Reservada sin flujo de datos (D-5): no existe contrato API de recuperación.
    path: 'forgot-password',
    canActivate: [noAuthGuard],
    loadComponent: () =>
      import('./forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent),
  },
  {
    path: 'change-password',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./change-password/change-password.component').then((m) => m.ChangePasswordComponent),
  },
  { path: '', pathMatch: 'full', redirectTo: 'login' },
];
