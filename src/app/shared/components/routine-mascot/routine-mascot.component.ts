import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import {
  MUSCLE_GLOW_BASES,
  bestMuscleGlowView,
  muscleGlowLayers,
  muscleGlowUrl,
} from '../../muscle-glow/muscle-glow';

/**
 * Mascota de una tarjeta de rutina con los músculos que entrena iluminados.
 *
 * - Elige la vista (frente/espalda) que muestra más músculos de la rutina.
 * - Apila una capa de glow por músculo con capa propia; las capas se
 *   superponen con `screen` como en el mapa interactivo.
 * - Es decorativa: el nombre de la rutina ya está como texto en la tarjeta.
 */
@Component({
  selector: 'app-routine-mascot',
  standalone: true,
  templateUrl: './routine-mascot.component.html',
  styleUrl: './routine-mascot.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutineMascotComponent {
  /** `slug` de los músculos de la rutina (primarios y secundarios). */
  @Input() muscles: readonly string[] = [];

  get view(): 'front' | 'back' {
    return bestMuscleGlowView(this.muscles);
  }

  get base(): { readonly src: string; readonly width: number; readonly height: number } {
    return MUSCLE_GLOW_BASES[this.view];
  }

  get glowUrls(): readonly string[] {
    return muscleGlowLayers(this.view, this.muscles).map(muscleGlowUrl);
  }
}
