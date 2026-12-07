import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { Theme, ThemeService } from '../../../core/services/theme.service';
import { ThemeToggleComponent } from './theme-toggle.component';

/** Spec del conmutador de tema compartido — ANG-008. */
describe('ThemeToggleComponent', () => {
  let themeSubject: BehaviorSubject<Theme>;
  let themeService: jasmine.SpyObj<ThemeService>;
  let fixture: ComponentFixture<ThemeToggleComponent>;

  beforeEach(async () => {
    themeSubject = new BehaviorSubject<Theme>('light');
    themeService = jasmine.createSpyObj<ThemeService>(
      'ThemeService',
      ['toggleTheme'],
      { theme$: themeSubject.asObservable() },
    );
    themeService.toggleTheme.and.callFake(() => {
      themeSubject.next(themeSubject.value === 'light' ? 'dark' : 'light');
    });

    await TestBed.configureTestingModule({
      imports: [ThemeToggleComponent],
      providers: [{ provide: ThemeService, useValue: themeService }],
    }).compileComponents();

    fixture = TestBed.createComponent(ThemeToggleComponent);
    fixture.detectChanges();
  });

  it('muestra el estado inicial y la etiqueta accesible', () => {
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      '.theme-toggle',
    ) as HTMLButtonElement;

    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a tema oscuro');
  });

  it('alterna el tema y actualiza ARIA', () => {
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      '.theme-toggle',
    ) as HTMLButtonElement;

    button.click();
    fixture.detectChanges();

    expect(themeService.toggleTheme).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a tema claro');
  });
});
