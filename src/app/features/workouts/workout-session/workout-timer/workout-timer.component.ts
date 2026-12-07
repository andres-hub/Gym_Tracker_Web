import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';

import { WorkoutSessionPhase } from '../../../../core/models/workout.model';

/**
 * Panel flotante del temporizador de la sesión — ANG-015.
 *
 * Componente presentacional: pinta la fase, los tiempos y las acciones de
 * ajuste/salto. Toda la lógica del temporizador (tick, beep, transiciones y
 * registro de series) vive en `WorkoutSessionComponent`; aquí solo se emiten
 * los eventos de las acciones.
 */
@Component({
  selector: 'app-workout-timer',
  standalone: true,
  templateUrl: './workout-timer.component.html',
  styleUrl: './workout-timer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutTimerComponent {
  /** Fase actual del flujo guiado. */
  @Input({ required: true }) phase!: WorkoutSessionPhase;
  /** Cuenta atrás de preparación (`mm:ss`). */
  @Input() prepLabel = '00:00';
  /** Cronómetro de la serie en ejecución (`mm:ss`). */
  @Input() elapsedLabel = '00:00';
  /** Cuenta atrás del descanso (`mm:ss`). */
  @Input() restLabel = '00:00';
  /** Número de la serie en ejecución (o en registro). */
  @Input() currentSetNumber = 0;
  /** Mensaje visible de fin de descanso. */
  @Input() restFinishedMessage = '';
  /** Deshabilita las acciones mientras se registra o finaliza la sesión. */
  @Input() actionsDisabled = false;

  /** Ajuste manual de la preparación en segundos (−10 / +10). */
  @Output() readonly adjustPrep = new EventEmitter<number>();
  /** Salta la preparación. */
  @Output() readonly skipPrep = new EventEmitter<void>();
  /** Ajuste manual del descanso en segundos (−15 / +15). */
  @Output() readonly adjustRest = new EventEmitter<number>();
  /** Salta el descanso. */
  @Output() readonly skipRest = new EventEmitter<void>();
}
