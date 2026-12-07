import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';

import { AlertService } from '../../../core/errors/alert.service';
import { ButtonComponent } from '../button/button.component';
import { ModalComponent } from '../modal/modal.component';

/**
 * Alerta modal global de error o éxito (ANG-004).
 *
 * Se monta una sola vez en `AppComponent` y consume `AlertService.alert$`.
 * Compone `app-modal` (foco atrapado/retorno) y `app-button`. No conoce la
 * clasificación del error: el servicio entrega variante, título, mensaje,
 * `errorId` y estado ya resueltos.
 */
@Component({
  selector: 'app-alert',
  standalone: true,
  imports: [AsyncPipe, ButtonComponent, ModalComponent],
  templateUrl: './alert.component.html',
  styleUrl: './alert.component.scss',
})
export class AlertComponent {
  readonly titleId = 'app-alert-title';
  readonly descriptionId = 'app-alert-description';

  private readonly alertService = inject(AlertService);

  /** Alerta visible actual (consumida con `async pipe`). */
  readonly alert$ = this.alertService.alert$;

  /** Cierra la alerta y avanza la cola del servicio. */
  dismiss(): void {
    this.alertService.dismiss();
  }
}
