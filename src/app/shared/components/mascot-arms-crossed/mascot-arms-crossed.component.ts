import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  inject,
  viewChild,
} from '@angular/core';

/**
 * Mascota decorativa de dos poses — ANG-020 y ANG-021.
 *
 * Funde dos poses del mismo encuadre (pose inferior → pose superior) con una
 * línea de tiempo **CSS** de una sola iteración. Al terminar queda fijada la
 * pose superior. No hay bucle, retorno, controles ni pausa.
 *
 * - Uso de login (ANG-020): `app-mascot-arms-crossed` con los valores por
 *   defecto (brazos abajo → brazos cruzados, 1,54 s + 0,91 s).
 * - Uso de registro (ANG-021): alias `app-mascot-two-pose` con el par del
 *   pulgar y 0,84 s + 0,72 s.
 *
 * El único JavaScript es de orquestación:
 * 1. `ngAfterViewInit` espera a que ambas poses estén decodificadas; si lo
 *    consigue, añade `--ready` y arranca la animación CSS. Si una falla, se
 *    conserva la pose inferior y no se anima (decorativo, sin mensajes).
 * 2. `(animationend)` de la capa superior añade `--settled`, que retira la
 *    animación y fija las opacidades finales: no queda composición sostenida.
 *
 * `prefers-reduced-motion: reduce` se resuelve solo en CSS (pose superior
 * estática). El componente no conoce el tema: `plus-lighter` se aplica en
 * claro y oscuro (D5). La caja y la posición las define el layout (D7).
 */
@Component({
  selector: 'app-mascot-arms-crossed, app-mascot-two-pose',
  standalone: true,
  templateUrl: './mascot-arms-crossed.component.html',
  styleUrl: './mascot-arms-crossed.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MascotArmsCrossedComponent implements AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly down = viewChild.required<ElementRef<HTMLImageElement>>('down');
  private readonly up = viewChild.required<ElementRef<HTMLImageElement>>('up');

  private destroyed = false;

  /** Pose inferior (capa A). Por defecto, la de login (ANG-020). */
  @Input() downSrc = '/assets/mascot/mascot-front-down.png';

  /** Pose superior (capa B). Por defecto, la de login (ANG-020). */
  @Input() upSrc = '/assets/mascot/mascot-front-arms-crossed.png';

  /** Retardo inicial. Por defecto, el de login (ANG-020). */
  @Input() delay = '1.54s';

  /** Duración del fundido. Por defecto, la de login (ANG-020). */
  @Input() duration = '0.91s';

  /** Ambas poses decodificadas: la capa superior puede empezar su fundido. */
  ready = false;

  /** Fin de la animación: estado superior permanente, sin animación activa. */
  settled = false;

  ngAfterViewInit(): void {
    const down = this.down().nativeElement;
    const up = this.up().nativeElement;

    void Promise.all([this.decodeImage(down), this.decodeImage(up)])
      .then(([downReady, upReady]) => {
        if (this.destroyed || !downReady || !upReady) {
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

  /**
   * Fin del fundido: fija la pose superior y retira la animación. Se atiende
   * solo el evento de la capa superior, identificado por `event.target`; así no
   * se depende del nombre del keyframe (Angular lo prefija al encapsular CSS)
   * ni del uso concreto (cruce de brazos o pulgar arriba).
   */
  onAnimationEnd(event: AnimationEvent): void {
    if (this.settled || event.target !== this.up().nativeElement) {
      return;
    }
    this.settled = true;
    this.cdr.markForCheck();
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
