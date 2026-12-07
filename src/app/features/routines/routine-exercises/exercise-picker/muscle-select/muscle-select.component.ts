import { Component, EventEmitter, Input, Output } from '@angular/core';

import { Muscle } from '../../../../../core/models/muscle.model';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { SpinnerComponent } from '../../../../../shared/components/spinner/spinner.component';
import { ExerciseMuscleMapComponent } from '../muscle-map/muscle-map.component';
import { MuscleView, ResolvedZone } from '../muscle-zones';

/**
 * Vista propia de selección de músculo — ANG-036/D8–D12.
 *
 * Una sola columna centrada: título, subtítulo y mascota grande con giro. Sin
 * chips ni botón Volver: las zonas del mapa son la vía de ratón y de teclado.
 */
@Component({
  selector: 'app-muscle-select',
  standalone: true,
  imports: [ButtonComponent, SpinnerComponent, ExerciseMuscleMapComponent],
  templateUrl: './muscle-select.component.html',
  styleUrl: './muscle-select.component.scss',
})
export class ExerciseMuscleSelectComponent {
  @Input() muscles: readonly Muscle[] = [];
  @Input() loading = false;
  @Input() error = false;
  @Input() pinnedId: string | null = null;
  @Input() previewId: string | null = null;
  @Input() frontZones: readonly ResolvedZone[] = [];
  @Input() backZones: readonly ResolvedZone[] = [];
  @Input() mascotView: MuscleView = 'front';
  @Input() canFlip = true;
  @Input() showMap = false;

  @Output() readonly select = new EventEmitter<string>();
  @Output() readonly preview = new EventEmitter<string | null>();
  @Output() readonly flip = new EventEmitter<void>();
  @Output() readonly retry = new EventEmitter<void>();
}
