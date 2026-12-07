import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ThemeService } from '../../../core/services/theme.service';
import { SettingsPreferencesComponent } from './settings-preferences.component';

const STORAGE_KEY = 'gym-tracker-theme';

/**
 * Sección «Preferencias» — ANG-019 (D6(a)).
 *
 * Usa el `ThemeService` real para comprobar `data-theme`, la persistencia y la
 * sincronía entre dos instancias (único punto de cambio desde ANG-024).
 */
describe('SettingsPreferencesComponent', () => {
  let fixture: ComponentFixture<SettingsPreferencesComponent>;
  let previousStoredTheme: string | null;

  beforeEach(async () => {
    previousStoredTheme = localStorage.getItem(STORAGE_KEY);
    localStorage.setItem(STORAGE_KEY, 'light');

    await TestBed.configureTestingModule({
      imports: [SettingsPreferencesComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SettingsPreferencesComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    if (previousStoredTheme === null) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, previousStoredTheme);
    }
    document.documentElement.removeAttribute('data-theme');
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function toggleButton(fixtureRef: ComponentFixture<unknown> = fixture): HTMLButtonElement {
    return (fixtureRef.nativeElement as HTMLElement).querySelector(
      '.theme-toggle',
    ) as HTMLButtonElement;
  }

  it('renderiza el título, la fila «Tema» y el toggle a la derecha', () => {
    const heading = host().querySelector('h2');
    const row = host().querySelector('.settings-preferences__row');
    const label = host().querySelector('.settings-preferences__label');
    const card = host().querySelector('app-card');

    expect(heading?.textContent?.trim()).toBe('Preferencias');
    expect(label?.textContent?.trim()).toBe('Tema');
    expect(card).not.toBeNull();
    expect(row?.lastElementChild?.tagName.toLowerCase()).toBe(
      'app-theme-toggle',
    );
    expect(host().querySelector('app-theme-toggle')).not.toBeNull();
  });

  it('se anuncia como región etiquetada por su h2', () => {
    const section = host().querySelector('section');
    const heading = host().querySelector('h2');

    expect(section?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(heading?.id).toBe('settings-preferences-heading');
  });

  it('el toggle conserva aria-pressed y su etiqueta accesible', () => {
    const button = toggleButton();

    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a tema oscuro');
  });

  it('alterna el tema, lo aplica en <html> y lo persiste', () => {
    const button = toggleButton();

    button.click();
    fixture.detectChanges();

    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a tema claro');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  it('se sincroniza con otra instancia de Configuración', () => {
    const shellFixture = TestBed.createComponent(SettingsPreferencesComponent);
    shellFixture.detectChanges();

    const shellButton = toggleButton(shellFixture);
    const preferenceButton = toggleButton();

    expect(shellButton.getAttribute('aria-pressed')).toBe('false');

    shellButton.click();
    shellFixture.detectChanges();
    fixture.detectChanges();

    expect(shellButton.getAttribute('aria-pressed')).toBe('true');
    expect(preferenceButton.getAttribute('aria-pressed')).toBe('true');

    preferenceButton.click();
    shellFixture.detectChanges();
    fixture.detectChanges();

    expect(shellButton.getAttribute('aria-pressed')).toBe('false');
    expect(preferenceButton.getAttribute('aria-pressed')).toBe('false');
    expect(TestBed.inject(ThemeService).currentTheme).toBe('light');
  });

  it('no depende del perfil: la sección no pide datos al backend', () => {
    // Sin `provideHttpClient`: si el componente inyectara `UserService` o
    // hiciera HTTP, la creación del componente fallaría.
    expect(host().querySelector('.settings-preferences')).not.toBeNull();
  });
});
