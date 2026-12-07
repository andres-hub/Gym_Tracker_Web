import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withDisabledInitialNavigation } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { Theme, ThemeService } from '../../core/services/theme.service';
import { NotFoundComponent } from './not-found.component';

/**
 * Spec de la página 404 — ANG-006.
 *
 * Cubre el contenido del mockup, la semántica, el logo según el tema y la
 * navegación del CTA mediante `RouterLink`.
 */
describe('NotFoundComponent', () => {
  let fixture: ComponentFixture<NotFoundComponent>;
  let themeSubject: BehaviorSubject<Theme>;

  beforeEach(async () => {
    themeSubject = new BehaviorSubject<Theme>('light');

    await TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: ThemeService, useValue: { theme$: themeSubject.asObservable() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('renderiza el código, el mensaje y la tarjeta informativa', () => {
    const compiled = element();
    const heading = compiled.querySelector('h1');

    expect(compiled.querySelectorAll('h1').length).toBe(1);
    expect(heading?.textContent).toContain('¡Ups! Te saliste de');
    expect(heading?.textContent).toContain('la rutina');
    expect(heading?.textContent).toContain('Error 404:');
    expect(compiled.querySelector('.not-found__code')?.textContent?.trim()).toBe('404');
    expect(compiled.querySelector('.not-found__code')?.getAttribute('aria-hidden')).toBe('true');
    expect(compiled.querySelector('.not-found__card-title')?.textContent?.trim()).toBe(
      'Esta página no existe',
    );
    expect(compiled.querySelector('.not-found__card-message')?.textContent).toContain(
      'Parece que hemos perdido esta ruta. ¡Volvamos al entrenamiento!',
    );
    expect(compiled.querySelector('.not-found__footer-text')?.textContent).toContain(
      'Gym Tracker · Sigue superando tus límites',
    );
  });

  it('monta la mascota animada en el hueco actual y no la imagen estática anterior', () => {
    const compiled = element();
    const mascot = compiled.querySelector('app-mascot-not-found') as HTMLElement;

    expect(mascot).not.toBeNull();
    expect(mascot.classList).toContain('not-found__mascot');
    expect(mascot.getAttribute('aria-hidden')).toBe('true');
    expect(compiled.querySelectorAll('app-mascot-not-found').length).toBe(1);
    expect(mascot.querySelectorAll('img').length).toBe(4);
    expect(compiled.querySelector('img.not-found__mascot')).toBeNull();
    expect(
      compiled.querySelector('img[src="/assets/mascot/mascot-not-found.png"]'),
    ).toBeNull();
  });

  it('usa el logo claro por defecto y el oscuro con tema dark', () => {
    const logo = element().querySelector('.not-found__logo') as HTMLImageElement;
    expect(logo.getAttribute('src')).toBe('/assets/logos/logo-side-light.png');

    themeSubject.next('dark');
    fixture.detectChanges();
    const darkLogo = element().querySelector('.not-found__logo') as HTMLImageElement;

    expect(darkLogo.getAttribute('src')).toBe('/assets/logos/logo-side-dark.png');
  });

  it('expone un único botón de acción con RouterLink y host fuera del tab order', () => {
    const compiled = element();
    const cta = compiled.querySelector('app-button') as HTMLElement;
    const buttons = compiled.querySelectorAll('button');

    expect(buttons.length).toBe(1);
    expect(buttons[0].textContent).toContain('Volver al inicio');
    expect(cta.getAttribute('tabindex')).toBe('-1');
    expect(cta.hasAttribute('routerlink')).toBeTrue();
  });

  it('navega a la raíz al pulsar el CTA', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    const button = element().querySelector('app-button button') as HTMLButtonElement;

    button.click();

    expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
    const urlTree = (router.navigateByUrl as jasmine.Spy).calls.mostRecent().args[0];
    expect(urlTree.toString()).toBe('/');
  });
});
