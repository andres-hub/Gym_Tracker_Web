import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { Theme, ThemeService } from '../../../../core/services/theme.service';
import { TopbarContextService } from '../../../../core/services/topbar-context.service';
import { HomeShellComponent } from './home-shell.component';

@Component({ standalone: true, template: '' })
class TestRouteComponent {}

/** Spec del shell global y del cierre de sesión — ANG-010. */
describe('HomeShellComponent', () => {
  let fixture: ComponentFixture<HomeShellComponent>;
  let authService: jasmine.SpyObj<AuthService>;
  let themeService: jasmine.SpyObj<ThemeService>;
  let router: Router;

  beforeEach(async () => {
    const themeSubject = new BehaviorSubject<Theme>('light');

    authService = jasmine.createSpyObj<AuthService>('AuthService', ['logout']);
    themeService = jasmine.createSpyObj<ThemeService>('ThemeService', ['toggleTheme'], {
      theme$: themeSubject.asObservable(),
    });

    await TestBed.configureTestingModule({
      imports: [HomeShellComponent],
      providers: [
        provideRouter(
          [
            { path: 'home', component: TestRouteComponent },
            { path: 'routines', component: TestRouteComponent },
            { path: 'workouts', component: TestRouteComponent },
            { path: 'workouts/:workoutId', component: TestRouteComponent },
            { path: 'profile', component: TestRouteComponent }, // ANG-029
          ],
          withDisabledInitialNavigation(),
        ),
        { provide: AuthService, useValue: authService },
        { provide: ThemeService, useValue: themeService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HomeShellComponent);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  function logoutButton(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.home-shell__logout') as HTMLButtonElement;
  }

  it('deja la topbar solo con logout, sin campana, avatar ni toggle', () => {
    const topbar = fixture.nativeElement.querySelector(
      '.home-shell__topbar',
    ) as HTMLElement;
    const children = Array.from(topbar.children);

    expect(children.length).toBe(1);
    expect(children[0]).toBe(logoutButton());
    expect(
      fixture.nativeElement.querySelector('.home-shell__icon-button'),
    ).toBeNull();
    expect(fixture.nativeElement.querySelector('.home-shell__avatar')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-theme-toggle')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.home-shell__theme'),
    ).toBeNull();
  });

  it('conserva la navegación, Configuración y el logo por tema', () => {
    const logo = fixture.nativeElement.querySelector(
      '.home-shell__logo',
    ) as HTMLImageElement;
    const settings = fixture.nativeElement.querySelector(
      '.home-shell__footer a[href="/profile"]',
    ) as HTMLAnchorElement;

    expect(logo).not.toBeNull();
    expect(logo.getAttribute('src')).toBe('/assets/logos/logo-side-light.png');
    expect(settings).not.toBeNull();
    expect(settings.textContent).toContain('Configuración');
  });

  it('renderiza un botón nativo accesible al final de la topbar', () => {
    const button = logoutButton();
    const topbar = fixture.nativeElement.querySelector('.home-shell__topbar') as HTMLElement;
    const svg = button.querySelector('svg');

    expect(button).not.toBeNull();
    expect(button.tagName).toBe('BUTTON');
    expect(button.type).toBe('button');
    expect(button.getAttribute('aria-label')).toBe('Cerrar sesión');
    expect(button.getAttribute('title')).toBe('Cerrar sesión');
    expect(topbar.lastElementChild).toBe(button);
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
  });

  it('cierra la sesión local y navega al login', () => {
    logoutButton().click();

    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/auth/login']);
  });

  it('evita dobles activaciones y navegaciones duplicadas', () => {
    const button = logoutButton();

    button.click();
    button.click();

    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('apunta «Entrenamientos» a /workouts y retira /exercises de la navegación', () => {
    const links = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.home-shell__sidebar a, .home-shell__bottom-nav a',
      ) as NodeListOf<HTMLAnchorElement>,
    );
    const workoutLinks = links.filter(
      (link) => link.getAttribute('href') === '/workouts',
    );

    expect(workoutLinks.length).toBe(2);
    expect(
      workoutLinks.every((link) => (link.textContent ?? '').includes('Entrenamientos')),
    ).toBeTrue();
    expect(
      fixture.nativeElement.querySelector('a[href="/exercises"]'),
    ).toBeNull();

    const bottomItems = Array.from(
      fixture.nativeElement.querySelectorAll('.home-shell__bottom-item'),
    ) as HTMLElement[];
    const bottomLinks = Array.from(
      fixture.nativeElement.querySelectorAll('.home-shell__bottom-nav a'),
    ) as HTMLAnchorElement[];

    expect(bottomItems.length).toBe(4);
    expect(bottomItems.every((item) => item.tagName === 'A')).toBeTrue();
    expect(bottomLinks.length).toBe(4);
    expect(bottomLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/home',
      '/routines',
      '/workouts',
      '/profile',
    ]);
    expect(bottomLinks[3].textContent).toContain('Configuración');
    expect(bottomLinks[3].querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(bottomLinks[3].querySelector('svg')?.getAttribute('focusable')).toBe(
      'false',
    );

    // ANG-029 / D1(a): el cuarto ítem ya no es un marcador deshabilitado.
    expect(
      fixture.nativeElement.querySelector(
        '.home-shell__bottom-nav [aria-disabled="true"]',
      ),
    ).toBeNull();
    expect(
      (
        fixture.nativeElement.querySelector(
          '.home-shell__bottom-nav',
        ) as HTMLElement
      ).textContent,
    ).not.toContain('Progreso');

    expect(
      fixture.nativeElement.querySelectorAll('.home-shell__nav-item--disabled')
        .length,
    ).toBe(0);
    const sidebarText = (
      fixture.nativeElement.querySelector('.home-shell__sidebar') as HTMLElement
    ).textContent;
    expect(sidebarText).not.toContain('Registro');
    expect(sidebarText).not.toContain('Progreso');
    expect(sidebarText).not.toContain('Logros');
  });

  it('marca «Configuración» como activo en /profile y retira el estado al salir', async () => {
    await router.navigateByUrl('/profile');
    fixture.detectChanges();

    const bottom = fixture.nativeElement.querySelector(
      '.home-shell__bottom-nav a[href="/profile"]',
    ) as HTMLAnchorElement;
    const sidebar = fixture.nativeElement.querySelector(
      '.home-shell__footer a[href="/profile"]',
    ) as HTMLAnchorElement;
    const home = fixture.nativeElement.querySelector(
      '.home-shell__bottom-nav a[href="/home"]',
    ) as HTMLAnchorElement;

    expect(bottom.classList).toContain('home-shell__bottom-item--active');
    expect(bottom.getAttribute('aria-current')).toBe('page');
    expect(sidebar.classList).toContain('home-shell__nav-item--active');
    expect(sidebar.getAttribute('aria-current')).toBe('page');
    expect(
      fixture.nativeElement.querySelectorAll(
        '.home-shell__bottom-nav .home-shell__bottom-item--active',
      ).length,
    ).toBe(1);
    expect(home.classList).not.toContain('home-shell__bottom-item--active');

    await router.navigateByUrl('/home');
    fixture.detectChanges();

    expect(bottom.getAttribute('aria-current')).toBeNull();
    expect(bottom.classList).not.toContain('home-shell__bottom-item--active');
  });

  it('mantiene activo «Entrenamientos» dentro de /workouts/:workoutId', async () => {
    await router.navigateByUrl('/workouts/3fa85f64-5717-4562-b3fc-2c963f66afa6');
    fixture.detectChanges();

    const sidebar = fixture.nativeElement.querySelector(
      '.home-shell__sidebar a[href="/workouts"]',
    ) as HTMLAnchorElement;
    const bottom = fixture.nativeElement.querySelector(
      '.home-shell__bottom-nav a[href="/workouts"]',
    ) as HTMLAnchorElement;

    expect(sidebar.classList).toContain('home-shell__nav-item--active');
    expect(bottom.classList).toContain('home-shell__bottom-item--active');
    expect(sidebar.getAttribute('aria-current')).toBe('page');
    expect(
      fixture.nativeElement.querySelectorAll(
        '.home-shell__nav-item--active, .home-shell__bottom-item--active',
      ).length,
    ).toBe(2);
  });

  it('sin contexto conserva solo salir y no renderiza volver ni h1 (ANG-030)', () => {
    const topbar = fixture.nativeElement.querySelector('.home-shell__topbar') as HTMLElement;

    expect(fixture.nativeElement.querySelectorAll('h1').length).toBe(0);
    expect(fixture.nativeElement.querySelector('.home-shell__context')).toBeNull();
    expect(fixture.nativeElement.querySelector('.home-shell__back')).toBeNull();
    expect(topbar.classList).not.toContain('home-shell__topbar--contextual');
    expect(Array.from(topbar.children).length).toBe(1);
    expect(topbar.lastElementChild).toBe(logoutButton());
    expect(
      fixture.nativeElement.querySelector('main')?.hasAttribute('aria-labelledby'),
    ).toBeFalse();
  });

  it('con contexto muestra el volver y un único h1 en la franja (ANG-030)', () => {
    const topbarService = TestBed.inject(TopbarContextService);
    topbarService.setContext({
      title: 'Ejercicios de la rutina',
      backLink: '/routines/edit/routine-1',
      backLabel: 'Volver al paso 1 de la edición',
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const topbar = element.querySelector('.home-shell__topbar') as HTMLElement;
    const back = element.querySelector('.home-shell__back') as HTMLAnchorElement;
    const title = element.querySelector('h1') as HTMLElement;

    expect(topbar.classList).toContain('home-shell__topbar--contextual');
    expect(Array.from(topbar.children).length).toBe(2);
    expect(topbar.lastElementChild).toBe(logoutButton());
    expect(element.querySelectorAll('h1').length).toBe(1);
    expect(title.textContent).toContain('Ejercicios de la rutina');
    expect(title.id).toBe('home-shell-title');
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(back.getAttribute('href')).toBe('/routines/edit/routine-1');
    expect(back.getAttribute('aria-label')).toBe('Volver al paso 1 de la edición');
    expect(element.querySelector('main')?.getAttribute('aria-labelledby')).toBe(
      'home-shell-title',
    );
    expect(element.querySelectorAll('.home-shell__icon-button').length).toBe(0);
  });

  it('con backAction pinta un botón de volver y ejecuta la acción', () => {
    const topbarService = TestBed.inject(TopbarContextService);
    const back = jasmine.createSpy('back');

    topbarService.setContext({
      title: 'Entrenamiento',
      backLabel: 'Volver al historial',
      backAction: back,
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector(
      '.home-shell__back',
    ) as HTMLButtonElement;

    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-label')).toBe('Volver al historial');

    button.click();

    expect(back).toHaveBeenCalledTimes(1);
  });

  it('al limpiar el contexto la franja vuelve a solo salir (ANG-030)', () => {
    const topbarService = TestBed.inject(TopbarContextService);
    const token = topbarService.setContext({
      title: 'Crear rutina',
      backLink: '/routines',
      backLabel: 'Volver a rutinas',
    });
    fixture.detectChanges();

    topbarService.clear(token);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const topbar = element.querySelector('.home-shell__topbar') as HTMLElement;

    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(element.querySelector('.home-shell__back')).toBeNull();
    expect(topbar.classList).not.toContain('home-shell__topbar--contextual');
    expect(Array.from(topbar.children).length).toBe(1);
    expect(element.querySelector('main')?.hasAttribute('aria-labelledby')).toBeFalse();
  });

  it('el logout limpia el contexto antes de navegar (ANG-030)', () => {
    const topbarService = TestBed.inject(TopbarContextService);
    topbarService.setContext({
      title: 'Editar rutina',
      backLink: '/routines',
      backLabel: 'Volver a rutinas',
    });
    fixture.detectChanges();

    logoutButton().click();

    expect(topbarService.context()).toBeNull();
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/auth/login']);
  });

  it('muestra subtítulo y acción, y oculta campana/salir cuando el contexto lo pide (D7)', () => {
    const topbarService = TestBed.inject(TopbarContextService);
    const run = jasmine.createSpy('run');

    topbarService.setContext({
      title: 'Espalda',
      subtitle: 'Ejercicio 1 de 3',
      action: {
        label: 'Terminar',
        ariaLabel: 'Terminar entrenamiento',
        disabled: false,
        run,
      },
      hideGlobalActions: true,
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const topbar = element.querySelector('.home-shell__topbar') as HTMLElement;
    const title = element.querySelector('h1') as HTMLElement;
    const subtitle = element.querySelector(
      '.home-shell__subtitle',
    ) as HTMLElement;
    const action = element.querySelector(
      '.home-shell__action button',
    ) as HTMLButtonElement;

    expect(element.querySelectorAll('h1').length).toBe(1);
    expect(title.textContent).toContain('Espalda');
    expect(subtitle.textContent).toContain('Ejercicio 1 de 3');
    expect(element.querySelector('.home-shell__back')).toBeNull();
    expect(element.querySelector('.home-shell__icon-button')).toBeNull();
    expect(element.querySelector('.home-shell__logout')).toBeNull();
    expect(action).not.toBeNull();
    expect(action.textContent).toContain('Terminar');
    expect(action.getAttribute('aria-label')).toBe('Terminar entrenamiento');
    expect(getComputedStyle(action).minHeight).toBe('44px');
    expect(Array.from(topbar.children).length).toBe(2);

    action.click();
    expect(run).toHaveBeenCalledTimes(1);

    expect(element.querySelector('main')?.getAttribute('aria-labelledby')).toBe(
      'home-shell-title',
    );
  });

  it('deshabilita la acción contextual según el contexto (D7)', () => {
    const topbarService = TestBed.inject(TopbarContextService);

    topbarService.setContext({
      title: 'Espalda',
      action: {
        label: 'Terminar',
        ariaLabel: 'Terminar entrenamiento',
        disabled: true,
        run: () => undefined,
      },
      hideGlobalActions: true,
    });
    fixture.detectChanges();

    const action = fixture.nativeElement.querySelector(
      '.home-shell__action button',
    ) as HTMLButtonElement;
    expect(action.disabled).toBeTrue();
  });

  it('actualiza subtítulo sin recrear el h1 ni mover el foco (D7)', () => {
    const topbarService = TestBed.inject(TopbarContextService);
    const action = {
      label: 'Terminar',
      ariaLabel: 'Terminar entrenamiento',
      run: () => undefined,
    };
    const token = topbarService.setContext({
      title: 'Espalda',
      subtitle: 'Ejercicio 1 de 3',
      action,
      hideGlobalActions: true,
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const title = element.querySelector('h1') as HTMLHeadingElement;
    title.focus();

    topbarService.update(token, {
      title: 'Espalda',
      subtitle: 'Ejercicio 2 de 3',
      action,
      hideGlobalActions: true,
    });
    fixture.detectChanges();

    expect(element.querySelector('h1') as HTMLHeadingElement).toBe(title);
    expect(
      (element.querySelector('.home-shell__subtitle') as HTMLElement).textContent,
    ).toContain('Ejercicio 2 de 3');
    expect(document.activeElement).toBe(title);
  });

  it('al limpiar un contexto con acciones ocultas vuelve solo salir (D7)', () => {
    const topbarService = TestBed.inject(TopbarContextService);
    const token = topbarService.setContext({
      title: 'Espalda',
      action: {
        label: 'Terminar',
        ariaLabel: 'Terminar entrenamiento',
        run: () => undefined,
      },
      hideGlobalActions: true,
    });
    fixture.detectChanges();

    topbarService.clear(token);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.home-shell__action')).toBeNull();
    expect(element.querySelector('.home-shell__icon-button')).toBeNull();
    expect(element.querySelector('.home-shell__logout')).not.toBeNull();
  });
});
