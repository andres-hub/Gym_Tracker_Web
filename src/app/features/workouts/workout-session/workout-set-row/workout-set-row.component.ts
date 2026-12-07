import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';

import { ExerciseExecutionSet } from '../../../../core/models/exercise.model';
import { WorkoutExerciseSlide, WorkoutSetRow } from '../../../../core/models/workout.model';

/** Campo editable de una serie. */
export type WorkoutSetField = 'repetitions' | 'weight';

/** Evento de edición de un input de la fila. */
export interface WorkoutSetFieldEvent {
  readonly field: WorkoutSetField;
  readonly event: Event;
}

/**
 * Fila de serie de la sesión — ANG-015.
 *
 * Componente presentacional: pinta la serie, sus inputs editables, el check y
 * la acción «Eliminar» revelada por swipe. Toda la lógica (validación, `POST`,
 * `PUT`, desmarcar con `DELETE`, borrado local y gesto del carrusel) vive en
 * `WorkoutSessionComponent`.
 * Se declara sobre un `li` para conservar la semántica de lista.
 */
@Component({
  selector: 'li[appWorkoutSetRow]',
  standalone: true,
  templateUrl: './workout-set-row.component.html',
  styleUrl: './workout-set-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSetRowComponent {
  @Input({ required: true }) slide!: WorkoutExerciseSlide;
  @Input({ required: true }) row!: WorkoutSetRow;
  /** Offset horizontal (0 abierto a -96 px). */
  @Input() offset = 0;
  /** Acción «Eliminar» abierta. */
  @Input() open = false;
  /** La fila se está arrastrando (sin transición). */
  @Input() swiping = false;
  /** Check deshabilitado. */
  @Input() checkDisabled = false;
  /** Explicación del check deshabilitado (flujo guiado por temporizador). */
  @Input() checkDisabledTitle: string | null = null;
  /** Tiempo de ejecución (`mm:ss`) o «—» para series no actuales. */
  @Input() timeLabel: string | null = null;

  /** Última serie ejecutada del mismo ejercicio y número, si existe. */
  @Input() lastSet: ExerciseExecutionSet | null = null;

  /** Formato de peso de la referencia, coherente con el encabezado. */
  private readonly weightFormatter = new Intl.NumberFormat('es-CO', {
    maximumFractionDigits: 2,
  });

  /** «15 × 27,5 kg» de la última ejecución; cadena vacía sin referencia. */
  get lastSetHint(): string {
    if (this.lastSet === null) {
      return '';
    }
    return `${this.lastSet.repetitions} × ${this.weightFormatter.format(this.lastSet.weight)} kg`;
  }
  /** Inputs de reps/kg deshabilitados. */
  @Input() inputsDisabled = false;
  /** La fila puede revelar «Eliminar» con el swipe (pendiente, error o completada). */
  @Input() deletable = false;
  /** El `DELETE` de esta fila está en vuelo. */
  @Input() deleting = false;

  /** Check: registra la serie o la desmarca según su estado (lo decide el padre). */
  @Output() readonly toggle = new EventEmitter<void>();
  /** Acción «Eliminar» del swipe: borrado local o `DELETE` real según el estado. */
  @Output() readonly remove = new EventEmitter<Event>();
  @Output() readonly reveal = new EventEmitter<void>();
  @Output() readonly pointerDown = new EventEmitter<PointerEvent>();
  @Output() readonly pointerMove = new EventEmitter<PointerEvent>();
  @Output() readonly pointerUp = new EventEmitter<PointerEvent>();
  @Output() readonly pointerCancel = new EventEmitter<void>();
  @Output() readonly pendingInput = new EventEmitter<WorkoutSetFieldEvent>();
  @Output() readonly completedChange = new EventEmitter<WorkoutSetFieldEvent>();
  @Output() readonly fieldEnter = new EventEmitter<WorkoutSetFieldEvent>();

  /** Etiqueta accesible exacta del check de serie. */
  get setLabel(): string {
    const base = `Serie ${this.row.setNumber} de ${this.slide.name}, ${this.row.repetitions} repeticiones, ${this.row.weight} kilogramos`;

    if (this.row.status === 'completed') {
      return `${base}. Completada. Pulsa para desmarcar la serie.`;
    }

    return base;
  }

  /**
   * El check no se puede activar mientras hay otra escritura en vuelo, la fila
   * se está guardando o su `DELETE` está en curso. Una serie completada sí
   * puede pulsarse para desmarcarla.
   */
  get checkIsDisabled(): boolean {
    return (
      this.checkDisabled ||
      this.deleting ||
      this.row.status === 'saving'
    );
  }

  /** Texto de estado de la fila (complementa al color y al `aria-live`). */
  get setStatusText(): string {
    if (this.deleting) {
      return 'Eliminando…';
    }

    switch (this.row.status) {
      case 'saving':
        return 'Registrando…';
      case 'completed':
        return 'Completada';
      case 'error':
        return 'No registrada';
      default:
        return 'Pendiente';
    }
  }

  /**
   * El check emite `toggle` en todos los estados: el padre decide si registra
   * la serie (`POST`) o la desmarca (`DELETE`).
   */
  onCheckClick(): void {
    this.toggle.emit();
  }

  inputId(kind: 'reps' | 'kg'): string {
    return `${kind}-${this.slide.exerciseId}-${this.row.setNumber}`;
  }
}
