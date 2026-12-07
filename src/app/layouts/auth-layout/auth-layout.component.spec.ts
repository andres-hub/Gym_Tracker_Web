import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  Router,
  provideRouter,
  withDisabledInitialNavigation,
} from '@angular/router';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { Theme, ThemeService } from '../../core/services/theme.service';
import { MascotArmsCrossedComponent } from '../../shared/components/mascot-arms-crossed/mascot-arms-crossed.component';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({ standalone: true, template: '' })
class BlankComponent {}

/**
 * Spec del montaje de la mascota en el layout — ANG-020 / ANG-021 (D1/D7).
 *
 * Login monta la animación de cruce de ANG-020, registro la del pulgar de
 * ANG-021 y el resto conserva la mascota estática. Cubre también la reentrada
 * (instancia nueva), la ausencia de duplicados y que cambiar de tema no recrea
 * el componente.
 */
describe('AuthLayoutComponent — mascota ANG-020/ANG-021', () => {
  let fixture: ComponentFixture<AuthLayoutComponent>;
  let themeSubject: BehaviorSubject<Theme>;
  let router: Router;

  beforeEach(async () => {
    themeSubject = new BehaviorSubject<Theme>('dark');
    const themeService = jasmine.createSpyObj<ThemeService>(
      'ThemeService',
      ['toggleTheme', 'setTheme'],
      { theme$: themeSubject.asObservable() },
    );

    await TestBed.configureTestingModule({
      imports: [AuthLayoutComponent],
      providers: [
        provideRouter(
          [
            { path: 'auth/login', component: BlankComponent },
            { path: 'auth/register', component: BlankComponent },
            { path: 'auth/forgot-password', component: BlankComponent },
            { path: 'auth/change-password', component: BlankComponent },
          ],
          withDisabledInitialNavigation(),
        ),
        { provide: ThemeService, useValue: themeService },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  afterEach(() => {
    fixture?.destroy();
  });

  function create(): void {
    fixture = TestBed.createComponent(AuthLayoutComponent);
    fixture.detectChanges();
  }

  async function go(url: string): Promise<void> {
    await router.navigateByUrl(url);
    fixture.detectChanges();
  }

  function armsCrossed(): HTMLElement | null {
    return fixture.nativeElement.querySelector('app-mascot-arms-crossed');
  }

  function twoPose(): HTMLElement | null {
    return fixture.nativeElement.querySelector('app-mascot-two-pose');
  }

  function staticMascot(): HTMLImageElement | null {
    return fixture.nativeElement.querySelector('img.auth-layout__mascot');
  }

  function animatedInstance(): MascotArmsCrossedComponent | null {
    return (
      fixture.debugElement.query(By.directive(MascotArmsCrossedComponent))
        ?.componentInstance ?? null
    );
  }

  function upLayer(element: HTMLElement): HTMLImageElement {
    return element.querySelectorAll('img')[1];
  }

  it('no renderiza el conmutador de tema (ANG-024 D4)', async () => {
    create();
    await go('/auth/login');

    expect(
      fixture.nativeElement.querySelector('app-theme-toggle'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.auth-layout__theme'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.auth-layout__logo'),
    ).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector('.auth-layout__bullets'),
    ).not.toBeNull();
  });

  it('monta el cruce en login, el pulgar en registro y la estática en el resto', async () => {
    create();
    await go('/auth/login');

    expect(armsCrossed()).not.toBeNull();
    expect(twoPose()).toBeNull();
    expect(staticMascot()).toBeNull();

    await go('/auth/register');
    expect(armsCrossed()).toBeNull();
    expect(twoPose()).not.toBeNull();
    expect(staticMascot()).toBeNull();

    for (const url of ['/auth/forgot-password', '/auth/change-password']) {
      await go(url);
      expect(armsCrossed()).toBeNull();
      expect(twoPose()).toBeNull();
      expect(staticMascot()?.getAttribute('src')).toBe(
        '/assets/mascot/mascot-standing.png',
      );
    }

    await go('/auth/login');
    expect(armsCrossed()).not.toBeNull();
    expect(twoPose()).toBeNull();
    expect(staticMascot()).toBeNull();
  });

  it('usa el par y los tiempos de ANG-020 en login', async () => {
    create();
    await go('/auth/login');

    const element = armsCrossed() as HTMLElement;
    const instance = animatedInstance();

    expect(instance).not.toBeNull();
    expect(instance!.downSrc).toBe('/assets/mascot/mascot-front-down.png');
    expect(instance!.upSrc).toBe(
      '/assets/mascot/mascot-front-arms-crossed.png',
    );
    expect(instance!.delay).toBe('1.54s');
    expect(instance!.duration).toBe('0.91s');

    const layers = element.querySelectorAll('img');
    expect(layers[0].getAttribute('src')).toBe(
      '/assets/mascot/mascot-front-down.png',
    );
    expect(layers[1].getAttribute('src')).toBe(
      '/assets/mascot/mascot-front-arms-crossed.png',
    );
  });

  it('usa el par del pulgar y los tiempos de ANG-021 en registro', async () => {
    create();
    await go('/auth/register');

    const element = twoPose() as HTMLElement;
    const instance = animatedInstance();

    expect(instance).not.toBeNull();
    expect(instance!.downSrc).toBe('/assets/mascot/mascot-front-down.png');
    expect(instance!.upSrc).toBe(
      '/assets/mascot/mascot-front-thumbs-up.png',
    );
    expect(instance!.delay).toBe('0.84s');
    expect(instance!.duration).toBe('0.72s');

    const layers = element.querySelectorAll('img');
    expect(layers.length).toBe(2);
    expect(layers[0].getAttribute('src')).toBe(
      '/assets/mascot/mascot-front-down.png',
    );
    expect(layers[1].getAttribute('src')).toBe(
      '/assets/mascot/mascot-front-thumbs-up.png',
    );
    expect(getComputedStyle(layers[0]).animationDelay).toBe('0.84s');
    expect(getComputedStyle(layers[1]).animationDelay).toBe('0.84s');
    expect(getComputedStyle(layers[0]).animationDuration).toBe('0.72s');
    expect(getComputedStyle(layers[1]).animationDuration).toBe('0.72s');
  });

  it('no duplica la mascota ni los bullets en ninguna ruta', async () => {
    create();

    for (const url of [
      '/auth/login',
      '/auth/register',
      '/auth/forgot-password',
      '/auth/change-password',
    ]) {
      await go(url);

      const mascots =
        fixture.nativeElement.querySelectorAll(
          'app-mascot-arms-crossed, app-mascot-two-pose, img.auth-layout__mascot',
        );
      const bullets = fixture.nativeElement.querySelectorAll(
        '.auth-layout__bullets',
      );
      const items = fixture.nativeElement.querySelectorAll(
        '.auth-layout__bullet',
      );

      expect(mascots.length).toBe(1);
      expect(bullets.length).toBe(1);
      expect(items.length).toBe(3);
    }
  });

  it('al salir y volver a registro crea una instancia nueva y repite el estado', async () => {
    create();
    await go('/auth/register');

    const firstElement = twoPose();
    const firstInstance = animatedInstance();
    expect(firstInstance).not.toBeNull();

    upLayer(firstElement as HTMLElement).dispatchEvent(
      new AnimationEvent('animationend', { animationName: 'fundido' }),
    );
    fixture.detectChanges();
    expect(firstInstance!.settled).toBeTrue();

    await go('/auth/login');
    expect(twoPose()).toBeNull();
    expect(firstElement).not.toBeNull();

    await go('/auth/register');
    const secondElement = twoPose();
    const secondInstance = animatedInstance();

    expect(secondElement).not.toBeNull();
    expect(secondElement).not.toBe(firstElement);
    expect(secondInstance).not.toBe(firstInstance);
    expect(secondInstance?.settled).toBeFalse();
  });

  it('cambiar de tema no recrea la mascota ni reinicia su estado', async () => {
    create();
    await go('/auth/register');

    const element = twoPose();
    const instance = animatedInstance();
    expect(instance).not.toBeNull();

    const layout = fixture.nativeElement.querySelector('.auth-layout') as HTMLElement;
    expect(layout.classList).toContain('auth-layout--dark');

    themeSubject.next('light');
    fixture.detectChanges();

    expect(layout.classList).not.toContain('auth-layout--dark');
    expect(twoPose()).toBe(element);
    expect(animatedInstance()).toBe(instance);

    // El estado de la instancia no se reinicia con el cambio de tema.
    upLayer(element as HTMLElement).dispatchEvent(
      new AnimationEvent('animationend', { animationName: 'fundido' }),
    );
    fixture.detectChanges();
    expect(instance!.settled).toBeTrue();

    themeSubject.next('dark');
    fixture.detectChanges();

    expect(animatedInstance()).toBe(instance);
    expect(instance!.settled).toBeTrue();
    expect(
      (twoPose() as HTMLElement).querySelector('.mascot-arms-crossed')?.classList,
    ).toContain('mascot-arms-crossed--settled');
  });
});

/**
 * Navegación directa: el primer render ya parte de la URL actual (`startWith`)
 * y no muestra un fotograma con la mascota estática en login ni en registro.
 */
describe('AuthLayoutComponent — URL directa', () => {
  async function setup(url: string): Promise<ComponentFixture<AuthLayoutComponent>> {
    const themeService = jasmine.createSpyObj<ThemeService>(
      'ThemeService',
      ['toggleTheme', 'setTheme'],
      { theme$: of('dark') },
    );
    const events = new Subject<unknown>();
    const routerStub = {
      url,
      events: events.asObservable(),
      setUpLocationChangeListener: (): void => undefined,
    };

    await TestBed.configureTestingModule({
      imports: [AuthLayoutComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: Router, useValue: routerStub },
        { provide: ThemeService, useValue: themeService },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AuthLayoutComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('renderiza el cruce en el primer frame con /auth/login', async () => {
    const fixture = await setup('/auth/login');

    expect(fixture.nativeElement.querySelector('app-mascot-arms-crossed')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-mascot-two-pose')).toBeNull();
    expect(fixture.nativeElement.querySelector('img.auth-layout__mascot')).toBeNull();

    fixture.destroy();
  });

  it('renderiza el pulgar en el primer frame con /auth/register', async () => {
    const fixture = await setup('/auth/register');

    const element = fixture.nativeElement.querySelector(
      'app-mascot-two-pose',
    ) as HTMLElement | null;

    expect(element).not.toBeNull();
    expect(
      element!.querySelectorAll('img')[1].getAttribute('src'),
    ).toBe('/assets/mascot/mascot-front-thumbs-up.png');
    expect(fixture.nativeElement.querySelector('app-mascot-arms-crossed')).toBeNull();
    expect(fixture.nativeElement.querySelector('img.auth-layout__mascot')).toBeNull();

    fixture.destroy();
  });

  it('renderiza la estática en el primer frame con /auth/forgot-password', async () => {
    const fixture = await setup('/auth/forgot-password');

    expect(fixture.nativeElement.querySelector('app-mascot-arms-crossed')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-mascot-two-pose')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('img.auth-layout__mascot'),
    ).not.toBeNull();

    fixture.destroy();
  });
});
