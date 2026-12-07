import { Component, Input } from '@angular/core';

/**
 * Indicador de carga (catálogo §7.11). `role="status"` con etiqueta accesible
 * y respeto de `prefers-reduced-motion`.
 */
@Component({
  selector: 'app-spinner',
  standalone: true,
  template: `
    <span class="app-spinner" role="status">
      <span class="app-spinner__circle" aria-hidden="true"></span>
      <span class="visually-hidden">{{ label }}</span>
    </span>
  `,
  styleUrl: './spinner.component.scss',
})
export class SpinnerComponent {
  /** Mensaje accesible del estado de carga. */
  @Input() label = 'Cargando…';
}
