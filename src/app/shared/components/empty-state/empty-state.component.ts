import { Component, Input } from '@angular/core';

/**
 * Estado vacío (catálogo §7.13): composición de mascota + título + texto
 * descriptivo + CTA (se proyecta con `<ng-content>`). Mensaje textual claro:
 * la imagen nunca es el único indicador (§8).
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  template: `
    <div class="app-empty-state">
      @if (imageSrc.length > 0) {
        <img class="app-empty-state__image" [src]="imageSrc" [alt]="imageAlt" />
      }
      <h2 class="app-empty-state__title">{{ title }}</h2>
      @if (message.length > 0) {
        <p class="app-empty-state__message">{{ message }}</p>
      }
      <ng-content />
    </div>
  `,
  styleUrl: './empty-state.component.scss',
})
export class EmptyStateComponent {
  /** Título del estado vacío. */
  @Input() title = 'Sin resultados';

  /** Texto descriptivo. */
  @Input() message = '';

  /** Mascota de la composición (§7.13); cadena vacía para ocultarla. */
  @Input() imageSrc = '/assets/mascot/mascot-standing.png';

  /** Texto alternativo de la mascota (decorativa por defecto). */
  @Input() imageAlt = '';
}
