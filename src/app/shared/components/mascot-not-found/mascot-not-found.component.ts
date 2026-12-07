import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  inject,
  viewChild,
} from '@angular/core';

/**
 * Mascota animada de la página 404 — ANG-022.
 *
 * Cuatro capas sobre el mismo encuadre 1024×1536:
 * - A `mascot-front-down.png` (brazos abajo, reutilizada).
 * - B `mascot-notfound-mid.png` (brazos subidos, `plus-lighter`).
 * - C `mascot-notfound-doubt.png` (duda, `plus-lighter`).
 * - D `mascot-notfound-question.png` (signo «?» recortado, transformaciones propias).
 *
 * La línea de tiempo es **CSS**: ciclo de 6 s, `ease-in-out`, infinito y sin
 * costura (D1). El único JavaScript es de orquestación:
 * 1. `ngAfterViewInit` espera a que las cuatro capas estén decodificadas y
 *    añade `--ready`, que arranca las cuatro animaciones a la vez. Si una
 *    falla, no se anima: se conserva A y la capa rota se oculta.
 * 2. `visibilitychange` con `document.hidden` añade `--paused`
 *    (`animation-play-state: paused`); al volver, las animaciones continúan
 *    desde el mismo punto (D6). Sin controles, reloj propio ni timers.
 *
 * `prefers-reduced-motion: reduce` se resuelve solo en CSS (pose de duda +
 * «?» estáticos, D4). El componente no conoce el tema: `plus-lighter` se
 * aplica en claro y oscuro (D5). La caja, el tamaño y la sombra los define
 * `.not-found__mascot` en la 404 (D7).
 */
@Component({
  selector: 'app-mascot-not-found',
  standalone: true,
  templateUrl: './mascot-not-found.component.html',
  styleUrl: './mascot-not-found.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
  },
})
export class MascotNotFoundComponent implements AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly document = inject(DOCUMENT);

  private readonly down = viewChild.required<ElementRef<HTMLImageElement>>('down');
  private readonly mid = viewChild.required<ElementRef<HTMLImageElement>>('mid');
  private readonly doubt = viewChild.required<ElementRef<HTMLImageElement>>('doubt');
  private readonly question =
    viewChild.required<ElementRef<HTMLImageElement>>('question');

  private destroyed = false;

  /** Las cuatro capas están decodificadas: arranca la línea de tiempo CSS. */
  ready = false;

  /**
   * Pestaña oculta: la línea de tiempo se pausa y se reanuda en el mismo
   * punto. Se inicializa con `document.hidden` para cubrir el montaje con la
   * pestaña ya oculta.
   */
  paused = this.document.hidden;

  ngAfterViewInit(): void {
    const images = [
      this.down().nativeElement,
      this.mid().nativeElement,
      this.doubt().nativeElement,
      this.question().nativeElement,
    ];

    void Promise.all(images.map((image) => this.decodeImage(image)))
      .then((results) => {
        if (this.destroyed || results.some((decoded) => !decoded)) {
          return;
        }
        this.ready = true;
        this.cdr.markForCheck();
      })
      .catch(() => undefined);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.paused = this.document.hidden;
    this.cdr.markForCheck();
  }

  /**
   * Una capa que no carga se oculta para no mostrar el icono de imagen rota.
   * La compuerta de `--ready` no se abre si la decodificación falla.
   */
  onLayerError(event: Event): void {
    const target = event.target as HTMLElement | null;
    target?.classList.add('mascot-not-found__broken');
  }

  /** Espera a que la imagen esté cargada y decodificada, sin lanzar errores. */
  private async decodeImage(image: HTMLImageElement): Promise<boolean> {
    if (image.complete) {
      // Ya resuelta: si no tiene píxeles, la carga falló antes de este punto.
      if (image.naturalWidth === 0) {
        return false;
      }
    } else if (!(await this.waitForLoad(image))) {
      return false;
    }

    if (typeof image.decode !== 'function') {
      return true;
    }

    try {
      await image.decode();
      return true;
    } catch {
      return false;
    }
  }

  /** Respaldo sin temporizadores: `load` o `error` del propio `<img>`. */
  private waitForLoad(image: HTMLImageElement): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const onLoad = (): void => {
        cleanup();
        resolve(true);
      };
      const onError = (): void => {
        cleanup();
        resolve(false);
      };
      const cleanup = (): void => {
        image.removeEventListener('load', onLoad);
        image.removeEventListener('error', onError);
      };

      image.addEventListener('load', onLoad, { once: true });
      image.addEventListener('error', onError, { once: true });
    });
  }
}
