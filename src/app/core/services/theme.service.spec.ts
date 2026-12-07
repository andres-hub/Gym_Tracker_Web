import { TestBed } from '@angular/core/testing';

import { FAVICON_BY_THEME, ThemeService } from './theme.service';

const STORAGE_KEY = 'gym-tracker-theme';
const ICON_SELECTOR = 'link[rel="icon"]';
const DARK_ICON = 'assets/logos/favicon-logo-dark.png';
const LIGHT_ICON = 'assets/logos/favicon-logo-light.png';

/**
 * Contrato del tema — ANG-024 (D5).
 *
 * Oscuro por defecto sin preferencia guardada, preferencia guardada respetada,
 * `prefers-color-scheme` ignorado, sin persistir el valor por defecto y
 * `data-theme` aplicado en `<html>`.
 */
describe('ThemeService', () => {
  let previousStoredTheme: string | null;

  beforeEach(() => {
    previousStoredTheme = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.removeAttribute('data-theme');
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    if (previousStoredTheme === null) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, previousStoredTheme);
    }
    document.documentElement.removeAttribute('data-theme');
  });

  function create(): ThemeService {
    return TestBed.inject(ThemeService);
  }

  it('arranca en oscuro sin preferencia y sin escribir localStorage', () => {
    const service = create();

    expect(service.currentTheme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('ignora prefers-color-scheme y prioriza oscuro', () => {
    const matchMedia = spyOn(window, 'matchMedia').and.returnValue({
      matches: false,
    } as MediaQueryList);

    const service = create();

    expect(service.currentTheme).toBe('dark');
    expect(matchMedia).not.toHaveBeenCalled();
  });

  it('respeta light guardado', () => {
    localStorage.setItem(STORAGE_KEY, 'light');

    const service = create();

    expect(service.currentTheme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('respeta dark guardado', () => {
    localStorage.setItem(STORAGE_KEY, 'dark');

    const service = create();

    expect(service.currentTheme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  for (const value of ['system', '', 'DARK', 'undefined']) {
    it(`usa oscuro con el valor inválido «${value}»`, () => {
      localStorage.setItem(STORAGE_KEY, value);

      const service = create();

      expect(service.currentTheme).toBe('dark');
      expect(localStorage.getItem(STORAGE_KEY)).toBe(value);
    });
  }

  it('setTheme persiste, aplica y emite', () => {
    const service = create();
    const emitted: string[] = [];
    service.theme$.subscribe((theme) => emitted.push(theme));

    service.setTheme('light');

    expect(service.currentTheme).toBe('light');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(emitted).toEqual(['dark', 'light']);
  });

  it('toggleTheme alterna y persiste el resultado', () => {
    const service = create();

    service.toggleTheme();
    expect(service.currentTheme).toBe('light');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('light');

    service.toggleTheme();
    expect(service.currentTheme).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  /**
   * Contrato del favicon — ANG-025 (D3).
   *
   * El `<link rel="icon">` se prepara de forma controlada (como en `index.html`,
   * con la variante oscura) y se restaura al terminar.
   */
  describe('favicon por tema (ANG-025)', () => {
    let previousIcons: HTMLLinkElement[];
    let icon: HTMLLinkElement;

    beforeEach(() => {
      previousIcons = Array.from(document.querySelectorAll<HTMLLinkElement>(ICON_SELECTOR));
      previousIcons.forEach((link) => link.remove());

      icon = document.createElement('link');
      icon.rel = 'icon';
      icon.type = 'image/png';
      icon.setAttribute('href', DARK_ICON);
      document.head.appendChild(icon);
    });

    afterEach(() => {
      icon.remove();
      previousIcons.forEach((link) => document.head.appendChild(link));
    });

    it('arranca en oscuro con el icono oscuro y rutas correctas por tema', () => {
      expect(FAVICON_BY_THEME.dark).toBe(DARK_ICON);
      expect(FAVICON_BY_THEME.light).toBe(LIGHT_ICON);

      const service = create();

      expect(service.currentTheme).toBe('dark');
      expect(icon.getAttribute('href')).toBe(DARK_ICON);
    });

    it('respeta light guardado y deja el icono claro', () => {
      localStorage.setItem(STORAGE_KEY, 'light');

      const service = create();

      expect(service.currentTheme).toBe('light');
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(icon.getAttribute('href')).toBe(LIGHT_ICON);
    });

    it('setTheme actualiza el icono del nuevo tema', () => {
      const service = create();
      expect(icon.getAttribute('href')).toBe(DARK_ICON);

      service.setTheme('light');
      expect(icon.getAttribute('href')).toBe(LIGHT_ICON);
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');

      service.setTheme('dark');
      expect(icon.getAttribute('href')).toBe(DARK_ICON);
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });

    it('toggleTheme alterna tema e icono de forma coherente', () => {
      const service = create();

      service.toggleTheme();
      expect(service.currentTheme).toBe('light');
      expect(icon.getAttribute('href')).toBe(LIGHT_ICON);

      service.toggleTheme();
      expect(service.currentTheme).toBe('dark');
      expect(icon.getAttribute('href')).toBe(DARK_ICON);
    });

    it('no falla ni crea el link cuando no existe', () => {
      icon.remove();

      const service = create(); // no debe lanzar

      expect(service.currentTheme).toBe('dark');
      expect(document.querySelector(ICON_SELECTOR)).toBeNull();
    });

    it('no reescribe el href si ya coincide (idempotencia)', () => {
      const setAttribute = spyOn(icon, 'setAttribute');

      const service = create();

      expect(service.currentTheme).toBe('dark');
      expect(icon.getAttribute('href')).toBe(DARK_ICON);
      expect(setAttribute).not.toHaveBeenCalled();
    });
  });
});
