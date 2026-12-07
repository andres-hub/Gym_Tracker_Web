import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { skipGlobalErrorAlert } from '../../core/errors/alert-context';
import { AlertService } from '../../core/errors/alert.service';
import { ApiErrorService } from '../../core/errors/api-error.service';
import {
  PROFILE_FIELD_ORDER,
  ProfileField,
  ProfileFormValue,
  UserProfile,
} from '../../core/models/user.model';
import { TopbarContextService } from '../../core/services/topbar-context.service';
import { UserService } from '../../core/services/user.service';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { CardComponent } from '../../shared/components/card/card.component';
import { ErrorStateComponent } from '../../shared/components/error-state/error-state.component';
import { InputComponent } from '../../shared/components/input/input.component';
import { SpinnerComponent } from '../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../shared/directives/scrollable-region.directive';
import { ProfileAvatarComponent } from './profile-avatar/profile-avatar.component';
import {
  ProfileBaseline,
  buildUpdateMeRequest,
  isProfileDirty,
  profileInitials,
  resolveProfileValidationField,
  toProfileBaseline,
  toProfileForm,
  validateProfile,
} from './profile.helpers';
import { SettingsPreferencesComponent } from './settings-preferences/settings-preferences.component';

type SettingsPhase = 'loading' | 'ready' | 'errorInitial' | 'notFound';

const EMPTY_FORM: ProfileFormValue = { name: '', username: '', email: '' };

/**
 * Pantalla de configuración — ANG-019 (D1(a), D2(b), D3(a), D4(a), D5(a),
 * D6(a) y D7).
 *
 * Carga una sola vez `GET /api/users/me`, copia `name`, `username` y `email` a
 * un modelo local editable y permite guardarlos con un único
 * `PUT /api/users/me`. El `PUT` **no** pinta la vista: tras un guardado
 * correcto se hace un único `GET` de refresco que aporta los valores
 * canónicos (incluido el correo realmente persistido).
 *
 * No toca la sesión (`AuthService`/`TokenService`), el shell ni el
 * `ThemeService`; las preferencias las renderiza `app-settings-preferences`.
 */
@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    RouterLink,
    ButtonComponent,
    CardComponent,
    ErrorStateComponent,
    InputComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    ProfileAvatarComponent,
    SettingsPreferencesComponent,
  ],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent implements OnInit, AfterViewInit {
  phase: SettingsPhase = 'loading';

  /** Copia local editable; nunca es el objeto de la respuesta. */
  form: ProfileFormValue = { ...EMPTY_FORM };

  /** Últimos valores confirmados por el servidor (GET inicial o refresco). */
  baseline: ProfileBaseline = { ...EMPTY_FORM };

  fieldErrors: Partial<Record<ProfileField, string>> = {};
  /** Error de negocio/validación no asociado a un campo. */
  formError = '';
  /** Mensaje real (solo errores de negocio/defensivos del GET). */
  loadErrorMessage = '';
  saving = false;
  refreshing = false;
  saved = false;
  /** Aviso neutral si el correo devuelto por el GET difiere del enviado. */
  emailNotice = '';
  /** El GET de refresco posterior al guardado falló. */
  refreshFailed = false;
  /** Región `aria-live` (éxito, aviso de correo y aviso de refresco). */
  announcement = '';

  /** Descarta respuestas viejas del GET inicial/reintento. */
  private loadGeneration = 0;
  /** Identifica el guardado (y su refresco) vigente. */
  private saveGeneration = 0;
  /** Incrementa con cada edición del formulario. */
  private formRevision = 0;
  /** Revisión enviada en el PUT vigente. */
  private submittedRevision = 0;
  /** Correo enviado, para compararlo con el que devuelve el refresco. */
  private submittedEmail = '';

  private readonly userService = inject(UserService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly alertService = inject(AlertService);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('nameField', { read: InputComponent })
  private nameField?: InputComponent;
  @ViewChild('usernameField', { read: InputComponent })
  private usernameField?: InputComponent;
  @ViewChild('emailField', { read: InputComponent })
  private emailField?: InputComponent;
  @ViewChild('formErrorBlock') private formErrorRef?: ElementRef<HTMLElement>;
  @ViewChild('saveSuccess') private saveSuccessRef?: ElementRef<HTMLElement>;

  constructor() {
    // El título vive en la franja global, igual que en rutinas y entrenamientos.
    const topbarToken = this.topbarContext.setContext({ title: 'Configuración' });
    this.destroyRef.onDestroy(() => this.topbarContext.clear(topbarToken));
  }

  ngOnInit(): void {
    this.load();
  }

  ngAfterViewInit(): void {
    this.focusTitle();
  }

  // ---------- Derivados ----------

  get dirty(): boolean {
    return isProfileDirty(this.form, this.baseline);
  }

  get busy(): boolean {
    return this.saving || this.refreshing;
  }

  get canSave(): boolean {
    return this.phase === 'ready' && this.dirty && !this.busy;
  }

  get initials(): string {
    return profileInitials(this.form.name, this.form.username);
  }

  // ---------- Carga inicial y reintento ----------

  /** Una petición por entrada o reintento; invalida cualquier respuesta previa. */
  load(): void {
    const generation = ++this.loadGeneration;

    this.phase = 'loading';
    this.loadErrorMessage = '';
    this.fieldErrors = {};
    this.formError = '';
    this.saving = false;
    this.refreshing = false;
    this.saved = false;
    this.emailNotice = '';
    this.refreshFailed = false;
    this.form = { ...EMPTY_FORM };
    this.baseline = { ...EMPTY_FORM };
    this.announcement = 'Cargando tu perfil…';
    this.cdr.markForCheck();

    this.userService
      .getMe(skipGlobalErrorAlert())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          if (generation !== this.loadGeneration) {
            return;
          }

          this.applyProfile(profile);
        },
        error: (error: unknown) => {
          if (generation !== this.loadGeneration) {
            return;
          }

          this.handleLoadError(error);
        },
      });
  }

  // ---------- Edición local ----------

  onFieldChange(field: ProfileField, value: string): void {
    if (this.phase !== 'ready') {
      return;
    }

    this.form = {
      name: field === 'name' ? value : this.form.name,
      username: field === 'username' ? value : this.form.username,
      email: field === 'email' ? value : this.form.email,
    };
    this.formRevision += 1;
    this.saved = false;
    this.emailNotice = '';
    this.formError = '';

    // Revalida solo el campo que ya mostraba error (no en cada tecla).
    if (this.fieldErrors[field] !== undefined) {
      const errors = validateProfile(this.form);
      const next = { ...this.fieldErrors };
      const message = errors[field];

      if (message === undefined) {
        delete next[field];
      } else {
        next[field] = message;
      }

      this.fieldErrors = next;
    }

    this.cdr.markForCheck();
  }

  // ---------- Guardado ----------

  onSubmit(event: Event): void {
    event.preventDefault();

    if (this.phase !== 'ready' || this.busy) {
      return;
    }

    // Sin cambios no se hace PUT (también cubre Enter repetido).
    if (!this.dirty) {
      return;
    }

    const errors = validateProfile(this.form);
    if (Object.keys(errors).length > 0) {
      this.fieldErrors = errors;
      this.formError = '';
      this.saved = false;
      this.cdr.detectChanges();
      this.focusFirstInvalidField();
      return;
    }

    this.fieldErrors = {};
    this.formError = '';
    this.saved = false;
    this.emailNotice = '';
    this.refreshFailed = false;
    this.announcement = '';
    this.saving = true;
    this.submittedRevision = this.formRevision;
    this.submittedEmail = this.form.email;
    const generation = ++this.saveGeneration;
    this.cdr.markForCheck();

    this.userService
      .updateMe(buildUpdateMeRequest(this.form))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (generation !== this.saveGeneration) {
            return;
          }

          this.handleSaveSuccess(generation);
        },
        error: (error: unknown) => {
          if (generation !== this.saveGeneration) {
            return;
          }

          this.handleSaveError(error);
        },
      });
  }

  /** Reintenta **solo** el GET de refresco; nunca repite el PUT. */
  retryRefresh(): void {
    if (this.phase !== 'ready' || this.saving || this.refreshing) {
      return;
    }

    this.refresh(this.saveGeneration);
  }

  // ---------- Internos ----------

  private applyProfile(profile: UserProfile): void {
    this.form = toProfileForm(profile);
    this.baseline = toProfileBaseline(profile);
    this.formRevision = 0;
    this.submittedRevision = 0;
    this.fieldErrors = {};
    this.formError = '';
    this.phase = 'ready';
    this.saved = false;
    this.emailNotice = '';
    this.refreshFailed = false;
    this.announcement = 'Perfil cargado.';
    this.cdr.markForCheck();
  }

  private handleLoadError(error: unknown): void {
    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'unauthorized') {
      // El interceptor cierra la sesión y navega a /auth/login.
      return;
    }

    if (apiError.kind === 'notFound') {
      // 404 de negocio: mensaje real, sin reintento ni campos.
      this.phase = 'notFound';
      this.loadErrorMessage = apiError.message || 'El usuario no existe';
    } else if (apiError.kind === 'business') {
      this.phase = 'errorInitial';
      this.loadErrorMessage = apiError.message;
    } else {
      // 500/red: una sola alerta global + reintento inline. Un `200` sin
      // `data` (defensivo) o un fallo desconocido se quedan solo inline.
      this.phase = 'errorInitial';
      this.loadErrorMessage = '';

      if (apiError.kind === 'server' || apiError.kind === 'network') {
        this.alertService.showError(apiError);
      }
    }

    // El error visible tiene `role="alert"`; no se duplica en la región live.
    this.announcement = '';
    this.cdr.markForCheck();
  }

  private handleSaveSuccess(generation: number): void {
    this.saving = false;
    this.saved = true;
    this.announcement = 'Perfil guardado.';
    this.cdr.detectChanges();
    this.saveSuccessRef?.nativeElement.focus();

    // El PUT no alimenta la vista: un único GET aporta los valores canónicos.
    this.refresh(generation);
  }

  /**
   * Un único `GET /api/users/me` de refresco. Su respuesta actualiza el
   * baseline y, si no hubo ediciones posteriores, también el formulario.
   */
  private refresh(generation: number): void {
    this.refreshing = true;
    this.refreshFailed = false;
    this.cdr.markForCheck();

    this.userService
      .getMe(skipGlobalErrorAlert())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          if (generation !== this.saveGeneration) {
            return;
          }

          this.applyRefresh(profile);
        },
        error: (error: unknown) => {
          if (generation !== this.saveGeneration) {
            return;
          }

          this.handleRefreshError(error);
        },
      });
  }

  private applyRefresh(profile: UserProfile): void {
    this.baseline = toProfileBaseline(profile);

    if (this.formRevision === this.submittedRevision) {
      this.form = toProfileForm(profile);

      if (profile.email !== this.submittedEmail) {
        this.emailNotice =
          'El correo electrónico no se actualizó; se muestra el valor del servidor.';
        this.announcement = this.emailNotice;
      } else {
        this.emailNotice = '';
        this.announcement = 'Perfil guardado.';
      }
    }

    this.refreshing = false;
    this.refreshFailed = false;
    this.cdr.markForCheck();
  }

  private handleRefreshError(error: unknown): void {
    const apiError = this.apiErrorService.normalize(error);

    this.refreshing = false;

    if (apiError.kind === 'unauthorized') {
      // El interceptor cierra la sesión y navega: no hay aviso local.
      this.cdr.markForCheck();
      return;
    }

    this.refreshFailed = true;
    this.announcement =
      'El perfil se guardó, pero no pudimos recargar los datos.';
    this.cdr.markForCheck();
  }

  private handleSaveError(error: unknown): void {
    this.saving = false;
    this.saved = false;
    this.announcement = '';

    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'unauthorized') {
      // El interceptor cierra la sesión y navega: sin mensajes locales.
      this.cdr.markForCheck();
      return;
    }

    if (
      apiError.kind === 'server' ||
      apiError.kind === 'network' ||
      apiError.kind === 'forbidden' ||
      apiError.kind === 'notFound'
    ) {
      // Canal global (interceptor): no se duplica inline.
      this.formError = '';
      this.cdr.markForCheck();
      return;
    }

    // 400 con `errors[]`, 200 con `success:false` y desconocido: inline.
    const { fieldErrors, globalMessage } =
      this.apiErrorService.resolveFormErrors(apiError, {
        resolveValidationField: resolveProfileValidationField,
      });

    this.fieldErrors = fieldErrors;
    this.formError = globalMessage;
    this.cdr.detectChanges();

    const first = PROFILE_FIELD_ORDER.find(
      (field) => fieldErrors[field] !== undefined,
    );

    if (first !== undefined) {
      this.focusField(first);
    } else if (globalMessage.length > 0) {
      this.formErrorRef?.nativeElement.focus();
    }

    this.cdr.markForCheck();
  }

  /** Enfoca el título global de la pantalla (o la propia sección si falta). */
  private focusTitle(): void {
    const shellTitle = this.document.getElementById('home-shell-title');
    if (shellTitle !== null) {
      shellTitle.focus();
      return;
    }

    this.host.nativeElement.querySelector<HTMLElement>('.profile')?.focus();
  }

  private focusFirstInvalidField(): void {
    const first = PROFILE_FIELD_ORDER.find(
      (field) => this.fieldErrors[field] !== undefined,
    );

    if (first !== undefined) {
      this.focusField(first);
    }
  }

  private focusField(field: ProfileField): void {
    const target =
      field === 'name'
        ? this.nameField
        : field === 'username'
          ? this.usernameField
          : this.emailField;

    target?.focus();
  }
}
