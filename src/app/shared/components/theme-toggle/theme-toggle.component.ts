import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ThemeService } from '../../../core/services/theme.service';

/**
 * Conmutador de tema claro/oscuro — ANG-008 (D6).
 *
 * Extraído del `auth-layout` para reutilizarlo en login y CreateRoutine con el
 * mismo diseño y comportamiento: píldora sol/luna, 44 px, `aria-pressed` y
 * `aria-label` en español. El posicionamiento (top-right) lo aporta el padre.
 */
@Component({
  selector: 'app-theme-toggle',
  standalone: true,
  imports: [AsyncPipe],
  templateUrl: './theme-toggle.component.html',
  styleUrl: './theme-toggle.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeToggleComponent {
  readonly themeService = inject(ThemeService);

  /** Tema vigente; el segmento resaltado indica el tema al que se cambia. */
  readonly theme$ = this.themeService.theme$;
}
