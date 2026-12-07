import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MascotNotFoundComponent } from './mascot-not-found.component';

/**
 * Spec de la mascota animada de la 404 — ANG-022.
 *
 * Cubre las cuatro capas decorativas (assets, encuadre, atributos y
 * prioridades), la compuerta de decodificación (`--ready`), la pausa por
 * pestaña oculta (`--paused`), el error de carga, la destrucción segura, el
 * estado de movimiento reducido y la ausencia de controles y de HTTP.
 * No depende de tiempos reales: `decode()` se sustituye por un stub y los
 * eventos `load`/`error` se despachan de forma síncrona.
 */
describe('MascotNotFoundComponent', () => {
  let fixture: ComponentFixture<MascotNotFoundComponent>;
  let component: MascotNotFoundComponent;
  let http: HttpTestingController;
  let decodeSpy: jasmine.Spy<() => Promise<void>>;
  let hiddenValue = false;

  beforeEach(async () => {
    hiddenValue = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hiddenValue,
    });

    decodeSpy = spyOn(HTMLImageElement.prototype, 'decode').and.returnValue(
      Promise.resolve(),
    );

    await TestBed.configureTestingModule({
      imports: [MascotNotFoundComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'hidden');
    http.verify();
  });

  function create(): void {
    fixture = TestBed.createComponent(MascotNotFoundComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function layers(): HTMLImageElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('img'));
  }

  function container(): HTMLElement {
    return fixture.nativeElement.querySelector('.mascot-not-found') as HTMLElement;
  }

  function sign(): HTMLImageElement {
    return fixture.nativeElement.querySelector(
      '.mascot-not-found__sign',
    ) as HTMLImageElement;
  }

  /** Simula la carga/decodificación de las cuatro capas y estabiliza la vista. */
  async function settleImages(): Promise<void> {
    for (const image of layers()) {
      image.dispatchEvent(new Event('load'));
    }
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('monta cuatro capas decorativas con el encuadre, atributos y prioridades', () => {
    create();

    const [down, mid, doubt, question] = layers();

    expect(layers().length).toBe(4);
    expect(down.getAttribute('src')).toBe('/assets/mascot/mascot-front-down.png');
    expect(mid.getAttribute('src')).toBe(
      '/assets/mascot/mascot-notfound-mid.png',
    );
    expect(doubt.getAttribute('src')).toBe(
      '/assets/mascot/mascot-notfound-doubt.png',
    );
    expect(question.getAttribute('src')).toBe(
      '/assets/mascot/mascot-notfound-question.png',
    );

    for (const layer of [down, mid, doubt, question]) {
      expect(layer.getAttribute('alt')).toBe('');
      expect(layer.getAttribute('aria-hidden')).toBe('true');
      expect(layer.getAttribute('decoding')).toBe('async');
      expect(layer.getAttribute('loading')).toBe('eager');
      expect(layer.getAttribute('draggable')).toBe('false');
    }

    for (const pose of [down, mid, doubt]) {
      expect(pose.getAttribute('width')).toBe('1024');
      expect(pose.getAttribute('height')).toBe('1536');
    }

    expect(question.getAttribute('width')).toBe('143');
    expect(question.getAttribute('height')).toBe('192');
    expect(question.classList).toContain('mascot-not-found__sign');
    expect(question.classList).not.toContain('mascot-not-found__layer');

    expect(down.getAttribute('fetchpriority')).toBe('high');
    for (const layer of [mid, doubt, question]) {
      expect(layer.getAttribute('fetchpriority')).toBe('low');
    }

    fixture.destroy();
  });

  it('mantiene host y contenedor decorativos, sin roles ni elementos enfocables', () => {
    create();

    const host = fixture.nativeElement as HTMLElement;
    const decorator = container();

    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(decorator.getAttribute('aria-hidden')).toBe('true');
    expect(host.hasAttribute('role')).toBeFalse();
    expect(decorator.hasAttribute('role')).toBeFalse();
    expect(
      decorator.querySelectorAll(
        'a, button, input, select, textarea, [tabindex], [contenteditable="true"]',
      ).length,
    ).toBe(0);

    fixture.destroy();
  });

  it('empieza sin clases de arranque ni pausa, con A como capa visible', () => {
    create();

    expect(component.ready).toBeFalse();
    expect(component.paused).toBeFalse();
    expect(container().classList).not.toContain('mascot-not-found--ready');
    expect(container().classList).not.toContain('mascot-not-found--paused');
    expect(getComputedStyle(layers()[0]).opacity).toBe('1');
    expect(getComputedStyle(layers()[1]).opacity).toBe('0');

    fixture.destroy();
  });

  it('arranca la línea de tiempo tras decodificar las cuatro capas', async () => {
    create();

    await settleImages();

    expect(decodeSpy).toHaveBeenCalledTimes(4);
    expect(component.ready).toBeTrue();
    expect(container().classList).toContain('mascot-not-found--ready');

    const [down, mid, doubt, question] = layers();
    expect(getComputedStyle(down).animationName).toContain('mascot-notfound-down');
    expect(getComputedStyle(mid).animationName).toContain('mascot-notfound-mid');
    expect(getComputedStyle(doubt).animationName).toContain(
      'mascot-notfound-doubt',
    );
    expect(getComputedStyle(question).animationName).toContain(
      'mascot-notfound-sign',
    );

    for (const layer of layers()) {
      const style = getComputedStyle(layer);
      expect(style.animationDuration).toBe('6s');
      expect(style.animationTimingFunction).toBe('ease-in-out');
      expect(style.animationIterationCount).toBe('infinite');
    }

    fixture.destroy();
  });

  it('aplica plus-lighter en B/C, isolation, aspect-ratio y la caja del signo', async () => {
    create();
    await settleImages();

    const [down, mid, doubt] = layers();
    const question = sign();
    const host = fixture.nativeElement as HTMLElement;

    expect(getComputedStyle(mid).mixBlendMode).toBe('plus-lighter');
    expect(getComputedStyle(doubt).mixBlendMode).toBe('plus-lighter');
    expect(getComputedStyle(down).mixBlendMode).toBe('normal');
    expect(getComputedStyle(question).mixBlendMode).toBe('normal');
    expect(getComputedStyle(container()).isolation).toBe('isolate');

    expect(getComputedStyle(host).display).toBe('block');

    const signStyle = getComputedStyle(question);
    const containerWidth = parseFloat(getComputedStyle(container()).width);
    const signWidth = parseFloat(signStyle.width);
    const signLeft = parseFloat(signStyle.left);

    expect(signWidth).not.toBe(0);
    expect(signWidth / containerWidth).toBeCloseTo(0.13965, 3);
    expect(signLeft / containerWidth).toBeCloseTo(0.55176, 3);
    expect(signStyle.transformOrigin).not.toBe('0px 0px');

    fixture.destroy();
  });

  it('pausa las cuatro animaciones con la pestaña oculta y reanuda sin reiniciar', async () => {
    create();
    await settleImages();

    hiddenValue = true;
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();

    expect(component.paused).toBeTrue();
    expect(container().classList).toContain('mascot-not-found--paused');
    for (const layer of layers()) {
      expect(getComputedStyle(layer).animationPlayState).toBe('paused');
    }

    hiddenValue = false;
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();

    expect(component.paused).toBeFalse();
    expect(container().classList).not.toContain('mascot-not-found--paused');
    for (const layer of layers()) {
      expect(getComputedStyle(layer).animationPlayState).toBe('running');
    }

    fixture.destroy();
  });

  it('nace pausado si la pestaña ya está oculta al montar', () => {
    hiddenValue = true;

    create();

    expect(component.paused).toBeTrue();
    expect(container().classList).toContain('mascot-not-found--paused');

    fixture.destroy();
  });

  it('si una capa falla no arranca, la oculta y no lanza errores', async () => {
    // Fuerza el camino de `load`/`error` aunque el navegador ya tenga la
    // imagen en caché (`complete === true`).
    spyOnProperty(HTMLImageElement.prototype, 'complete', 'get').and.returnValue(
      false,
    );

    create();

    const [down, mid, doubt, question] = layers();
    down.dispatchEvent(new Event('load'));
    mid.dispatchEvent(new Event('error'));
    doubt.dispatchEvent(new Event('load'));
    question.dispatchEvent(new Event('load'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.ready).toBeFalse();
    expect(container().classList).not.toContain('mascot-not-found--ready');
    expect(mid.classList).toContain('mascot-not-found__broken');
    expect(getComputedStyle(mid).visibility).toBe('hidden');

    fixture.destroy();
  });

  it('ignora la decodificación que termina después de destruirse', async () => {
    create();
    const [down] = layers();

    fixture.destroy();
    down.dispatchEvent(new Event('load'));
    await Promise.resolve();
    await Promise.resolve();

    expect(component.ready).toBeFalse();
  });

  it('define en CSS el estado reducido y los porcentajes del signo', () => {
    create();

    const mascotStyles = Array.from(document.head.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .filter((text) => text.includes('mascot-not-found'));

    expect(mascotStyles.length).toBeGreaterThan(0);
    expect(
      mascotStyles.some((text) => text.includes('prefers-reduced-motion: reduce')),
    ).toBeTrue();
    expect(
      mascotStyles.some((text) => /animation:\s*none\s*!important/.test(text)),
    ).toBeTrue();
    expect(mascotStyles.some((text) => text.includes('plus-lighter'))).toBeTrue();
    expect(mascotStyles.some((text) => text.includes('55.176%'))).toBeTrue();

    fixture.destroy();
  });

  it('no renderiza controles de reproducción', () => {
    create();

    expect(container().querySelectorAll('button, input, [role="button"]').length).toBe(0);

    fixture.destroy();
  });

  it('no ejecuta peticiones HTTP propias', () => {
    create();

    expect(component).toBeTruthy();
    http.expectNone(() => true);
    fixture.destroy();
  });
});
