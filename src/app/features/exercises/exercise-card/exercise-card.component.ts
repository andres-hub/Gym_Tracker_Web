import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  EXERCISE_DIFFICULTY_LABELS,
  Exercise,
} from '../../../core/models/exercise.model';

/**
 * Tarjeta de ejercicio del catálogo — ANG-026.
 *
 * Muestra nombre, músculo principal, dificultad y equipos. El detalle se abre
 * en `/exercises/:id` (D1). No carga animaciones (D4).
 */
@Component({
  selector: 'app-exercise-card',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './exercise-card.component.html',
  styleUrl: './exercise-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExerciseCardComponent {
  @Input({ required: true }) exercise!: Exercise;

  /** Etiqueta visible de la dificultad. */
  get difficultyLabel(): string {
    return EXERCISE_DIFFICULTY_LABELS[this.exercise.difficulty];
  }

  /** Equipos separados por punto medio; vacío si es peso corporal. */
  get equipmentLabel(): string {
    return this.exercise.equipments.map((item) => item.name).join(' · ');
  }
}
