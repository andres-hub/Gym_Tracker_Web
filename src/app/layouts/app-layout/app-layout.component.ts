import { Component, DestroyRef, HostListener, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';

import { ActiveWorkout } from '../../core/models/workout.model';
import { ActiveWorkoutService } from '../../core/services/active-workout.service';
import { HomeShellComponent } from '../../features/home/components/home-shell/home-shell.component';
import {
  ActiveWorkoutBannerComponent,
  isWorkoutSessionRoute,
} from '../../shared/components/active-workout-banner/active-workout-banner.component';

/**
 * Layout de la aplicación autenticada — ANG-002/ANG-007/ANG-008/ANG-015.
 *
 * El chrome (sidebar/topbar/bottom-nav) es global para toda la zona autenticada.
 * `HomeShellComponent` aporta la navegación, el logo por tema y proyecta el
 * `<router-outlet>`. Desde ANG-024 (D4) el cambio de tema solo está en
 * Configuración.
 *
 * La ampliación ANG-015 (D14) añade el banner global del entrenamiento activo.
 * `ActiveWorkoutService` se refresca al arrancar, en cada `NavigationEnd` y al
 * recuperar el foco de la ventana; el servicio deduplica las peticiones en vuelo
 * y no hay polling.
 *
 * ANG-024 (D1/D6): en modo viewport este wrapper es una columna flex que ocupa
 * el alto disponible; la reserva del banner reduce el content box mediante
 * `--app-banner-reserve` en vez de alargar el documento.
 */
@Component({
  selector: 'app-app-layout',
  standalone: true,
  imports: [RouterOutlet, HomeShellComponent, ActiveWorkoutBannerComponent],
  template: `
    <app-home-shell>
      <div
        class="app-layout__content"
        [class.app-layout__content--with-banner]="hasVisibleBanner"
      >
        <router-outlet />
      </div>
      <app-active-workout-banner />
    </app-home-shell>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .app-layout__content {
        display: block;
      }

      // El banner es fijo: reserva espacio al final para no tapar contenido.
      // La variable la heredan las rutas (por ejemplo, el historial ANG-017).
      .app-layout__content--with-banner {
        --app-banner-reserve: 5.5rem;
        padding-block-end: var(--app-banner-reserve);
      }

      // Modo viewport ANG-024 (D1): el contenido ocupa el alto restante y las
      // rutas pueden acotar una región interna. En móvil/emergencia se conserva
      // el flujo natural.
      @media (min-width: 768px) and (min-height: 640px) {
        .app-layout__content {
          display: flex;
          flex: 1 1 auto;
          flex-direction: column;
          min-height: 0;
        }
      }
    `,
  ],
})
export class AppLayoutComponent {
  private readonly activeWorkoutService = inject(ActiveWorkoutService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Reserva espacio inferior solo cuando el banner es realmente visible. */
  hasVisibleBanner = false;

  private activeWorkout: ActiveWorkout | null = null;
  private currentUrl = this.router.url;

  constructor() {
    this.activeWorkoutService.active$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((active) => {
        this.activeWorkout = active;
        this.updateBannerSpace();
      });

    this.refreshActiveWorkout();

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.currentUrl = event.urlAfterRedirects || event.url;
        this.updateBannerSpace();
        this.refreshActiveWorkout();
      });
  }

  /** Volver a la pestaña refresca el activo (sin polling). */
  @HostListener('window:focus')
  onWindowFocus(): void {
    this.refreshActiveWorkout();
  }

  /**
   * Misma condición que el banner: hay activo y la ruta no es su sesión.
   * Evita reservar espacio en la pantalla donde el banner se oculta.
   */
  private updateBannerSpace(): void {
    this.hasVisibleBanner =
      this.activeWorkout !== null &&
      !isWorkoutSessionRoute(this.currentUrl, this.activeWorkout.workoutId);
  }

  private refreshActiveWorkout(): void {
    // El layout solo existe en la zona autenticada, pero durante el logout la
    // navegación a /auth puede emitirse antes de destruirlo.
    if (this.router.url.startsWith('/auth')) {
      return;
    }

    this.activeWorkoutService
      .refresh()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }
}
