import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject, isDevMode } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Subscription } from 'rxjs';

import { Exercise } from '../../../../core/models/exercise.model';
import {
  RoutineExercise,
  UpdateRoutineExerciseRequest,
} from '../../../../core/models/routine.model';
import { ExerciseAnimationService } from '../../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../../core/services/exercise.service';
import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { ExerciseDemoComponent } from '../../../../shared/components/exercise-demo/exercise-demo.component';
import { InputComponent } from '../../../../shared/components/input/input.component';

/** Campos editables del ejercicio dentro de la rutina. */
export type RoutineExerciseField = 'series' | 'repetitions' | 'weight' | 'restTimeSeconds';

interface RoutineExerciseForm {
  series: FormControl<string>;
  repetitions: FormControl<string>;
  weight: FormControl<string>;
  restTimeSeconds: FormControl<string>;
}

const positiveInteger: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  if (!/^\d+$/.test(value.trim())) {
    return { integer: true };
  }
  return Number(value) > 0 ? null : { positive: true };
};

const nonNegativeInteger: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  if (!/^\d+$/.test(value.trim())) {
    return { integer: true };
  }
  return Number(value) >= 0 ? null : { negative: true };
};

const nonNegativeDecimal: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  if (!/^\d+(\.\d+)?$/.test(value.trim())) {
    return { decimal: true };
  }
  return Number(value) >= 0 ? null : { negative: true };
};

/**
 * Formulario inline de alta/edición de un ejercicio de rutina — ANG-011.
 * El ejercicio asociado no se puede cambiar; solo su configuración.
 */
@Component({
  selector: 'app-routine-exercise-form',
  standalone: true,
  imports: [ButtonComponent, ExerciseDemoComponent, InputComponent],
  templateUrl: './routine-exercise-form.component.html',
  styleUrl: './routine-exercise-form.component.scss',
})
export class RoutineExerciseFormComponent implements OnInit, OnDestroy {
  @Input() exercise: Exercise | null = null;
  @Input() initial: RoutineExercise | null = null;
  @Input() saving = false;
  @Input() fieldErrors: Partial<Record<RoutineExerciseField, string>> = {};
  @Input() globalMessage = '';

  @Output() readonly save = new EventEmitter<UpdateRoutineExerciseRequest>();
  @Output() readonly cancelled = new EventEmitter<void>();

  readonly form = new FormGroup<RoutineExerciseForm>({
    series: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, positiveInteger],
    }),
    repetitions: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, positiveInteger],
    }),
    weight: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, nonNegativeDecimal],
    }),
    restTimeSeconds: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, nonNegativeInteger],
    }),
  });

  private submitted = false;

  ngOnDestroy(): void {
    this.animationSubscription?.unsubscribe();
  }

  /** `slug` del ejercicio (para la animación). */
  slug: string | null = null;

  /** Hay animación publicada para este ejercicio. */
  hasAnimation = false;

  private readonly exerciseService = inject(ExerciseService);
  private readonly animationService = inject(ExerciseAnimationService);
  private animationSubscription?: Subscription;

  ngOnInit(): void {
    this.resolveAnimation();

    if (!this.initial) {
      return;
    }

    this.form.setValue({
      series: String(this.initial.sets),
      repetitions: String(this.initial.repetitions),
      weight: String(this.initial.weight),
      restTimeSeconds: String(this.initial.restTimeSeconds),
    });
  }

  get editing(): boolean {
    return this.initial !== null;
  }

  get exerciseName(): string {
    return this.initial?.exercise ?? this.exercise?.name ?? '';
  }

  /**
   * Resuelve la animación del ejercicio.
   *
   * Al añadir, el catálogo llega con `slug`; al editar solo hay `exerciseId`,
   * así que se resuelve contra la API (con caché del servicio).
   */
  private resolveAnimation(): void {
    if (this.exercise) {
      this.checkAnimation(this.exercise.slug);
      return;
    }

    const exerciseId = this.initial?.exerciseId;
    if (!exerciseId) {
      return;
    }

    this.exerciseService.getSlug(exerciseId).subscribe((slug) => {
      if (slug !== null) {
        this.checkAnimation(slug);
      }
    });
  }

  private checkAnimation(slug: string): void {
    this.animationSubscription = this.animationService
      .entry(slug)
      .subscribe((entry) => {
        this.slug = slug;
        this.hasAnimation = entry !== null;

        if (entry === null && isDevMode()) {
          console.warn(`[ANG-026] No hay animación publicada para el slug "${slug}".`);
        }
      });
  }

  onChange(field: RoutineExerciseField, value: string): void {
    this.form.controls[field].setValue(value);
  }

  showError(field: RoutineExerciseField): boolean {
    return (
      this.fieldErrors[field] !== undefined ||
      (this.submitted && this.form.controls[field].invalid)
    );
  }

  message(field: RoutineExerciseField): string {
    const serverError = this.fieldErrors[field];
    if (serverError !== undefined) {
      return serverError;
    }
    return this.showError(field) ? this.clientMessage(field) : '';
  }

  onSubmit(event: Event): void {
    event.preventDefault();

    if (this.saving) {
      return;
    }

    this.submitted = true;
    if (this.form.invalid) {
      return;
    }

    const value = this.form.getRawValue();
    this.save.emit({
      sets: Number(value.series),
      repetitions: Number(value.repetitions),
      weight: Number(value.weight),
      restTimeSeconds: Number(value.restTimeSeconds),
    });
  }

  private clientMessage(field: RoutineExerciseField): string {
    const control = this.form.controls[field];

    if (control.hasError('required')) {
      return 'Este campo es obligatorio';
    }

    switch (field) {
      case 'series':
        return 'Las series deben ser un número entero mayor a 0';
      case 'repetitions':
        return 'Las repeticiones deben ser un número entero mayor a 0';
      case 'weight':
        return 'El peso debe ser un número mayor o igual a 0';
      case 'restTimeSeconds':
        return 'El descanso debe ser un número entero mayor o igual a 0';
    }
  }
}
