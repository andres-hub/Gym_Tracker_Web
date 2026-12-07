import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { CardComponent } from '../../../../shared/components/card/card.component';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';

/** Barra de un día de la semana en el panel de frecuencia. */
export interface WeekdayBar {
  /** Etiqueta corta: L, M, X, J, V, S, D. */
  readonly label: string;
  /** Nombre accesible: lunes, martes, etc. */
  readonly name: string;
  /** Número de sesiones del día (0 o 1 con los datos actuales). */
  readonly count: number;
}

/**
 * Panel de frecuencia semanal del Home — ANG-007.
 *
 * Presentacional: recibe las barras, el total de sesiones y el delta frente a
 * la semana anterior. El contenedor calcula los datos desde `workout-progress`.
 */
@Component({
  selector: 'app-weekly-frequency',
  standalone: true,
  imports: [ButtonComponent, CardComponent, SpinnerComponent],
  templateUrl: './weekly-frequency.component.html',
  styleUrl: './weekly-frequency.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeeklyFrequencyComponent {
  /** Barras de lunes a domingo. */
  @Input() bars: readonly WeekdayBar[] = [];

  /** Total de sesiones de la semana. */
  @Input() totalSessions = 0;

  /** Delta frente a la semana anterior; `null` si no está disponible. */
  @Input() delta: number | null = null;

  /** Estado de carga. */
  @Input() loading = false;

  /** Estado de error. */
  @Input() error = false;

  /** Sin sesiones en la semana: se muestra el mensaje motivador. */
  @Input() empty = false;

  /** Mensaje motivador para la semana sin sesiones. */
  @Input() emptyMessage = '';

  /** Se emite al pulsar «Reintentar». */
  @Output() readonly retry = new EventEmitter<void>();
}
