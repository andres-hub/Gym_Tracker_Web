import { Routes } from '@angular/router';

import { ExerciseDetailComponent } from './exercise-detail/exercise-detail.component';
import { ExercisesComponent } from './exercises.component';

/**
 * Rutas de la feature de ejercicios — ANG-026.
 *
 * `''` es el listado; `':id'` es el detalle (D1). Ambas dentro del chunk lazy
 * de la feature y protegidas por `authGuard` desde `app.routes.ts`.
 */
export const EXERCISES_ROUTES: Routes = [
  { path: '', component: ExercisesComponent },
  { path: ':id', component: ExerciseDetailComponent },
];
