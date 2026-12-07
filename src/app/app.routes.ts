import { Routes } from '@angular/router';

import { roleGuard } from './core/guards/role.guard';
import { authGuard } from './core/guards/auth.guard';
import { AppLayoutComponent } from './layouts/app-layout/app-layout.component';
import { AuthLayoutComponent } from './layouts/auth-layout/auth-layout.component';

/**
 * Esqueleto de rutas con lazy loading (CA2) — ANG-002.
 *
 * - `auth` (login, register, forgot-password, change-password): `loadComponent`
 *   por página dentro del chunk de la zona. `forgot-password` queda reservada
 *   sin flujo de datos (D-5).
 * - `exercises`, `routines`, `profile`, `admin`: `loadChildren` por feature
 *   (chunk separado por feature). `admin` exige el rol `Admin` (roleGuard).
 * - `''` redirige a `home` (zona autenticada por defecto).
 * - `**` renderiza la página 404 pública (ANG-006).
 *
 * Los componentes son placeholders sin lógica ni datos: las pantallas
 * funcionales corresponden a requerimientos ANG-XXX futuros.
 */
export const routes: Routes = [
  {
    path: 'auth',
    component: AuthLayoutComponent,
    children: [
      {
        path: '',
        loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
      },
    ],
  },
  // Debe ir antes de la ruta con `path: ''` + `AppLayout` para no quedar sombreada.
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  {
    path: '',
    component: AppLayoutComponent,
    children: [
      {
        path: 'home',
        canActivate: [authGuard],
        loadChildren: () => import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
      },
      {
        path: 'exercises',
        canActivate: [authGuard],
        loadChildren: () =>
          import('./features/exercises/exercises.routes').then((m) => m.EXERCISES_ROUTES),
      },
      {
        path: 'routines',
        canActivate: [authGuard],
        loadChildren: () =>
          import('./features/routines/routines.routes').then((m) => m.ROUTINES_ROUTES),
      },
      {
        // Sesión de entrenamiento — ANG-015 (D2a): workoutId en el path y
        // routineId en la query; protegida por el mismo authGuard.
        path: 'workouts',
        canActivate: [authGuard],
        loadChildren: () =>
          import('./features/workouts/workouts.routes').then((m) => m.WORKOUTS_ROUTES),
      },
      {
        path: 'profile',
        canActivate: [authGuard],
        loadChildren: () =>
          import('./features/profile/profile.routes').then((m) => m.PROFILE_ROUTES),
      },
      {
        path: 'admin',
        canActivate: [roleGuard],
        data: { roles: ['Admin'] },
        loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
      },
    ],
  },
  {
    // Página 404 pública (ANG-006): cualquier URL no reconocida.
    path: '**',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
