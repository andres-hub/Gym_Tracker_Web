import { Routes } from '@angular/router';

import { ProfileComponent } from './profile.component';

/** Rutas de la feature de perfil (chunk lazy propio). */
export const PROFILE_ROUTES: Routes = [{ path: '', component: ProfileComponent }];
