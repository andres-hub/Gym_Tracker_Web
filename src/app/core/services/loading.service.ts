import { Injectable, NgZone, OnDestroy, Signal, inject, signal } from '@angular/core';

/**
 * Retardo antes de mostrar el overlay global (ajuste ANG-023).
 *
 * Es `0` a propósito: el usuario espera ver el overlay en **todas** las
 * peticiones al backend, incluidas las rápidas. Sin retardo anti-parpadeo, el
 * overlay aparece desde la primera petición.
 */
export const LOADING_SHOW_DELAY_MS = 0;

/**
 * Tiempo mínimo que el overlay permanece visible una vez mostrado (D4).
 *
 * 600 ms permiten percibirlo sin que la app se sienta lenta.
 */
export const LOADING_MIN_VISIBLE_MS = 600;

/**
 * Estado global de carga por peticiones HTTP concurrentes (ANG-023, D1/D4).
 *
 * - Cuenta peticiones con un contador privado; `begin()` devuelve una liberación
 *   idempotente para que cada petición descuente exactamente una vez.
 * - Muestra el overlay desde la primera petición: con
 *   `LOADING_SHOW_DELAY_MS = 0` se enciende de inmediato, sin esperar al timer.
 * - Una vez visible lo mantiene al menos `LOADING_MIN_VISIBLE_MS`, de modo que
 *   una respuesta rápida también se percibe sin parpadear.
 * - Una nueva petición durante el mínimo cancela la ocultación programada.
 * - Los timers se cancelan en `ngOnDestroy`; no hay persistencia ni estado de
 *   negocio, solo el número de peticiones en vuelo.
 */
@Injectable({ providedIn: 'root' })
export class LoadingService implements OnDestroy {
  private readonly zone = inject(NgZone);

  private readonly visibleState = signal(false);

  /** Estado visible del overlay, de solo lectura para los hosts. */
  readonly visible: Signal<boolean> = this.visibleState.asReadonly();

  private pending = 0;
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private shownAt = 0;

  /**
   * Incrementa el contador y devuelve una función de liberación idempotente.
   * Llamar dos veces a la misma función no descuenta dos veces.
   */
  begin(): () => void {
    this.pending += 1;
    this.cancelHide();

    if (!this.visibleState()) {
      if (LOADING_SHOW_DELAY_MS <= 0) {
        // Sin retardo: aparecer desde la primera petición, sin esperar al timer.
        this.show();
      } else if (this.showTimer === null) {
        this.showTimer = setTimeout(() => {
          this.showTimer = null;
          if (this.pending > 0) {
            this.show();
          }
        }, LOADING_SHOW_DELAY_MS);
      }
    }

    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      this.release();
    };
  }

  ngOnDestroy(): void {
    this.clearTimers();
    this.pending = 0;
    this.shownAt = 0;
    this.visibleState.set(false);
  }

  /** Descuenta una petición y decide si el overlay debe ocultarse. */
  private release(): void {
    if (this.pending > 0) {
      this.pending -= 1;
    }

    if (this.pending > 0) {
      return;
    }

    // Todavía no se mostró: cancelar el retardo y no enseñar nada.
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
      return;
    }

    if (!this.visibleState()) {
      return;
    }

    const elapsed = Date.now() - this.shownAt;
    if (elapsed >= LOADING_MIN_VISIBLE_MS) {
      this.hide();
      return;
    }

    if (this.hideTimer === null) {
      this.hideTimer = setTimeout(() => {
        this.hideTimer = null;
        if (this.pending === 0) {
          this.hide();
        }
      }, LOADING_MIN_VISIBLE_MS - elapsed);
    }
  }

  private show(): void {
    this.zone.run(() => {
      this.shownAt = Date.now();
      this.visibleState.set(true);
    });
  }

  private hide(): void {
    this.zone.run(() => {
      this.visibleState.set(false);
    });
  }

  private cancelHide(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private clearTimers(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
    this.cancelHide();
  }
}
