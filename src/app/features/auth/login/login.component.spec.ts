import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withDisabledInitialNavigation } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiError, BusinessError } from '../../../core/errors/api-error.model';
import { AuthService, AuthSession } from '../../../core/services/auth.service';
import { LoginComponent } from './login.component';

/**
 * Spec de la pantalla de login — ANG-005.
 *
 * Cubre el formulario y sus validadores, el envío único por `AuthService.login`,
 * el reparto de errores (400 inline, negocio y globales por modal), el éxito con
 * navegación directa a `/home` sin modal (ANG-023, D6), el bloqueo de doble
 * envío y la accesibilidad básica del formulario.
 */
describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let component: LoginComponent;
  let authService: jasmine.SpyObj<AuthService>;
  let alertService: jasmine.SpyObj<AlertService>;
  let router: Router;

  const session: AuthSession = {
    userId: 'user-1',
    email: 'usuario@example.com',
    expiresAt: '2099-01-01T00:00:00.000Z',
  };

  beforeEach(async () => {
    authService = jasmine.createSpyObj<AuthService>('AuthService', ['login']);
    alertService = jasmine.createSpyObj<AlertService>('AlertService', [
      'showBusiness',
      'showSuccess',
    ]);
    alertService.showSuccess.and.returnValue(Promise.resolve());

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: AuthService, useValue: authService },
        { provide: AlertService, useValue: alertService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  function fillForm(email: string, password: string): void {
    component.onFieldChange('email', email);
    component.onFieldChange('password', password);
    fixture.detectChanges();
  }

  it('renderiza la cabecera, exactamente dos campos y los enlaces de navegación', () => {
    const element = fixture.nativeElement as HTMLElement;
    const title = element.querySelector('h1');
    const inputs = element.querySelectorAll('app-input');
    const links = Array.from(element.querySelectorAll('a')).map((link) =>
      link.getAttribute('href'),
    );

    expect(title?.textContent).toContain('Iniciar sesión');
    expect(inputs.length).toBe(2);
    expect(links).toContain('/auth/forgot-password');
    expect(links).toContain('/auth/register');
    expect(element.querySelectorAll('h1').length).toBe(1);
  });

  it('usa exactamente los campos email y password del contrato', () => {
    expect(Object.keys(component.form.controls)).toEqual(['email', 'password']);
  });

  it('exige un email válido y una contraseña presente, sin mínimo de 6', () => {
    fillForm('usuario@example.com', 'abc');

    expect(component.form.controls.password.valid).toBeTrue();
    expect(component.form.valid).toBeTrue();

    component.onFieldChange('email', 'no-es-email');
    expect(component.form.controls.email.hasError('email')).toBeTrue();

    component.onFieldChange('email', 'usuario@example.com');
    component.onFieldChange('password', '');
    expect(component.form.controls.password.hasError('required')).toBeTrue();
  });

  it('marca los errores inline y no llama al backend con el formulario inválido', () => {
    component.onSubmit();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(authService.login).not.toHaveBeenCalled();
    expect(component.showFieldError('email')).toBeTrue();
    expect(component.showFieldError('password')).toBeTrue();
    expect(element.textContent).toContain('El email no es válido');
    expect(element.textContent).toContain('La contraseña es obligatoria');
  });

  it('envía el payload exacto mediante AuthService.login y activa el estado de carga', () => {
    authService.login.and.returnValue(new Subject<AuthSession>());
    fillForm('usuario@example.com', 'Abc12345');

    component.onSubmit();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(authService.login).toHaveBeenCalledOnceWith({
      email: 'usuario@example.com',
      password: 'Abc12345',
    });
    expect(component.loading).toBeTrue();
    expect(element.querySelector('form')?.getAttribute('aria-busy')).toBe('true');
    expect(element.querySelector('app-spinner')).toBeTruthy();
    expect((element.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('bloquea un segundo envío mientras hay una petición en curso', () => {
    authService.login.and.returnValue(new Subject<AuthSession>());
    fillForm('usuario@example.com', 'Abc12345');

    component.onSubmit();
    component.onSubmit();

    expect(authService.login).toHaveBeenCalledTimes(1);
  });

  it('en éxito navega directamente a /home sin modal de éxito', async () => {
    authService.login.and.returnValue(of(session));
    fillForm('usuario@example.com', 'Abc12345');

    component.onSubmit();
    await fixture.whenStable();

    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
    expect(component.loading).toBeFalse();
    expect(component.loggedIn).toBeTrue();
  });

  it('tras el éxito mantiene bloqueado un segundo envío', () => {
    authService.login.and.returnValue(of(session));
    fillForm('usuario@example.com', 'Abc12345');

    component.onSubmit();
    component.onSubmit();

    expect(authService.login).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('error de negocio: abre el modal y no duplica el mensaje inline', () => {
    const businessError = new BusinessError('Usuario o contraseña incorrectos');
    authService.login.and.returnValue(throwError(() => businessError));
    fillForm('usuario@example.com', 'Incorrecta');

    component.onSubmit();
    fixture.detectChanges();

    expect(alertService.showBusiness).toHaveBeenCalledOnceWith(businessError);
    expect(component.globalErrorMessage).toBe('');
    expect(component.showFieldError('email')).toBeFalse();
    expect(component.showFieldError('password')).toBeFalse();
    expect(component.loading).toBeFalse();
  });

  it('400 de validación: reparte los mensajes por campo y agrupa los no mapeados', () => {
    authService.login.and.returnValue(
      throwError(
        () =>
          new ApiError('Errores de validación', 'validation', 400, [
            'El email no es válido',
            'La contraseña es obligatoria',
            'Mensaje sin campo',
          ]),
      ),
    );
    fillForm('usuario@example.com', 'Abc12345');

    component.onSubmit();
    fixture.detectChanges();

    expect(component.fieldMessage('email')).toBe('El email no es válido');
    expect(component.fieldMessage('password')).toBe('La contraseña es obligatoria');
    expect(component.globalErrorMessage).toBe('Mensaje sin campo');
    expect(alertService.showBusiness).not.toHaveBeenCalled();
  });

  it('400 sin lista de errores: muestra el aviso global inline sin modal', () => {
    authService.login.and.returnValue(
      throwError(() => new ApiError('Errores de validación', 'validation', 400, [])),
    );
    fillForm('usuario@example.com', 'Abc12345');

    component.onSubmit();
    fixture.detectChanges();

    expect(component.globalErrorMessage).toBe('Errores de validación');
    expect(alertService.showBusiness).not.toHaveBeenCalled();
  });

  it('error global (500): no duplica el feedback inline; lo gestiona el interceptor', () => {
    authService.login.and.returnValue(
      throwError(() => new ApiError('Error interno', 'server', 500)),
    );
    fillForm('usuario@example.com', 'Abc12345');

    component.onSubmit();
    fixture.detectChanges();

    expect(component.globalErrorMessage).toBe('');
    expect(component.showFieldError('email')).toBeFalse();
    expect(component.showFieldError('password')).toBeFalse();
    expect(alertService.showBusiness).not.toHaveBeenCalled();
    expect(component.loading).toBeFalse();
  });

  it('al corregir un campo limpia el error devuelto por el backend', () => {
    authService.login.and.returnValue(
      throwError(
        () => new ApiError('Errores de validación', 'validation', 400, ['El email no es válido']),
      ),
    );
    fillForm('usuario@example.com', 'Abc12345');
    component.onSubmit();
    expect(component.fieldMessage('email')).toBe('El email no es válido');

    component.onFieldChange('email', 'corregido@example.com');
    fixture.detectChanges();

    expect(component.fieldMessage('email')).toBe('');
    expect(component.showFieldError('email')).toBeFalse();
  });

  it('el ojo alterna la visibilidad de la contraseña con etiqueta accesible', () => {
    const element = fixture.nativeElement as HTMLElement;
    const passwordControl = () => element.querySelectorAll('input')[1] as HTMLInputElement;
    const toggle = element.querySelector('.login__password-toggle') as HTMLButtonElement;

    expect(passwordControl().type).toBe('password');
    expect(toggle.getAttribute('aria-label')).toBe('Mostrar contraseña');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    toggle.click();
    fixture.detectChanges();

    expect(passwordControl().type).toBe('text');
    expect(toggle.getAttribute('aria-label')).toBe('Ocultar contraseña');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('expone autocomplete y ARIA correctos en los campos', () => {
    const element = fixture.nativeElement as HTMLElement;
    const inputs = element.querySelectorAll('input');

    expect(inputs[0].getAttribute('autocomplete')).toBe('email');
    expect(inputs[0].getAttribute('type')).toBe('email');
    expect(inputs[1].getAttribute('autocomplete')).toBe('current-password');
    expect(element.querySelector('label[for]')).toBeTruthy();
  });
});
