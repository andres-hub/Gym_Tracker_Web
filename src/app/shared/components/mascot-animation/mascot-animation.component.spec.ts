import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  MASCOT_ANIMATION_STATES,
  MascotAnimationComponent,
} from './mascot-animation.component';

/**
 * Spec de la mascota decorativa — ANG-015.
 *
 * Verifica el ciclo de cinco estados mediante `advance()`, las poses runtime
 * usadas, la ausencia de peticiones y la degradación con
 * `prefers-reduced-motion`. El temporizador real corre fuera de la zona de
 * Angular y se limpia al destruir el componente.
 */
describe('MascotAnimationComponent', () => {
  let fixture: ComponentFixture<MascotAnimationComponent>;
  let component: MascotAnimationComponent;
  let http: HttpTestingController;

  function create(): void {
    fixture = TestBed.createComponent(MascotAnimationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function matchesReducedMotion(): void {
    spyOn(window, 'matchMedia').and.returnValue({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    } as unknown as MediaQueryList);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MascotAnimationComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('empieza en idle con la pose standing y es decorativa', () => {
    create();

    expect(component.state).toBe('idle');
    expect(component.basePose).toBe('/assets/mascot/mascot-standing.png');
    expect(component.overlayPose).toBeNull();

    const host = fixture.nativeElement.querySelector('.mascot-animation') as HTMLElement;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.getAttribute('data-state')).toBe('idle');

    const images = fixture.nativeElement.querySelectorAll('img') as NodeListOf<HTMLImageElement>;
    expect(images.length).toBe(1);
    expect(images[0].getAttribute('src')).toBe('/assets/mascot/mascot-standing.png');
    expect(images[0].getAttribute('alt')).toBe('');

    fixture.destroy();
  });

  it('recorre los cinco estados y vuelve a idle', () => {
    create();

    const seen = [component.state];
    for (let index = 1; index < MASCOT_ANIMATION_STATES.length; index += 1) {
      component.advance();
      fixture.detectChanges();
      seen.push(component.state);
    }

    expect(seen).toEqual([...MASCOT_ANIMATION_STATES]);
    expect(component.state).toBe('workout');

    component.advance();
    fixture.detectChanges();
    expect(component.state).toBe('idle');

    fixture.destroy();
  });

  it('usa solo las tres poses runtime y crossfade en greeting/transformation', () => {
    create();
    expect(component.basePose).toBe('/assets/mascot/mascot-standing.png');

    component.advance();
    fixture.detectChanges();
    expect(component.state).toBe('greeting');
    expect(component.basePose).toBe('/assets/mascot/mascot-arms-crossed.png');
    expect(component.overlayPose).toBe('/assets/mascot/mascot-thumbs-up.png');

    component.advance();
    fixture.detectChanges();
    expect(component.state).toBe('transformation');
    expect(component.basePose).toBe('/assets/mascot/mascot-standing.png');
    expect(component.overlayPose).toBe('/assets/mascot/mascot-thumbs-up.png');

    component.advance();
    fixture.detectChanges();
    expect(component.state).toBe('celebration');
    expect(component.basePose).toBe('/assets/mascot/mascot-thumbs-up.png');
    expect(component.overlayPose).toBeNull();

    component.advance();
    fixture.detectChanges();
    expect(component.state).toBe('workout');
    expect(component.basePose).toBe('/assets/mascot/mascot-standing.png');

    fixture.destroy();
  });

  it('usa un escenario más grande y proporcionado sin alterar el resto de la animación', () => {
    create();

    const stage = fixture.nativeElement.querySelector(
      '.mascot-animation__stage',
    ) as HTMLElement;
    const rect = stage.getBoundingClientRect();
    expect(rect.width).toBeGreaterThanOrEqual(136);
    expect(rect.height).toBeGreaterThanOrEqual(136);
    expect(rect.width).toBe(rect.height);

    const layer = fixture.nativeElement.querySelector(
      '.mascot-animation__layer--base',
    ) as HTMLElement;
    expect(layer.getBoundingClientRect().width).toBe(stage.getBoundingClientRect().width);

    fixture.destroy();
  });

  it('con movimiento reducido queda en idle sin ciclo ni animación', () => {
    matchesReducedMotion();
    create();

    expect(component.reducedMotion).toBeTrue();
    expect(component.state).toBe('idle');

    component.advance();
    component.advance();
    fixture.detectChanges();
    expect(component.state).toBe('idle');

    fixture.destroy();
  });

  it('no ejecuta peticiones HTTP', () => {
    create();
    component.advance();
    fixture.detectChanges();

    expect(component.state).toBe('greeting');
    http.expectNone(() => true);
    fixture.destroy();
  });
});
