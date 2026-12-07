import { Component, inject } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { first } from 'rxjs/operators';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { AuthService, RegisterRequest } from '../../../core/services/auth.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { InputComponent, InputIcon } from '../../../shared/components/input/input.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';

/** Campos del formulario (1:1 con las claves de `RegisterRequest`, docs/api/auth.md). */
type RegisterFieldName = 'username' | 'email' | 'password' | 'confirmPassword';

/** Definición visual de un campo: etiqueta, tipo, apoyo e icono (mockup y D1). */
interface RegisterField {
  readonly name: RegisterFieldName;
  readonly label: string;
  readonly type: 'text' | 'email' | 'password';
  readonly autocomplete: string;
  readonly placeholder: string;
  readonly hint: string;
  readonly withToggle: boolean;
  /** Icono leading opcional del campo (DS §7.2; SVG en línea autorizado). */
  readonly icon: InputIcon;
}

/** Estructura tipada del formulario reactivo (sin `any`). */
interface RegisterForm {
  username: FormControl<string>;
  email: FormControl<string>;
  password: FormControl<string>;
  confirmPassword: FormControl<string>;
}

/**
 * Pantalla de registro (REGISTER) — ANG-003.
 *
 * - Formulario reactivo de 4 campos con las reglas del `RegisterUserValidator`
 *   (obligatorios, username 3–50, email válido, password ≥ 6 y coincidencia;
 *   D1: validar al enviar y revalidar al corregir).
 * - Envío exclusivo mediante `AuthService.register()` → `POST /api/auth/register`
 *   (sin HTTP directo en el componente; CA2).
 * - Estados: carga (E8); éxito con alerta modal global y navegación a
 *   `/home` al confirmar (D2/ANG-004). Los errores de validación y negocio
 *   se muestran inline (`app-input`/`app-error-state`); los errores globales
 *   403/404/500/red usan la alerta modal global (sin duplicar feedback).
 * - Acabado visual (2.ª corrección): iconos leading SVG en línea hechos a mano
 *   (usuario/sobre/candado) pasados al slot opcional `icon` de `app-input` —
 *   **excepción autorizada por el usuario** a la regla «sin iconos propios»
 *   de ANG-002; no se instala nada y **D-03/Lucide sigue pendiente**.
 * - 4.ª corrección visual: el ojo de visibilidad de contraseña es un SVG en
 *   línea proyectado **dentro** de `app-input` (slot `[appInputAction]`), a la
 *   derecha del campo; sin texto visible.
 * - Refactorización técnica: la plantilla vive en `register.component.html` y
 *   este archivo solo contiene la lógica del componente. La clasificación,
 *   normalización y mensajes de error se delegan en `ApiErrorService`; aquí
 *   solo quedan el mapeo de mensajes a los campos de este formulario y la UI.
 */
@Component({
  selector: 'app-register',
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
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  /** Formulario reactivo de 4 campos (reglas 1:1 del contrato, D1). */
  readonly form: FormGroup<RegisterForm> = new FormGroup(
    {
      username: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(3), Validators.maxLength(50)],
      }),
      email: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.email],
      }),
      password: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(6)],
      }),
      confirmPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
    },
    { validators: RegisterComponent.matchingPasswords },
  );

  /** Campos de la pantalla, en el orden del formulario. */
  readonly fields: readonly RegisterField[] = [
    {
      name: 'username',
      label: 'Usuario',
      type: 'text',
      autocomplete: 'username',
      placeholder: 'carlosandres',
      hint: '',
      withToggle: false,
      icon: 'user',
    },
    {
      name: 'email',
      label: 'Correo electrónico',
      type: 'email',
      autocomplete: 'email',
      placeholder: 'usuario@ejemplo.com',
      hint: '',
      withToggle: false,
      icon: 'email',
    },
    {
      name: 'password',
      label: 'Contraseña',
      type: 'password',
      autocomplete: 'new-password',
      placeholder: '',
      hint: 'Mínimo 6 caracteres',
      withToggle: true,
      icon: 'lock',
    },
    {
      name: 'confirmPassword',
      label: 'Confirmar contraseña',
      type: 'password',
      autocomplete: 'new-password',
      placeholder: '',
      hint: 'Repite tu contraseña',
      withToggle: true,
      icon: 'lock',
    },
  ];

  /** Petición en curso (E8: un solo envío en vuelo). */
  loading = false;

  /** Registro completado: bloquea envíos mientras se confirma y navega (D2). */
  registered = false;

  /** Error global inline para validación no mapeada (D6); los errores HTTP globales usan el modal. */
  globalErrorMessage = '';

  /** Intento de envío: activa la señalización de errores de cliente (D1). */
  private submitted = false;

  /** Visibilidad de las contraseñas (D3: botón de ojo, sin texto visible). */
  private readonly passwordVisible: Record<'password' | 'confirmPassword', boolean> = {
    password: false,
    confirmPassword: false,
  };

  /** Mensajes de error devueltos por el backend, asociados a su campo (D4). */
  private serverErrors: Partial<Record<RegisterFieldName, string>> = {};

  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly alertService = inject(AlertService);

  /** `confirmPassword` debe coincidir con `password` (regla del contrato). */
  private static matchingPasswords(group: AbstractControl): ValidationErrors | null {
    const password = group.get('password');
    const confirmPassword = group.get('confirmPassword');
    if (password === null || confirmPassword === null) {
      return null;
    }
    return password.value === confirmPassword.value ? null : { passwordMismatch: true };
  }

  /** Tipo nativo del campo: la visibilidad alterna `text`/`password` (D3). */
  inputType(field: RegisterField): 'text' | 'email' | 'password' {
    if (field.type === 'password' && this.isPasswordVisible(field.name)) {
      return 'text';
    }
    return field.type;
  }

  /** ¿Está visible la contraseña del campo indicado? */
  isPasswordVisible(field: RegisterFieldName): boolean {
    return field === 'password' || field === 'confirmPassword' ? this.passwordVisible[field] : false;
  }

  /** Etiqueta accesible del botón de ojo (D3: sin texto visible). */
  passwordToggleLabel(field: RegisterFieldName): string {
    return this.isPasswordVisible(field) ? 'Ocultar contraseña' : 'Mostrar contraseña';
  }

  /** Alterna la visibilidad de la contraseña del campo indicado (D3). */
  togglePasswordVisibility(field: RegisterFieldName): void {
    if (field === 'password' || field === 'confirmPassword') {
      this.passwordVisible[field] = !this.passwordVisible[field];
    }
  }

  /** Cambio de un campo: sincroniza el control y limpia su error del backend (D1). */
  onFieldChange(field: RegisterFieldName, value: string): void {
    this.form.controls[field].setValue(value);
    delete this.serverErrors[field];
  }

  /** ¿Señalar el error del campo?: tras enviar (D1) o por error del backend (D4). */
  showFieldError(field: RegisterFieldName): boolean {
    if (this.serverErrors[field] !== undefined) {
      return true;
    }
    if (!this.submitted) {
      return false;
    }
    return this.form.controls[field].invalid || this.hasPasswordMismatch(field);
  }

  /** Mensaje visible del campo (mensajes reales del contrato, D1/D4). */
  fieldMessage(field: RegisterFieldName): string {
    const serverError = this.serverErrors[field];
    if (serverError !== undefined) {
      return serverError;
    }
    return this.showFieldError(field) ? this.clientMessage(field) : '';
  }

  /**
   * Envío (CA2): valida en cliente (D1) y llama, como único camino, a
   * `AuthService.register()` con el payload exacto del contrato.
   */
  onSubmit(): void {
    if (this.loading || this.registered) {
      return;
    }
    this.submitted = true;
    this.globalErrorMessage = '';
    this.serverErrors = {};

    // Envío bloqueado y errores señalizados cuando alguna regla falla (CA1).
    if (this.form.invalid) {
      return;
    }

    const payload: RegisterRequest = {
      email: this.form.controls.email.value,
      password: this.form.controls.password.value,
      confirmPassword: this.form.controls.confirmPassword.value,
      username: this.form.controls.username.value,
    };

    this.loading = true;
    this.authService
      .register(payload)
      .pipe(first())
      .subscribe({
        next: () => this.handleRegisterSuccess(),
        error: (error: unknown) => this.handleRegisterError(error),
      });
  }

  /**
   * Éxito (200 `Result<T>`): alerta global de éxito y navegación a `/home`
   * cuando el usuario confirma (D2/ANG-004).
   */
  private handleRegisterSuccess(): void {
    this.loading = false;
    this.registered = true;
    void this.alertService
      .showSuccess(
        'Tu cuenta se creó correctamente. ¡Bienvenido a Gym Tracker!',
        'Registro completado',
      )
      .then(() => this.router.navigate(['/home']));
  }

  /**
   * Fallos del contrato (5 tipos de E3–E7): la clasificación y normalización
   * las resuelve `ApiErrorService`. Register conserva las decisiones propias
   * del formulario:
   *
   * - 200 + `success:false` → campo Email (D4).
   * - 400 de validación → campos inline; lo no mapeado, aviso global inline.
   * - 401 → el interceptor cierra sesión y redirige (sin feedback duplicado).
   * - 403/404/500/red/desconocido → el interceptor abre la alerta modal global;
   *   Register no pinta además el estado inline.
   */
  private handleRegisterError(error: unknown): void {
    this.loading = false;
    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'business') {
      this.serverErrors = { email: apiError.message };
      this.globalErrorMessage = '';
      return;
    }

    if (apiError.kind === 'validation') {
      const { fieldErrors, globalMessage } = this.apiErrorService.resolveFormErrors(apiError, {
        businessField: 'email',
        resolveValidationField: (message) => this.matchErrorField(message),
      });
      this.serverErrors = fieldErrors;
      this.globalErrorMessage = globalMessage;
      return;
    }

    // 401 y errores globales HTTP: el interceptor gestiona logout/modal.
    this.serverErrors = {};
    this.globalErrorMessage = '';
  }

  /** Campo al que pertenece un mensaje del backend (reglas del contrato). */
  private matchErrorField(message: string): RegisterFieldName | null {
    const text = message.toLowerCase();
    if (text.includes('coinciden')) {
      return 'confirmPassword';
    }
    if (text.includes('email') || text.includes('correo')) {
      return 'email';
    }
    // «contrase» cubre también el `U+FFFD` documentado en E-08.
    if (text.includes('contrase')) {
      return 'password';
    }
    if (text.includes('usuario')) {
      return 'username';
    }
    return null;
  }

  /** Coincidencia de contraseñas como error del grupo (revalida en vivo). */
  private hasPasswordMismatch(field: RegisterFieldName): boolean {
    return field === 'confirmPassword' && this.form.hasError('passwordMismatch');
  }

  /** Mensajes de cliente replicados del `RegisterUserValidator` (D1). */
  private clientMessage(field: RegisterFieldName): string {
    switch (field) {
      case 'username':
        return this.form.controls.username.hasError('required')
          ? 'El nombre de usuario es obligatorio'
          : 'El nombre de usuario debe tener entre 3 y 50 caracteres';
      case 'email':
        return 'El email no es válido';
      case 'password':
        return 'La contraseña debe tener al menos 6 caracteres';
      case 'confirmPassword':
        return 'Las contraseñas no coinciden';
    }
  }
}
