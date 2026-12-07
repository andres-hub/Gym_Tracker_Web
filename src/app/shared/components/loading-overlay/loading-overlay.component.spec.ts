import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LoadingService } from '../../../core/services/loading.service';
import { LoadingOverlayComponent } from './loading-overlay.component';

/**
 * Spec de `LoadingOverlayComponent` (ANG-023, D2/D3/D7).
 *
 * Cubre la estructura de la escena, la barra y el texto, el velo oscuro, el
 * tamaño de la escena y de la barra, los atributos de las capas, el estado
 * ARIA, el bloqueo de puntero, la ausencia de enfocables y de rol de diálogo,
 * y los valores de animación/reduced motion del CSS.
 */
describe('LoadingOverlayComponent', () => {
  let fixture: ComponentFixture<LoadingOverlayComponent>;
  let visible: WritableSignal<boolean>;
  let host: HTMLElement;

  beforeEach(async () => {
    visible = signal(false);

    await TestBed.configureTestingModule({
      imports: [LoadingOverlayComponent],
      providers: [
        { provide: LoadingService, useValue: { visible: visible.asReadonly() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoadingOverlayComponent);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  function overlay(): HTMLElement {
    return host.querySelector('.loading-overlay') as HTMLElement;
  }

  function stylesText(): string {
    return Array.from(document.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');
  }

  it('empieza oculto, sin anunciarse y sin bloquear el puntero', () => {
    expect(host.classList.contains('loading-overlay-host--visible')).toBeFalse();
    expect(overlay().getAttribute('aria-hidden')).toBe('true');
    expect(overlay().hasAttribute('aria-busy')).toBeFalse();

    const computed = getComputedStyle(host);
    expect(computed.position).toBe('fixed');
    expect(computed.top).toBe('0px');
    expect(computed.right).toBe('0px');
    expect(computed.bottom).toBe('0px');
    expect(computed.left).toBe('0px');
    expect(computed.zIndex).toBe('950');
    expect(computed.backgroundColor).toBe('rgba(5, 10, 18, 0.4)');
    expect(computed.visibility).toBe('hidden');
    expect(computed.pointerEvents).toBe('none');
  });

  it('al ser visible expone estado ARIA, texto real y bloquea clics', () => {
    visible.set(true);
    fixture.detectChanges();

    expect(host.classList.contains('loading-overlay-host--visible')).toBeTrue();
    expect(overlay().getAttribute('role')).toBe('status');
    expect(overlay().getAttribute('aria-live')).toBe('polite');
    expect(overlay().getAttribute('aria-atomic')).toBe('true');
    expect(overlay().getAttribute('aria-busy')).toBe('true');
    expect(overlay().hasAttribute('aria-hidden')).toBeFalse();
    expect(overlay().querySelector('.loading-overlay__label')?.textContent?.trim()).toBe(
      'Cargando',
    );

    const computed = getComputedStyle(host);
    expect(computed.visibility).toBe('visible');
    expect(computed.pointerEvents).toBe('auto');
  });

  it('vuelve a ocultarse y libera el puntero al terminar la carga', () => {
    visible.set(true);
    fixture.detectChanges();
    visible.set(false);
    fixture.detectChanges();

    expect(host.classList.contains('loading-overlay-host--visible')).toBeFalse();
    expect(overlay().getAttribute('aria-hidden')).toBe('true');
    expect(overlay().hasAttribute('aria-busy')).toBeFalse();
    expect(getComputedStyle(host).pointerEvents).toBe('none');
  });

  it('compone las dos capas autorizadas con los atributos de precarga pasiva', () => {
    const images = Array.from(host.querySelectorAll('img'));

    expect(images.length).toBe(2);
    expect(images.map((image) => image.getAttribute('src'))).toEqual([
      '/assets/mascot/mascot-loading-base.png',
      '/assets/mascot/mascot-loading-glow.png',
    ]);

    for (const image of images) {
      expect(image.getAttribute('width')).toBe('1024');
      expect(image.getAttribute('height')).toBe('1536');
      expect(image.getAttribute('alt')).toBe('');
      expect(image.getAttribute('aria-hidden')).toBe('true');
      expect(image.getAttribute('decoding')).toBe('async');
      expect(image.getAttribute('loading')).toBe('eager');
      expect(image.getAttribute('fetchpriority')).toBe('low');
      expect(image.getAttribute('draggable')).toBe('false');
    }

    expect(host.querySelector('.loading-overlay__scene')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(host.querySelector('.loading-overlay__bar')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('no contiene elementos enfocables ni rol de diálogo', () => {
    expect(host.querySelectorAll('a, button, input, select, textarea').length).toBe(0);
    expect(host.querySelectorAll('[tabindex], [contenteditable]').length).toBe(0);
    expect(host.querySelector('[role="dialog"], [aria-modal]')).toBeNull();
    expect(host.hasAttribute('tabindex')).toBeFalse();
  });

  it('escala la mascota y la barra con el velo suave sin desbordar', () => {
    const scene = host.querySelector('.loading-overlay__scene') as HTMLElement;
    const bar = host.querySelector('.loading-overlay__bar') as HTMLElement;
    const css = stylesText();

    expect(css).toContain('clamp(11rem, 30vw, 18rem)');
    expect(css).toContain('min(20rem, 80vw)');

    const hostStyle = getComputedStyle(host);
    expect(hostStyle.backgroundColor).toBe('rgba(5, 10, 18, 0.4)');
    expect(hostStyle.zIndex).toBe('950');

    expect(scene.getBoundingClientRect().width).toBeLessThanOrEqual(window.innerWidth);
    expect(bar.getBoundingClientRect().width).toBeLessThanOrEqual(window.innerWidth);
  });

  it('define las animaciones del preview con sus duraciones', () => {
    const css = stylesText();

    expect(css).toContain('mascot-loading-pulse');
    expect(css).toContain('mascot-loading-breathe');
    expect(css).toContain('mascot-loading-bar');
    expect(css).toContain('2.6s');
    expect(css).toContain('3.12s');
    expect(css).toContain('1.4s');
    expect(css).toContain('3.12s ease-in-out infinite');
  });

  it('incluye el estado de movimiento reducido con glow estático', () => {
    const css = stylesText();

    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('animation: none');
    expect(css).toContain('opacity: 0.65');
  });
});
