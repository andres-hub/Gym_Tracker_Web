import { Routes } from '@angular/router';

/**
 * Rutas de la feature de entrenamientos.
 *
 * - `''` (ANG-017) es el historial de entrenamientos; se declara **antes** de
 *   `:workoutId` y con `pathMatch: 'full'` para no capturar la sesión.
 * - `:workoutId/summary` es el resumen posterior a finalizar: mascota con los
 *   músculos afectados, ejercicios realizados por músculo y métricas. También
 *   es accesible directamente por URL.
 * - `:workoutId/details` (ANG-018) es el detalle de solo lectura con carrusel;
 *   se declara **antes** de `:workoutId` porque el sufijo `details` es estático
 *   y la sesión ocupa un solo segmento sin rutas hijas.
 * - `:workoutId` es la sesión de ANG-015 (D2a): `workoutId` en el path y
 *   `routineId` en la query; no se modifica.
 *
 * La protección la aporta el `authGuard` de `/workouts` (`app.routes.ts`). No
 * se añade `canDeactivate`: salir sin finalizar deja la sesión activa
 * (limitación documentada); no existe endpoint de cancelación.
 */
export const WORKOUTS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./workout-history/workout-history.component').then(
        (m) => m.WorkoutHistoryComponent,
      ),
  },
  {
    path: ':workoutId/summary',
    loadComponent: () =>
      import('./workout-summary/workout-summary.component').then(
        (m) => m.WorkoutSummaryComponent,
      ),
  },
  {
    path: ':workoutId/details',
    loadComponent: () =>
      import('./workout-detail/workout-detail.component').then(
        (m) => m.WorkoutDetailComponent,
      ),
  },
  {
    path: ':workoutId',
    loadComponent: () =>
      import('./workout-session/workout-session.component').then(
        (m) => m.WorkoutSessionComponent,
      ),
  },
];
