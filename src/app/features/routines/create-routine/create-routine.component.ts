import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { first } from 'rxjs/operators';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { distributeValidationErrors } from '../../../core/errors/form-errors.helper';
import {
  CreateRoutineRequest,
  ROUTINE_DAYS,
  Routine,
  RoutineDay,
  RoutineEditNavigationState,
  RoutineEditSummaryState,
  RoutineFrequencyType,
  RoutineSummaryState,
  UpdateRoutineRequest,
} from '../../../core/models/routine.model';
import { RoutineService } from '../../../core/services/routine.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { InputComponent } from '../../../shared/components/input/input.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import { RoutineStepperComponent } from '../routine-stepper/routine-stepper.component';

/**
 * Opción visual de programación: `none` se traduce a `frequencyType` nulo.
 * En edición admite `3` (Occasional, D5a); la creación solo renderiza
 * `none`, `1` y `2`.
 */
type FrequencyOption = 'none' | RoutineFrequencyType;

/** Campos con posible error del backend. */
type RoutineField = 'name' | 'description' | 'frequencyType' | 'days' | 'intervalDays';

/** Estructura tipada del formulario. */
interface RoutineForm {
  name: FormControl<string>;
  description: FormControl<string>;
  frequencyType: FormControl<FrequencyOption>;
  days: FormControl<readonly RoutineDay[]>;
  intervalDays: FormControl<string>;
}

/** El nombre no puede contener solo espacios. */
const notOnlyWhitespace: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value;
  return typeof value === 'string' && value.trim().length === 0 ? { whitespace: true } : null;
};

/** Al menos un día cuando se elige programación por días. */
const atLeastOneDay: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value;
  return Array.isArray(value) && value.length === 0 ? { noDays: true } : null;
};

/** Intervalo entero mayor o igual a 2. */
const intervalAtLeastTwo: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = control.value;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  if (!/^\d+$/.test(value.trim())) {
    return { interval: true };
  }
  return Number(value) >= 2 ? null : { interval: true };
};

/** Tipos de frecuencia válidos en el formulario. */
function isFrequencyOption(value: unknown): value is FrequencyOption {
  return value === 'none' || value === 1 || value === 2 || value === 3;
}

/**
 * Pantalla de creación y edición de rutinas — ANG-008 / ANG-012.
 *
 * Formulario reactivo de nombre + programación opcional. En creación consume
 * `RoutineService.createRoutine()` (`POST /api/routines`); en edición detecta
 * el `:routineId` de la ruta, precarga la rutina (estado de navegación o
 * búsqueda en el listado) y actualiza con `RoutineService.updateRoutine()`
 * (`PUT /api/routines/{routineId}`). Las pantallas y el formulario no se
 * duplican: el modo se deriva de la ruta.
 */
@Component({
  selector: 'app-create-routine',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonComponent,
    CardComponent,
    ErrorStateComponent,
    InputComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    RoutineStepperComponent,
  ],
  templateUrl: './create-routine.component.html',
  styleUrl: './create-routine.component.scss',
})
export class CreateRoutineComponent implements OnInit {
  readonly routineDays = ROUTINE_DAYS;

  /** Identificador de la ruta de edición; vacío en creación. */
  readonly routineId = inject(ActivatedRoute).snapshot.paramMap.get('routineId') ?? '';
  readonly isEditMode = this.routineId.length > 0;

  readonly form: FormGroup<RoutineForm> = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100), notOnlyWhitespace],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    frequencyType: new FormControl<FrequencyOption>('none', { nonNullable: true }),
    days: new FormControl<readonly RoutineDay[]>([], { nonNullable: true }),
    intervalDays: new FormControl('', { nonNullable: true }),
  });

  loading = false;
  saved = false;
  preloading = false;
  loadError = false;
  globalErrorMessage = '';

  private submitted = false;
  private serverErrors: Partial<Record<RoutineField, string>> = {};

  private readonly router = inject(Router);
  private readonly routineService = inject(RoutineService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly alertService = inject(AlertService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly topbarContext = inject(TopbarContextService);

  constructor() {
    this.form.controls.frequencyType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.applyFrequencyValidators(value));
  }

  ngOnInit(): void {
    // ANG-030 (T-ANG030-03): el título y el volver viven en la franja global.
    const token = this.topbarContext.setContext({
      title: this.isEditMode ? 'Editar rutina' : 'Crear rutina',
      backLink: '/routines',
      backLabel: 'Volver a rutinas',
    });
    this.destroyRef.onDestroy(() => this.topbarContext.clear(token));

    if (this.isEditMode) {
      this.preloadRoutine();
    }
  }

  /** Opción de programación actual (para las clases de selección). */
  get frequency(): FrequencyOption {
    return this.form.controls.frequencyType.value;
  }

  /** Longitud actual del nombre para el contador. */
  get nameLength(): number {
    return this.form.controls.name.value.length;
  }

  /** Longitud actual de la descripción para el contador (solo edición). */
  get descriptionLength(): number {
    return this.form.controls.description.value.length;
  }

  /**
   * Destino del paso 2 para avanzar sin volver a guardar (D7(a)): solo en
   * edición, donde la rutina ya existe. En creación no hay ruta válida.
   */
  get exercisesStepLink(): string | null {
    return this.isEditMode ? `/routines/edit/${this.routineId}/exercises` : null;
  }

  /** ¿El formulario está bloqueado por precarga, error de carga o envío? */
  get formDisabled(): boolean {
    return this.loading || this.saved || this.preloading || this.loadError;
  }

  /** Reintenta la precarga de la rutina en modo edición. */
  preloadRoutine(): void {
    if (!this.isEditMode || this.preloading) {
      return;
    }

    this.preloading = true;
    this.loadError = false;
    this.globalErrorMessage = '';
    this.form.disable({ emitEvent: false });

    const fromState = this.readNavigationState();
    if (fromState !== null) {
      this.applyRoutine(fromState);
      return;
    }

    this.routineService
      .findMyRoutineById(this.routineId)
      .pipe(first(), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (routine) => {
          if (routine === null) {
            this.handleLoadFailure();
            return;
          }
          this.applyRoutine(routine);
        },
        error: () => this.handleLoadFailure(),
      });
  }

  /** Cambio de un campo de texto: sincroniza y limpia el error del backend. */
  onFieldChange(field: 'name' | 'intervalDays', value: string): void {
    this.form.controls[field].setValue(value);
    delete this.serverErrors[field];
  }

  /** Cambio de la descripción (solo edición). */
  onDescriptionChange(value: string): void {
    this.form.controls.description.setValue(value);
    delete this.serverErrors.description;
  }

  /** Marca/desmarca un día de la semana. */
  onDayChange(day: RoutineDay, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const current = this.form.controls.days.value;
    const next = checked
      ? [...current.filter((item) => item !== day), day]
      : current.filter((item) => item !== day);

    this.form.controls.days.setValue(next);
    this.form.controls.days.markAsTouched();
    delete this.serverErrors.days;
  }

  /** ¿Está seleccionado el día? */
  isDaySelected(day: RoutineDay): boolean {
    return this.form.controls.days.value.includes(day);
  }

  /** ¿Señalar el error del campo? */
  showFieldError(field: RoutineField): boolean {
    if (this.serverErrors[field] !== undefined) {
      return true;
    }
    if (!this.submitted) {
      return false;
    }
    if (field === 'frequencyType') {
      return false;
    }
    return this.form.controls[field].invalid;
  }

  /** Mensaje visible del campo. */
  fieldMessage(field: RoutineField): string {
    const serverError = this.serverErrors[field];
    if (serverError !== undefined) {
      return serverError;
    }
    if (!this.showFieldError(field)) {
      return '';
    }
    return this.clientMessage(field);
  }

  /**
   * Envío: valida y delega en creación (`POST`) o edición (`PUT`) según la
   * ruta. Nunca usa `POST` en modo edición.
   */
  onSubmit(): void {
    if (this.loading || this.saved || this.preloading || this.loadError) {
      return;
    }

    this.submitted = true;
    this.globalErrorMessage = '';
    this.serverErrors = {};

    if (this.form.invalid) {
      return;
    }

    if (this.isEditMode) {
      this.submitEdit();
      return;
    }

    this.submitCreate();
  }

  private submitCreate(): void {
    const payload = this.buildCreatePayload();
    this.loading = true;

    this.routineService
      .createRoutine(payload)
      .pipe(first())
      .subscribe({
        next: (routineId) => this.handleCreateSuccess(routineId),
        error: (error: unknown) => this.handleError(error),
      });
  }

  private submitEdit(): void {
    const payload = this.buildEditPayload();
    this.loading = true;
    this.form.disable({ emitEvent: false });

    this.routineService
      .updateRoutine(this.routineId, payload)
      .pipe(first())
      .subscribe({
        next: () => this.handleEditSuccess(payload),
        error: (error: unknown) => this.handleError(error),
      });
  }

  /**
   * Aplica los validadores de la programación. `resetValues` limpia los valores
   * no aplicables al cambiar de opción; la precarga lo desactiva para no borrar
   * días/intervalo recién parcheados.
   */
  private applyFrequencyValidators(value: FrequencyOption, resetValues = true): void {
    const days = this.form.controls.days;
    const interval = this.form.controls.intervalDays;

    days.clearValidators();
    interval.clearValidators();

    if (value === 1) {
      days.addValidators(atLeastOneDay);
      if (resetValues) {
        interval.setValue('');
      }
    } else if (value === 2) {
      interval.addValidators([
        Validators.required,
        Validators.pattern(/^\d+$/),
        intervalAtLeastTwo,
      ]);
      if (resetValues) {
        days.setValue([]);
      }
    } else if (resetValues) {
      days.setValue([]);
      interval.setValue('');
    }

    days.updateValueAndValidity({ emitEvent: false });
    interval.updateValueAndValidity({ emitEvent: false });
  }

  /** Payload de `POST /api/routines` (sin `description`, ANG-008 intacto). */
  private buildCreatePayload(): CreateRoutineRequest {
    const name = this.form.controls.name.value.trim();
    const frequency = this.form.controls.frequencyType.value;

    if (frequency === 1) {
      return {
        name,
        frequencyType: 1,
        daysOfWeek: this.selectedDays().join(','),
      };
    }

    if (frequency === 2) {
      return {
        name,
        frequencyType: 2,
        intervalDays: Number(this.form.controls.intervalDays.value),
      };
    }

    return { name };
  }

  /** Payload completo de `PUT /api/routines/{routineId}` (reemplazo, D4b/D5a). */
  buildEditPayload(): UpdateRoutineRequest {
    const name = this.form.controls.name.value.trim();
    const description = this.form.controls.description.value.trim();
    const frequency = this.form.controls.frequencyType.value;

    return {
      name,
      description: description.length > 0 ? description : null,
      frequencyType: frequency === 'none' ? null : frequency,
      daysOfWeek: frequency === 1 ? this.selectedDays().join(',') : null,
      intervalDays: frequency === 2 ? Number(this.form.controls.intervalDays.value) : null,
    };
  }

  private selectedDays(): RoutineDay[] {
    return ROUTINE_DAYS.map((day) => day.value).filter((day) =>
      this.form.controls.days.value.includes(day),
    );
  }

  private handleCreateSuccess(routineId: string): void {
    this.loading = false;
    this.saved = true;

    const frequency = this.form.controls.frequencyType.value;
    const selectedDays = this.selectedDays();

    const state: RoutineSummaryState = {
      routineName: this.form.controls.name.value.trim(),
      frequencyType: frequency === 'none' || frequency === 3 ? null : frequency,
      daysOfWeek: frequency === 1 ? selectedDays.join(',') : null,
      intervalDays: frequency === 2 ? Number(this.form.controls.intervalDays.value) : null,
    };

    // D2: navegación directa al paso 2, sin modal de éxito intermedio.
    void this.router.navigate(['/routines', 'new', routineId, 'exercises'], { state });
  }

  private handleEditSuccess(payload: UpdateRoutineRequest): void {
    this.loading = false;
    this.saved = true;

    const state: RoutineEditSummaryState = {
      routineName: payload.name,
      description: payload.description,
      frequencyType: payload.frequencyType,
      daysOfWeek: payload.daysOfWeek,
      intervalDays: payload.intervalDays,
    };

    // D3b: navegación directa al paso 2 de edición, sin modal intermedio.
    void this.router.navigate(['/routines', 'edit', this.routineId, 'exercises'], { state });
  }

  private handleError(error: unknown): void {
    this.loading = false;

    if (this.isEditMode) {
      this.form.enable({ emitEvent: false });
    }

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

  private readNavigationState(): Routine | null {
    const state = history.state as Partial<RoutineEditNavigationState> | null;
    const routine = state?.routine;

    if (
      !routine ||
      typeof routine.id !== 'string' ||
      routine.id !== this.routineId ||
      typeof routine.name !== 'string'
    ) {
      return null;
    }

    return routine;
  }

  private applyRoutine(routine: Routine): void {
    this.patchForm(routine);
    this.preloading = false;
    this.form.enable({ emitEvent: false });
  }

  private handleLoadFailure(): void {
    this.preloading = false;
    this.loadError = true;
    this.form.disable({ emitEvent: false });
  }

  /** Precarga el formulario sin disparar cambios ni borrar los valores aplicados. */
  private patchForm(routine: Routine): void {
    const frequency: FrequencyOption = isFrequencyOption(routine.frequencyType)
      ? routine.frequencyType
      : 'none';

    this.form.patchValue(
      {
        name: routine.name,
        description: routine.description ?? '',
        frequencyType: frequency,
        days: frequency === 1 ? this.parseDays(routine.daysOfWeek) : [],
        intervalDays:
          frequency === 2 && routine.intervalDays !== null ? String(routine.intervalDays) : '',
      },
      { emitEvent: false },
    );

    this.applyFrequencyValidators(frequency, false);
  }

  /** Días canónicos reconocidos de `daysOfWeek`; ignora valores desconocidos. */
  private parseDays(daysOfWeek: string | null): readonly RoutineDay[] {
    if (!daysOfWeek) {
      return [];
    }

    const values = new Set(
      daysOfWeek
        .split(',')
        .map((day) => day.trim())
        .filter((day) => day.length > 0),
    );

    return ROUTINE_DAYS.map((day) => day.value).filter((day) => values.has(day));
  }

  private matchErrorField(message: string): RoutineField | null {
    const text = message.toLowerCase();
    if (text.includes('descripción') || text.includes('descripcion') || text.includes('description')) {
      return 'description';
    }
    if (text.includes('intervalo')) {
      return 'intervalDays';
    }
    if (text.includes('tipo de frecuencia') || text.includes('frecuencia')) {
      return 'frequencyType';
    }
    if (text.includes('días') || text.includes('dias') || text.includes('semana')) {
      return 'days';
    }
    if (text.includes('nombre') || text.includes('name')) {
      return 'name';
    }
    return null;
  }

  private clientMessage(field: RoutineField): string {
    switch (field) {
      case 'name':
        if (this.form.controls.name.hasError('required')) {
          return 'El nombre de la rutina es obligatorio';
        }
        if (this.form.controls.name.hasError('whitespace')) {
          return 'El nombre de la rutina no puede ser solo espacios';
        }
        return 'El nombre de la rutina debe tener como máximo 100 caracteres';
      case 'description':
        return 'La descripción de la rutina debe tener como máximo 500 caracteres';
      case 'frequencyType':
        return 'El tipo de frecuencia no es válido';
      case 'days':
        return 'Selecciona al menos un día de la semana';
      case 'intervalDays':
        return this.form.controls.intervalDays.hasError('required')
          ? 'El intervalo de días es obligatorio'
          : 'El intervalo de días debe ser un número mayor o igual a 2';
    }
  }
}
