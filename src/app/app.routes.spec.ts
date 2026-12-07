import { routes } from './app.routes';
import { authGuard } from './core/guards/auth.guard';
import { NotFoundComponent } from './features/not-found/not-found.component';
import { AppLayoutComponent } from './layouts/app-layout/app-layout.component';

/**
 * Configuración de rutas — ANG-006/ANG-007.
 *
 * La URL desconocida debe resolver el componente 404, la raíz debe redirigir a
 * Home y Home debe estar protegida por `authGuard`.
 */
describe('app.routes (ANG-006/ANG-007)', () => {
  it('mantiene la redirección de la raíz a /home antes del AppLayout', () => {
    const rootIndex = routes.findIndex(
      (route) => route.path === '' && route.pathMatch === 'full',
    );
    const layoutIndex = routes.findIndex(
      (route) => route.path === '' && route.component === AppLayoutComponent,
    );

    expect(rootIndex).toBeGreaterThanOrEqual(0);
    expect(routes[rootIndex].redirectTo).toBe('home');
    expect(layoutIndex).toBeGreaterThanOrEqual(0);
    expect(rootIndex).toBeLessThan(layoutIndex);
  });

  it('protege la ruta home con authGuard y carga perezosa', () => {
    const layout = routes.find((route) => route.component === AppLayoutComponent);
    const home = layout?.children?.find((route) => route.path === 'home');

    expect(home).toBeDefined();
    expect(home?.canActivate).toContain(authGuard);
    expect(home?.loadChildren).toBeDefined();
  });

  it('protege la ruta de entrenamientos con authGuard y carga perezosa (ANG-015)', () => {
    const layout = routes.find((route) => route.component === AppLayoutComponent);
    const workouts = layout?.children?.find((route) => route.path === 'workouts');

    expect(workouts).toBeDefined();
    expect(workouts?.canActivate).toContain(authGuard);
    expect(workouts?.loadChildren).toBeDefined();
    expect(workouts?.redirectTo).toBeUndefined();
  });

  it('resuelve la ruta comodín con NotFoundComponent', async () => {
    const wildcard = routes.find((route) => route.path === '**');

    expect(wildcard).toBeDefined();
    expect(wildcard?.redirectTo).toBeUndefined();
    expect(wildcard?.loadComponent).toBeDefined();

    const loaded = await wildcard!.loadComponent!();
    expect(loaded).toBe(NotFoundComponent);
  });

  it('deja la ruta comodín al final de la configuración', () => {
    expect(routes[routes.length - 1].path).toBe('**');
  });
});
