import { Component, EventEmitter, Input, Output } from '@angular/core';

import { ButtonComponent } from '../button/button.component';

/**
 * Estado de error (catálogo §7.14): mascota + título + descripción del error +
 * acción «Reintentar». `role="alert"` (§8) y mensajes comprensibles sin jerga.
 */
@Component({
  selector: 'app-error-state',
  standalone: true,
  imports: [ButtonComponent],
  template: `
    <div class="app-error-state" role="alert">
      @if (imageSrc.length > 0) {
        <img class="app-error-state__image" [src]="imageSrc" [alt]="imageAlt" />
      }
      <h2 class="app-error-state__title">{{ title }}</h2>
      @if (message.length > 0) {
        <p class="app-error-state__message">{{ message }}</p>
      }
      @if (showRetry) {
        <app-button variant="secondary" (click)="retry.emit()">{{ retryLabel }}</app-button>
      }
    </div>
  `,
  styleUrl: './error-state.component.scss',
})
export class ErrorStateComponent {
  /** Título del estado de error. */
  @Input() title = 'Algo salió mal';

  /** Descripción del error (sin jerga técnica). */
  @Input() message = '';

  /** Mascota de la composición (§7.14); cadena vacía para ocultarla. */
  @Input() imageSrc = '/assets/mascot/mascot-arms-crossed.png';

  /** Texto alternativo de la mascota (decorativa por defecto). */
  @Input() imageAlt = '';

  /** Muestra la acción de reintento. */
  @Input() showRetry = true;

  /** Etiqueta de la acción de reintento. */
  @Input() retryLabel = 'Reintentar';

  /** Se emite al pulsar «Reintentar». */
  @Output() readonly retry = new EventEmitter<void>();
}
