import { Routes } from '@angular/router';

/** Rutas de la feature de rutinas (chunk lazy propio). */
export const ROUTINES_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./list-routines/list-routines.component').then((m) => m.ListRoutinesComponent),
  },
  {
    // La protección la aporta el `authGuard` de `/routines` (app.routes.ts).
    path: 'new',
    loadComponent: () =>
      import('./create-routine/create-routine.component').then((m) => m.CreateRoutineComponent),
  },
  {
    // Paso 2 del flujo de creación — ANG-011.
    path: 'new/:routineId/exercises',
    loadComponent: () =>
      import('./routine-exercises/routine-exercises.component').then(
        (m) => m.RoutineExercisesComponent,
      ),
  },
  {
    // Paso 2 del flujo de edición — ANG-012 (D1b). Declarada antes de
    // `edit/:routineId` para que el matching sea inequívoco.
    path: 'edit/:routineId/exercises',
    data: { routineMode: 'edit' },
    loadComponent: () =>
      import('./routine-exercises/routine-exercises.component').then(
        (m) => m.RoutineExercisesComponent,
      ),
  },
  {
    // Paso 1 del flujo de edición — ANG-012 (D1b).
    path: 'edit/:routineId',
    data: { routineMode: 'edit' },
    loadComponent: () =>
      import('./create-routine/create-routine.component').then((m) => m.CreateRoutineComponent),
  },
];
