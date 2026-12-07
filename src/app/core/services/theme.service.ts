import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

/** Temas visuales soportados por el Design System (`data-theme` en `<html>`). */
export type Theme = 'light' | 'dark';

/**
 * Favicon derivado de cada tema (ANG-025, D3/D4).
 * Debe coincidir con las rutas del script anti-destello de `index.html`.
 */
export const FAVICON_BY_THEME: Readonly<Record<Theme, string>> = {
  dark: 'assets/logos/favicon-logo-dark.png',
  light: 'assets/logos/favicon-logo-light.png',
};

/**
 * Gestión del tema claro/oscuro (docs/design/design-system.md §5.4; D-6).
 *
 * - Tema inicial: `dark` si no hay preferencia guardada (ANG-024, D5).
 * - Si existe `light` o `dark` en `localStorage`, se respeta.
 * - Cambio manual: `setTheme` / `toggleTheme`.
 * - Persistencia: solo al cambiar; el valor por defecto no se escribe.
 * - Aplicación: atributo `data-theme` en `<html>`, resuelto por `src/styles/_themes.scss`,
 *   y `href` del `<link rel="icon">` sincronizado con el tema (ANG-025, D3).
 * - Anti-destello: `index.html` aplica el mismo criterio antes del primer pintado.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private static readonly storageKey = 'gym-tracker-theme';

  private readonly themeSubject: BehaviorSubject<Theme>;

  /** Tema vigente como observable (consumir con `async pipe`). */
  readonly theme$: Observable<Theme>;

  constructor() {
    this.themeSubject = new BehaviorSubject<Theme>(this.resolveInitialTheme());
    this.theme$ = this.themeSubject.asObservable();
    this.applyTheme(this.themeSubject.value);
  }

  /** Tema vigente. */
  get currentTheme(): Theme {
    return this.themeSubject.value;
  }

  /** Fija el tema indicado y lo persiste. */
  setTheme(theme: Theme): void {
    this.themeSubject.next(theme);
    localStorage.setItem(ThemeService.storageKey, theme);
    this.applyTheme(theme);
  }

  /** Alterna entre tema claro y oscuro. */
  toggleTheme(): void {
    this.setTheme(this.themeSubject.value === 'light' ? 'dark' : 'light');
  }

  /**
   * Tema persistido por el usuario; si no hay un valor válido, `dark` (D5).
   * Ignora `prefers-color-scheme`: la primera visita es oscura.
   */
  private resolveInitialTheme(): Theme {
    const stored = localStorage.getItem(ThemeService.storageKey);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
    return 'dark';
  }

  private applyTheme(theme: Theme): void {
    document.documentElement.setAttribute('data-theme', theme);
    this.applyFavicon(theme);
  }

  /**
   * Sincroniza el `<link rel="icon">` con el tema vigente.
   * No crea el elemento (se declara en `index.html`), no recarga y es idempotente.
   */
  private applyFavicon(theme: Theme): void {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      return;
    }
    const href = FAVICON_BY_THEME[theme];
    if (link.getAttribute('href') !== href) {
      link.setAttribute('href', href);
    }
  }
}
