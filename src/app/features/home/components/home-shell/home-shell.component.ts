import { AsyncPipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewChild,
  afterNextRender,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { filter } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { ThemeService } from '../../../../core/services/theme.service';
import { TopbarContextService } from '../../../../core/services/topbar-context.service';
import { ButtonComponent } from '../../../../shared/components/button/button.component';

/**
 * Chrome global de la zona autenticada — ANG-007/ANG-008/ANG-010.
 *
 * Sidebar (escritorio), topbar y bottom nav (móvil). Incluye «Rutinas», el
 * logo por tema, la campana decorativa (D7), el cierre de sesión en la topbar y
 * proyecta el contenido de las rutas autenticadas. Desde ANG-024 el cambio de
 * tema vive únicamente en Configuración (D4).
 *
 * ANG-030 (D6(a)/P-02): cuando una pantalla publica contexto, la franja muestra
 * a la izquierda el volver y el `h1` contextual; la campana y el cierre de
 * sesión se conservan a la derecha.
 *
 * ANG-037 (D7): el contexto puede añadir subtítulo y acción propia, y ocultar
 * las acciones globales. El `h1` sigue siendo único y conserva el foco
 * programático de la navegación.
 */
@Component({
  selector: 'app-home-shell',
  standalone: true,
  imports: [AsyncPipe, RouterLink, RouterLinkActive, ButtonComponent],
  templateUrl: './home-shell.component.html',
  styleUrl: './home-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeShellComponent {
  private readonly themeService = inject(ThemeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  @ViewChild('contextTitle') private contextTitle?: ElementRef<HTMLElement>;
  @ViewChild('shellMain') private shellMain?: ElementRef<HTMLElement>;

  /** Tema vigente; determina el logo lateral. */
  readonly theme$ = this.themeService.theme$;

  /** Contexto vigente de la franja (solo lectura). */
  readonly context = this.topbarContext.context;

  /** Campana y cierre de sesión visibles salvo que el contexto los oculte. */
  get showGlobalActions(): boolean {
    return this.context()?.hideGlobalActions !== true;
  }

  private loggingOut = false;
  private hadContext = false;

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        afterNextRender(
          () => {
            // Se lee el contexto tras el render: la pantalla lo publica en su
            // `ngOnInit`, que puede ejecutarse después de `NavigationEnd`.
            const hasContext = this.context() !== null;
            const restoreMain = !hasContext && this.hadContext;
            this.hadContext = hasContext;

            if (hasContext) {
              this.contextTitle?.nativeElement.focus({ preventScroll: true });
            } else if (
              restoreMain &&
              (this.document.activeElement === this.document.body ||
                this.document.activeElement === null)
            ) {
              this.shellMain?.nativeElement.focus({ preventScroll: true });
            }
          },
          { injector: this.injector },
        );
      });
  }

  /**
   * Cierra la sesión local (no hay endpoint de logout) y redirige al login.
   * El guard evita dobles activaciones/navegaciones. El contexto de la franja se
   * limpia antes de navegar para no dejar título/volver residuales (ANG-030).
   */
  logout(): void {
    if (this.loggingOut) {
      return;
    }

    this.loggingOut = true;
    this.topbarContext.reset();
    this.authService.logout();
    void this.router.navigate(['/auth/login']);
  }
}
