import {
  AfterViewInit,
  Directive,
  ElementRef,
  NgZone,
  OnDestroy,
  inject,
} from '@angular/core';

/**
 * Región desplazable accesible — ANG-024 (T-ANG024-03, D1).
 *
 * No crea scroll: la región ya lo recibe por CSS en el modo viewport. La
 * directiva añade `tabindex="0"` **solo** cuando el host desborda de verdad y
 * lo retira cuando deja de hacerlo (móvil, emergencia o contenido que cabe),
 * para no introducir paradas de tabulación vacías.
 *
 * No atrapa el foco, no intercepta teclas y no altera el orden interno. Las
 * plantillas declaran el `role="region"` y el `aria-label` estable de cada
 * región; el foco visible lo aporta la regla global de `styles.scss`.
 */
@Directive({
  selector: '[appScrollableRegion]',
  standalone: true,
})
export class ScrollableRegionDirective implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly ngZone = inject(NgZone);

  private resizeObserver?: ResizeObserver;
  private mutationObserver?: MutationObserver;
  private frameId: number | null = null;
  private appliedTabindex = false;
  private listening = false;

  private readonly onWindowResize = (): void => this.schedule();

  ngAfterViewInit(): void {
    const element = this.host.nativeElement;

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.schedule());
      this.resizeObserver.observe(element);
    }

    if (typeof MutationObserver !== 'undefined') {
      this.mutationObserver = new MutationObserver(() => this.schedule());
      this.mutationObserver.observe(element, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden'],
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onWindowResize);
      this.listening = true;
    }

    this.schedule();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.mutationObserver?.disconnect();
    this.mutationObserver = undefined;

    if (this.listening) {
      window.removeEventListener('resize', this.onWindowResize);
      this.listening = false;
    }

    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }

  /**
   * Recalcula el estado del host de forma inmediata. Expuesto para pruebas;
   * el uso normal pasa por los observadores y el `requestAnimationFrame`.
   */
  refresh(): void {
    const element = this.host.nativeElement;

    if (!this.isScrollable(element)) {
      this.removeTabindex(element);
      return;
    }

    if (element.hasAttribute('tabindex')) {
      // Un `tabindex` propio de la plantilla (por ejemplo, el carrusel) manda.
      return;
    }

    element.setAttribute('tabindex', '0');
    this.appliedTabindex = true;
  }

  private schedule(): void {
    if (this.frameId !== null) {
      return;
    }

    this.frameId = requestAnimationFrame(() => {
      this.frameId = null;
      this.ngZone.run(() => this.refresh());
    });
  }

  private isScrollable(element: HTMLElement): boolean {
    const style = getComputedStyle(element);
    const overflowY = style.overflowY;
    const canScroll = overflowY === 'auto' || overflowY === 'scroll';

    return canScroll && element.scrollHeight > element.clientHeight + 1;
  }

  private removeTabindex(element: HTMLElement): void {
    if (this.appliedTabindex && element.getAttribute('tabindex') === '0') {
      element.removeAttribute('tabindex');
    }

    this.appliedTabindex = false;
  }
}
