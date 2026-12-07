import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ThemeService } from '../../core/services/theme.service';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { CardComponent } from '../../shared/components/card/card.component';
import { MascotNotFoundComponent } from '../../shared/components/mascot-not-found/mascot-not-found.component';

/**
 * Página de error 404 — ANG-006.
 *
 * Pantalla completa y pública para URLs no reconocidas:
 * - Composición basada en `assets/mockups/desktop/notfund.png`.
 * - Mascota animada de cuatro capas (`MascotNotFoundComponent`, ANG-022) en el
 *   hueco y tamaño actuales de `.not-found__mascot`.
 * - Código 404, mensaje principal, tarjeta informativa, CTA y pie de marca.
 * - CTA con `RouterLink="/"`: la raíz delega en el redirect y los guards de la app.
 * - Inyecta `ThemeService` para aplicar el tema persistido/sistema también en
 *   carga directa (el 404 queda fuera de `auth-layout`).
 *
 * El `404` visual y la mascota son decorativos; el `h1` incluye el texto
 * «Error 404:» para lectores de pantalla. No usa servicios de datos ni modales.
 */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [
    AsyncPipe,
    RouterLink,
    ButtonComponent,
    CardComponent,
    MascotNotFoundComponent,
  ],
  templateUrl: './not-found.component.html',
  styleUrl: './not-found.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent {
  private readonly themeService = inject(ThemeService);

  /** Tema vigente; determina el logo claro/oscuro y aplica `data-theme` al entrar. */
  readonly theme$ = this.themeService.theme$;
}
