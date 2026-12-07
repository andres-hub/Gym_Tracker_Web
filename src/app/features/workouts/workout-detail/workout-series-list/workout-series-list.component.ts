import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { WorkoutSetDetail } from '../../../../core/models/workout.model';
import {
  formatSeconds,
  formatSetTimes,
  formatWeight,
} from '../workout-detail.helpers';

/**
 * Lista presentacional de series de un ejercicio — ANG-018 (D4a).
 *
 * Recibe `sets` en el orden del backend y renderiza una lista semántica con
 * etiquetas visibles. No ordena, agrupa, filtra ni renumera; conserva los
 * huecos de `setNumber`. No inyecta servicios, no hace HTTP y no ofrece
 * acciones. `durationSeconds` y `restDuration` se muestran tal como llegan.
 */
@Component({
  selector: 'app-workout-series-list',
  standalone: true,
  templateUrl: './workout-series-list.component.html',
  styleUrl: './workout-series-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSeriesListComponent {
  @Input({ required: true }) sets!: readonly WorkoutSetDetail[];
  @Input({ required: true }) exerciseName!: string;

  weightLabel(set: WorkoutSetDetail): string {
    return formatWeight(set.weight);
  }

  restLabel(set: WorkoutSetDetail): string {
    return formatSeconds(set.restDuration);
  }

  durationLabel(set: WorkoutSetDetail): string {
    return formatSeconds(set.durationSeconds);
  }

  startLabel(set: WorkoutSetDetail): string {
    return formatSetTimes(set).start;
  }

  finishLabel(set: WorkoutSetDetail): string {
    return formatSetTimes(set).end;
  }
}
