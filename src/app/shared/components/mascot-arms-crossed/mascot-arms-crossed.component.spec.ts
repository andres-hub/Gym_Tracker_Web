import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MascotArmsCrossedComponent } from './mascot-arms-crossed.component';

/**
 * Spec de la mascota animada de dos poses — ANG-020 / ANG-021.
 *
 * Verifica las dos capas decorativas, los valores por defecto de login, las
 * entradas de registro, la compuerta de decodificación (`--ready`), el estado
 * final tras `animationend` de la capa superior (`--settled`), el error de
 * carga, la destrucción segura y que la línea de tiempo CSS es de una sola
 * iteración. No depende de tiempos reales ni de la red: `decode()` se sustituye
 * por un stub y los eventos `load` se despachan de forma síncrona.
 */
describe('MascotArmsCrossedComponent', () => {
  let fixture: ComponentFixture<MascotArmsCrossedComponent>;
  let component: MascotArmsCrossedComponent;
  let http: HttpTestingController;
  let decodeSpy: jasmine.Spy<() => Promise<void>>;

  beforeEach(async () => {
    decodeSpy = spyOn(HTMLImageElement.prototype, 'decode').and.returnValue(
      Promise.resolve(),
    );

    await TestBed.configureTestingModule({
      imports: [MascotArmsCrossedComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  function create(): void {
    fixture = TestBed.createComponent(MascotArmsCrossedComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function layers(): HTMLImageElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('img'));
  }

  function container(): HTMLElement {
    return fixture.nativeElement.querySelector('.mascot-arms-crossed') as HTMLElement;
  }

  /** Simula la carga/decodificación de ambas poses y estabiliza la vista. */
  async function settleImages(): Promise<void> {
    for (const image of layers()) {
      image.dispatchEvent(new Event('load'));
    }
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function animationEnd(animationName: string): AnimationEvent {
    return new AnimationEvent('animationend', { animationName });
  }

  it('monta dos capas decorativas con el encuadre y la prioridad del plan', () => {
    create();

    const [down, up] = layers();

    expect(layers().length).toBe(2);
    expect(down.getAttribute('src')).toBe('/assets/mascot/mascot-front-down.png');
    expect(up.getAttribute('src')).toBe(
      '/assets/mascot/mascot-front-arms-crossed.png',
    );

    for (const layer of [down, up]) {
      expect(layer.getAttribute('alt')).toBe('');
      expect(layer.getAttribute('aria-hidden')).toBe('true');
      expect(layer.getAttribute('width')).toBe('1024');
      expect(layer.getAttribute('height')).toBe('1536');
      expect(layer.getAttribute('decoding')).toBe('async');
      expect(layer.getAttribute('loading')).toBe('eager');
      expect(layer.getAttribute('draggable')).toBe('false');
    }

    expect(down.getAttribute('fetchpriority')).toBe('high');
    expect(up.hasAttribute('fetchpriority')).toBeFalse();

    const decorator = container();
    expect(decorator.getAttribute('aria-hidden')).toBe('true');
    expect(decorator.hasAttribute('role')).toBeFalse();
    expect(
      decorator.querySelectorAll(
        'a, button, input, select, textarea, [tabindex], [contenteditable="true"]',
      ).length,
    ).toBe(0);

    fixture.destroy();
  });

  it('conserva los valores por defecto de login (ANG-020)', () => {
    create();

    expect(component.downSrc).toBe('/assets/mascot/mascot-front-down.png');
    expect(component.upSrc).toBe('/assets/mascot/mascot-front-arms-crossed.png');
    expect(component.delay).toBe('1.54s');
    expect(component.duration).toBe('0.91s');

    fixture.destroy();
  });

  it('empieza con la pose inferior, sin clases de arranque ni fin', () => {
    create();

    expect(component.ready).toBeFalse();
    expect(component.settled).toBeFalse();
    expect(container().classList).not.toContain('mascot-arms-crossed--ready');
    expect(container().classList).not.toContain('mascot-arms-crossed--settled');

    fixture.destroy();
  });

  it('añade --ready cuando ambas poses están decodificadas', async () => {
    create();

    await settleImages();

    expect(decodeSpy).toHaveBeenCalledTimes(2);
    expect(component.ready).toBeTrue();
    expect(container().classList).toContain('mascot-arms-crossed--ready');

    fixture.destroy();
  });

  it('usa una sola iteración, fill-mode both y plus-lighter estático', async () => {
    create();
    await settleImages();

    const [down, up] = layers();
    const upStyle = getComputedStyle(up);
    const downStyle = getComputedStyle(down);

    expect(upStyle.animationName).toContain('mascot-cross-crossed');
    expect(downStyle.animationName).toContain('mascot-cross-down');
    expect(upStyle.animationIterationCount).toBe('1');
    expect(upStyle.animationFillMode).toBe('both');
    expect(upStyle.animationDuration).toBe('0.91s');
    expect(upStyle.animationDelay).toBe('1.54s');
    expect(upStyle.mixBlendMode).toBe('plus-lighter');
    expect(getComputedStyle(container()).isolation).toBe('isolate');

    fixture.destroy();
  });

  it('aplica las entradas de registro al par, al retardo y al fundido', async () => {
    fixture = TestBed.createComponent(MascotArmsCrossedComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput(
      'downSrc',
      '/assets/mascot/mascot-front-down.png',
    );
    fixture.componentRef.setInput(
      'upSrc',
      '/assets/mascot/mascot-front-thumbs-up.png',
    );
    fixture.componentRef.setInput('delay', '0.84s');
    fixture.componentRef.setInput('duration', '0.72s');
    fixture.detectChanges();

    await settleImages();

    const [down, up] = layers();
    expect(down.getAttribute('src')).toBe('/assets/mascot/mascot-front-down.png');
    expect(up.getAttribute('src')).toBe(
      '/assets/mascot/mascot-front-thumbs-up.png',
    );

    const upStyle = getComputedStyle(up);
    const downStyle = getComputedStyle(down);
    expect(upStyle.animationDelay).toBe('0.84s');
    expect(upStyle.animationDuration).toBe('0.72s');
    expect(downStyle.animationDelay).toBe('0.84s');
    expect(downStyle.animationDuration).toBe('0.72s');
    expect(component.ready).toBeTrue();

    fixture.destroy();
  });

  it('solo fija --settled con animationend de la capa superior', async () => {
    create();
    await settleImages();

    const [down, up] = layers();

    // Evento de otra capa: se ignora, aunque el nombre sea el del fundido.
    down.dispatchEvent(animationEnd('mascot-cross-crossed'));
    fixture.detectChanges();
    expect(component.settled).toBeFalse();
    expect(container().classList).not.toContain('mascot-arms-crossed--settled');

    // Evento de la capa superior: se acepta sin depender del nombre del keyframe.
    up.dispatchEvent(animationEnd('cualquier-animacion'));
    fixture.detectChanges();

    expect(component.settled).toBeTrue();
    expect(container().classList).toContain('mascot-arms-crossed--settled');
    expect(getComputedStyle(up).animationName).toBe('none');
    expect(getComputedStyle(up).opacity).toBe('1');
    expect(getComputedStyle(down).animationName).toBe('none');
    expect(getComputedStyle(down).opacity).toBe('0');

    fixture.destroy();
  });

  it('si una pose no decodifica no arranca ni lanza errores', async () => {
    decodeSpy.and.returnValue(Promise.reject(new Error('pose no disponible')));

    create();
    await settleImages();

    expect(component.ready).toBeFalse();
    expect(container().classList).not.toContain('mascot-arms-crossed--ready');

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
    expect(component.settled).toBeFalse();
  });

  it('define en CSS el estado de movimiento reducido sin animación', () => {
    create();

    const mascotStyles = Array.from(document.head.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .filter((text) => text.includes('mascot-arms-crossed'));

    expect(mascotStyles.length).toBeGreaterThan(0);
    expect(
      mascotStyles.some((text) => text.includes('prefers-reduced-motion: reduce')),
    ).toBeTrue();
    expect(
      mascotStyles.some((text) => /animation:[^;]*infinite/.test(text)),
    ).toBeFalse();

    fixture.destroy();
  });

  it('no ejecuta peticiones HTTP propias', () => {
    create();

    expect(component).toBeTruthy();
    http.expectNone(() => true);
    fixture.destroy();
  });
});
