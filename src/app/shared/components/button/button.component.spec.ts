import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ButtonComponent } from './button.component';

describe('ButtonComponent', () => {
  let fixture: ComponentFixture<ButtonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ButtonComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ButtonComponent);
  });

  function nativeButton(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  }

  it('no renderiza aria-pressed cuando no se define', () => {
    fixture.detectChanges();

    expect(nativeButton().hasAttribute('aria-pressed')).toBeFalse();
  });

  it('expone aria-pressed cuando pressed está definido', () => {
    fixture.componentInstance.pressed = true;
    fixture.detectChanges();

    expect(nativeButton().getAttribute('aria-pressed')).toBe('true');

    fixture.componentInstance.pressed = false;
    fixture.detectChanges();

    expect(nativeButton().getAttribute('aria-pressed')).toBe('false');
  });

  it('no aplica la variante solo-icono por defecto', () => {
    fixture.detectChanges();

    expect(nativeButton().classList).not.toContain('app-button--icon-only');
  });

  it('aplica la variante solo-icono de 44×44 conservando loading y disabled', () => {
    fixture.componentInstance.iconOnly = true;
    fixture.detectChanges();

    const style = getComputedStyle(nativeButton());

    expect(nativeButton().classList).toContain('app-button--icon-only');
    expect(style.width).toBe('44px');
    expect(style.minHeight).toBe('44px');
    expect(style.paddingInlineStart).toBe('0px');
    expect(style.paddingInlineEnd).toBe('0px');

    fixture.componentInstance.loading = true;
    fixture.detectChanges();

    expect(nativeButton().disabled).toBeTrue();
    expect(nativeButton().getAttribute('aria-busy')).toBe('true');
  });

  it('mantiene loading y disabled sin cambios', () => {
    fixture.componentInstance.loading = true;
    fixture.detectChanges();

    expect(nativeButton().disabled).toBeTrue();
    expect(nativeButton().getAttribute('aria-busy')).toBe('true');

    fixture.componentInstance.loading = false;
    fixture.componentInstance.disabled = true;
    fixture.detectChanges();

    expect(nativeButton().disabled).toBeTrue();
    expect(nativeButton().hasAttribute('aria-busy')).toBeFalse();
  });

  it('expone nombre accesible y tooltip en el botón nativo solo cuando se definen (ANG-035)', () => {
    fixture.detectChanges();

    expect(nativeButton().hasAttribute('aria-label')).toBeFalse();
    expect(nativeButton().hasAttribute('title')).toBeFalse();

    fixture.componentInstance.ariaLabel = 'Cancelar';
    fixture.componentInstance.tooltip = 'Cancelar';
    fixture.detectChanges();

    expect(nativeButton().getAttribute('aria-label')).toBe('Cancelar');
    expect(nativeButton().getAttribute('title')).toBe('Cancelar');
  });

  it('aplica la forma circular conservando el tamaño 44×44 (ANG-035)', () => {
    fixture.componentInstance.iconOnly = true;
    fixture.componentInstance.circular = true;
    fixture.detectChanges();

    const style = getComputedStyle(nativeButton());

    expect(nativeButton().classList).toContain('app-button--icon-only');
    expect(nativeButton().classList).toContain('app-button--circular');
    expect(style.borderRadius).toBe('9999px');
    expect(style.width).toBe('44px');
    expect(style.minHeight).toBe('44px');
  });
});
