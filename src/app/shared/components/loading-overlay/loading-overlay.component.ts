import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { LoadingService } from '../../../core/services/loading.service';

/**
 * Overlay global de carga (ANG-023, D2/D3/D7).
 *
 * Host fijo a viewport completo con un velo oscuro suave
 * (`rgba(11, 15, 20, 0.35)`) y bloqueo de puntero solo mientras es visible.
 * Compone la mascota del preview en dos capas (`base` apagada + `glow`
 * pulsando), una barra indeterminada y el texto real «Cargando». No atrapa el
 * foco ni se comporta como diálogo modal.
 */
@Component({
  selector: 'app-loading-overlay',
  standalone: true,
  templateUrl: './loading-overlay.component.html',
  styleUrl: './loading-overlay.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.loading-overlay-host--visible]': 'visible()',
  },
})
export class LoadingOverlayComponent {
  private readonly loadingService = inject(LoadingService);

  /** Estado visible gobernado por el contador global de peticiones. */
  readonly visible = this.loadingService.visible;
}
