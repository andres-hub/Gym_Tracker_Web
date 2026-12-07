import { Routes } from '@angular/router';

import { AdminComponent } from './admin.component';

/** Rutas de la feature de administración (chunk lazy propio; rol `Admin`). */
export const ADMIN_ROUTES: Routes = [{ path: '', component: AdminComponent }];
