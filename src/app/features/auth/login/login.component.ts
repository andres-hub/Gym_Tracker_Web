import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { first } from 'rxjs/operators';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { distributeValidationErrors } from '../../../core/errors/form-errors.helper';
import { AuthService, LoginRequest } from '../../../core/services/auth.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { InputComponent, InputIcon } from '../../../shared/components/input/input.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';

/** Campos del formulario (1:1 con las claves de `LoginRequest`, docs/api/auth.md). */
type LoginFieldName = 'email' | 'password';

/** Definición visual de un campo de login. */
interface LoginField {
  readonly name: LoginFieldName;
  readonly label: string;
  readonly type: 'email' | 'password';
  readonly autocomplete: string;
  readonly placeholder: string;
  readonly hint: string;
  readonly withToggle: boolean;
  readonly icon: InputIcon;
}

/** Estructura tipada del formulario reactivo (sin `any`). */
interface LoginForm {
  email: FormControl<string>;
  password: FormControl<string>;
}

/**
 * Pantalla de inicio de sesión (LOGIN) — ANG-005.
 *
 * Replica los patrones de `RegisterComponent`:
 * - Formulario reactivo de email/password con las reglas del `LoginValidator`
 *   (email obligatorio/válido; password obligatorio, sin mínimo de 6).
 * - Envío exclusivo mediante `AuthService.login()` → `POST /api/auth/login`
 *   (sin HTTP directo en el componente).
 * - Estados de carga y bloqueo de doble envío.
 * - 400 de validación inline; error de negocio por `AlertService.showBusiness`;
 *   401/403/404/500/red por el interceptor; éxito con navegación directa a
 *   `/home` sin modal de éxito (ANG-023, D6).
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonComponent,
    CardComponent,
    ErrorStateComponent,
    InputComponent,
    SpinnerComponent,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  /** Formulario reactivo de email/password (reglas 1:1 del contrato). */
  readonly form: FormGroup<LoginForm> = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      // El LoginValidator solo exige que la contraseña esté presente.
      validators: [Validators.required],
    }),
  });

  /** Campos de la pantalla, en el orden del formulario. */
  readonly fields: readonly LoginField[] = [
    {
      name: 'email',
      label: 'Correo electrónico',
      type: 'email',
      autocomplete: 'email',
      placeholder: 'tu@correo.com',
      hint: '',
      withToggle: false,
      icon: 'email',
    },
    {
      name: 'password',
      label: 'Contraseña',
      type: 'password',
      autocomplete: 'current-password',
      placeholder: '',
      hint: '',
      withToggle: true,
      icon: 'lock',
    },
  ];

  /** Petición en curso (un solo envío en vuelo). */
  loading = false;

  /** Login completado: bloquea envíos mientras se confirma y navega. */
  loggedIn = false;

  /** Error global inline para validación no mapeada; los HTTP globales usan el modal. */
  globalErrorMessage = '';

  /** Intento de envío: activa la señalización de errores de cliente. */
  private submitted = false;

  /** Visibilidad de la contraseña (patrón de Register). */
  private passwordVisible = false;

  /** Errores de validación del backend asociados a campos. */
  private serverErrors: Partial<Record<LoginFieldName, string>> = {};

  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly alertService = inject(AlertService);

  /** Tipo nativo del campo: la visibilidad alterna `text`/`password`. */
  inputType(field: LoginField): 'email' | 'password' | 'text' {
    if (field.type === 'password' && this.isPasswordVisible(field.name)) {
      return 'text';
    }
    return field.type;
  }

  /** ¿Está visible la contraseña? */
  isPasswordVisible(field: LoginFieldName): boolean {
    return field === 'password' && this.passwordVisible;
  }

  /** Etiqueta accesible del botón de ojo. */
  passwordToggleLabel(field: LoginFieldName): string {
    return this.isPasswordVisible(field) ? 'Ocultar contraseña' : 'Mostrar contraseña';
  }

  /** Alterna la visibilidad de la contraseña. */
  togglePasswordVisibility(field: LoginFieldName): void {
    if (field === 'password') {
      this.passwordVisible = !this.passwordVisible;
    }
  }

  /** Cambio de un campo: sincroniza el control y limpia su error del backend. */
  onFieldChange(field: LoginFieldName, value: string): void {
    this.form.controls[field].setValue(value);
    delete this.serverErrors[field];
  }

  /** ¿Señalar el error del campo?: tras enviar o por error del backend. */
  showFieldError(field: LoginFieldName): boolean {
    if (this.serverErrors[field] !== undefined) {
      return true;
    }
    if (!this.submitted) {
      return false;
    }
    return this.form.controls[field].invalid;
  }

  /** Mensaje visible del campo. */
  fieldMessage(field: LoginFieldName): string {
    const serverError = this.serverErrors[field];
    if (serverError !== undefined) {
      return serverError;
    }
    return this.showFieldError(field) ? this.clientMessage(field) : '';
  }

  /** Envío: valida en cliente y llama, como único camino, a `AuthService.login()`. */
  onSubmit(): void {
    if (this.loading || this.loggedIn) {
      return;
    }

    this.submitted = true;
    this.globalErrorMessage = '';
    this.serverErrors = {};

    if (this.form.invalid) {
      return;
    }

    const payload: LoginRequest = {
      email: this.form.controls.email.value,
      password: this.form.controls.password.value,
    };

    this.loading = true;
    this.authService
      .login(payload)
      .pipe(first())
      .subscribe({
        next: () => this.handleLoginSuccess(),
        error: (error: unknown) => this.handleLoginError(error),
      });
  }

  /** Éxito: la sesión ya está adoptada; navegación directa a `/home` sin modal. */
  private handleLoginSuccess(): void {
    this.loading = false;
    this.loggedIn = true;
    void this.router.navigate(['/home']);
  }

  /**
   * Fallos del login:
   * - 200 + `success:false` → modal de negocio (no es un error de un campo).
   * - 400 de validación → inline; lo no mapeado, aviso global inline.
   * - 401/403/404/500/red → interceptor (logout/modal); sin estado inline.
   */
  private handleLoginError(error: unknown): void {
    this.loading = false;
    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'business') {
      this.serverErrors = {};
      this.globalErrorMessage = '';
      this.alertService.showBusiness(apiError);
      return;
    }

    if (apiError.kind === 'validation') {
      if (apiError.errors.length === 0) {
        this.serverErrors = {};
        this.globalErrorMessage = apiError.message || 'Errores de validación';
        return;
      }

      const { fieldErrors, unmappedMessages } = distributeValidationErrors(
        apiError.errors,
        (message) => this.matchErrorField(message),
      );
      this.serverErrors = fieldErrors;
      this.globalErrorMessage = unmappedMessages.join(' · ');
      return;
    }

    // 401 y errores globales HTTP: el interceptor gestiona logout/modal.
    this.serverErrors = {};
    this.globalErrorMessage = '';
  }

  /** Campo al que pertenece un mensaje de validación del backend. */
  private matchErrorField(message: string): LoginFieldName | null {
    const text = message.toLowerCase();
    if (text.includes('email') || text.includes('correo')) {
      return 'email';
    }
    // «contrase» cubre también el `U+FFFD` documentado en E-08.
    if (text.includes('contrase')) {
      return 'password';
    }
    return null;
  }

  /** Mensajes de cliente alineados con el `LoginValidator`. */
  private clientMessage(field: LoginFieldName): string {
    switch (field) {
      case 'email':
        return 'El email no es válido';
      case 'password':
        return 'La contraseña es obligatoria';
    }
  }
}
