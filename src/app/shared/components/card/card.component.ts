import { Component, Input } from '@angular/core';

/**
 * Tarjeta base (catálogo §7.6): contenedor de superficie del Design System.
 * Standalone; el contenido se proyecta con `<ng-content>`.
 */
@Component({
  selector: 'app-card',
  standalone: true,
  template: `
    <section class="app-card">
      @if (title.length > 0) {
        <h2 class="app-card__title">{{ title }}</h2>
      }
      <ng-content />
    </section>
  `,
  styleUrl: './card.component.scss',
})
export class CardComponent {
  /** Título opcional de la tarjeta. */
  @Input() title = '';
}
