import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { CardComponent } from '../../../../shared/components/card/card.component';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';

/** Icono admitido por la tarjeta de métrica. */
export type MetricIcon = 'clock' | 'dumbbell' | 'disc';

/**
 * Tarjeta de métrica del Home — ANG-007.
 *
 * Componente presentacional: recibe valor, ayuda, estado de carga/error y el
 * icono. No conoce servicios ni contratos; el contenedor decide los datos.
 */
@Component({
  selector: 'app-metric-card',
  standalone: true,
  imports: [ButtonComponent, CardComponent, SpinnerComponent],
  templateUrl: './metric-card.component.html',
  styleUrl: './metric-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetricCardComponent {
  /** Título de la métrica. */
  @Input({ required: true }) title = '';

  /** Valor ya formateado. */
  @Input() value = '';

  /** Texto de apoyo ya formateado. */
  @Input() hint = '';

  /** Icono leading. */
  @Input() icon: MetricIcon = 'clock';

  /** Estado de carga. */
  @Input() loading = false;

  /** Estado de error. */
  @Input() error = false;

  /** Sin datos: se muestra el mensaje motivador en lugar del valor. */
  @Input() empty = false;

  /** Mensaje motivador para el estado sin datos. */
  @Input() emptyMessage = '';

  /** Se emite al pulsar «Reintentar». */
  @Output() readonly retry = new EventEmitter<void>();
}
