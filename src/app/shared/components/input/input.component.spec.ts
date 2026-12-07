import { ComponentFixture, TestBed } from '@angular/core/testing';

import { InputComponent } from './input.component';

describe('InputComponent', () => {
  let fixture: ComponentFixture<InputComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [InputComponent] }).compileComponents();
    fixture = TestBed.createComponent(InputComponent);
  });

  it('renderiza el icono de lupa cuando icon="search"', () => {
    fixture.componentInstance.label = 'Buscar rutina';
    fixture.componentInstance.icon = 'search';
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.app-input__icon svg')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.app-input__field--icon')).not.toBeNull();
  });

  it('no renderiza icono por defecto', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.app-input__icon')).toBeNull();
    expect(fixture.nativeElement.querySelector('.app-input__field--icon')).toBeNull();
  });

  it('renderiza un textarea accesible cuando multiline=true', () => {
    fixture.componentInstance.label = 'Descripción';
    fixture.componentInstance.multiline = true;
    fixture.componentInstance.maxlength = 500;
    fixture.detectChanges();

    const textarea = fixture.nativeElement.querySelector(
      'textarea.app-input__field--multiline',
    ) as HTMLTextAreaElement;

    expect(textarea).not.toBeNull();
    expect(textarea.getAttribute('maxlength')).toBe('500');
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    expect(fixture.nativeElement.querySelector('label')?.textContent).toContain('Descripción');
  });

  it('emite el valor del textarea en cada cambio', () => {
    fixture.componentInstance.multiline = true;
    fixture.detectChanges();

    let value = '';
    fixture.componentInstance.valueChange.subscribe((next) => (value = next));

    const textarea = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'Bloque de fuerza';
    textarea.dispatchEvent(new Event('input'));

    expect(value).toBe('Bloque de fuerza');
  });

  it('adapta color-scheme de los controles nativos al tema claro/oscuro', () => {
    fixture.componentInstance.label = 'Series';
    fixture.componentInstance.type = 'number';
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(getComputedStyle(input).colorScheme).toBe('light');

    document.documentElement.setAttribute('data-theme', 'dark');
    try {
      expect(getComputedStyle(input).colorScheme).toBe('dark');
    } finally {
      document.documentElement.removeAttribute('data-theme');
    }
  });

  it('renderiza type="date" conservando etiqueta, hint y ARIA', () => {
    fixture.componentInstance.label = 'Desde';
    fixture.componentInstance.type = 'date';
    fixture.componentInstance.name = 'from';
    fixture.componentInstance.hint = 'Día local';
    fixture.componentInstance.value = '2026-11-01';
    fixture.componentInstance.invalid = true;
    fixture.componentInstance.errorMessage =
      "La fecha 'Desde' no puede ser posterior a 'Hasta'";
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector(
      'input[type="date"]',
    ) as HTMLInputElement;
    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;
    const error = fixture.nativeElement.querySelector(
      '.app-input__error',
    ) as HTMLElement;

    expect(input).not.toBeNull();
    expect(input.value).toBe('2026-11-01');
    expect(label.textContent).toContain('Desde');
    expect(label.getAttribute('for')).toBe(input.id);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain(error.id);
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toContain('posterior');
  });

  it('enfoca el control nativo con focus()', () => {
    fixture.componentInstance.label = 'Hasta';
    fixture.componentInstance.type = 'date';
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    fixture.componentInstance.focus();

    expect(document.activeElement).toBe(input);
  });

  it('mantiene el tipo text por defecto', () => {
    fixture.componentInstance.label = 'Nombre';
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    expect(input.type).toBe('text');
  });

  it('no renderiza step por defecto (retrocompatible, ANG-035)', () => {
    fixture.componentInstance.type = 'number';
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    expect(input.hasAttribute('step')).toBeFalse();
  });

  it('aplica el step nativo cuando se define (ANG-035)', () => {
    fixture.componentInstance.type = 'number';
    fixture.componentInstance.step = 2.5;
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    expect(input.getAttribute('step')).toBe('2.5');
    expect(input.type).toBe('number');

    fixture.componentInstance.step = 15;
    fixture.detectChanges();

    expect(input.getAttribute('step')).toBe('15');
  });
});
