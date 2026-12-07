import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';

import { Muscle } from '../../../../../core/models/muscle.model';

/**
 * Resumen del músculo activo en la lista — ANG-036/D11.
 *
 * La lista solo existe con un músculo elegido. Este bloque muestra el chip del
 * músculo, permite cambiarlo y, si hay texto, limpiar la búsqueda volviendo a
 * la vista de selección.
 */
@Component({
  selector: 'app-muscle-summary',
  standalone: true,
  templateUrl: './muscle-summary.component.html',
  styleUrl: './muscle-summary.component.scss',
})
export class ExerciseMuscleSummaryComponent {
  @Input() muscle: Muscle | null = null;
  @Input() showClear = false;

  @Output() readonly change = new EventEmitter<void>();
  @Output() readonly clear = new EventEmitter<void>();

  @ViewChild('changeButton', { read: ElementRef })
  private changeButton?: ElementRef<HTMLButtonElement>;

  focusChangeButton(): void {
    this.changeButton?.nativeElement.focus();
  }
}
