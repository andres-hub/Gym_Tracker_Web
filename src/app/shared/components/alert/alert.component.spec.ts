import { TestBed } from '@angular/core/testing';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiError } from '../../../core/errors/api-error.model';
import { AlertComponent } from './alert.component';

describe('AlertComponent', () => {
  let service: AlertService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AlertComponent],
    }).compileComponents();
    service = TestBed.inject(AlertService);
  });

  it('no renderiza modal sin alerta', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.app-modal__overlay')).toBeNull();
  });

  it('muestra error con título, mensaje, código de soporte y cierra con Entendido', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    service.showError(new ApiError('Error interno', 'server', 500, [], 'abc-123'));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.app-alert--error')).toBeTruthy();
    expect(element.querySelector('.app-alert__title')?.textContent).toContain(
      'Error del servidor',
    );
    expect(element.querySelector('.app-alert__message')?.textContent).toContain('Error interno');
    expect(element.querySelector('.app-alert__support')?.textContent).toContain('abc-123');

    element.querySelector('button')?.click();
    fixture.detectChanges();

    expect(element.querySelector('.app-modal__overlay')).toBeNull();
  });

  it('muestra éxito sin código de soporte y cierra con Entendido', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    service.showSuccess('Tu cuenta se creó correctamente', 'Registro completado');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.app-alert--success')).toBeTruthy();
    expect(element.querySelector('.app-alert__title')?.textContent).toContain(
      'Registro completado',
    );
    expect(element.querySelector('.app-alert__message')?.textContent).toContain(
      'Tu cuenta se creó correctamente',
    );
    expect(element.querySelector('.app-alert__support')).toBeNull();

    element.querySelector('button')?.click();
    fixture.detectChanges();

    expect(element.querySelector('.app-modal__overlay')).toBeNull();
  });
});
