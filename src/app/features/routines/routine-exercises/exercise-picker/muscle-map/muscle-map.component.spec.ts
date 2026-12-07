import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ResolvedZone } from '../muscle-zones';
import { ExerciseMuscleMapComponent } from './muscle-map.component';

function zone(
  zoneId: string,
  muscleId: string,
  view: 'front' | 'back',
  muscleSlug = muscleId,
): ResolvedZone {
  return {
    zoneId,
    view,
    muscleId,
    muscleName: muscleId,
    muscleSlug,
    shapes: [{ kind: 'ellipse', cx: 10, cy: 20, rx: 5, ry: 6 }],
  };
}

function setCoarsePointer(coarse: boolean): void {
  spyOn(window, 'matchMedia').and.callFake(
    (query: string) =>
      ({
        matches: coarse,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
}

describe('ExerciseMuscleMapComponent', () => {
  let fixture: ComponentFixture<ExerciseMuscleMapComponent>;
  let component: ExerciseMuscleMapComponent;

  const front = [zone('front-pectorales', 'm-pecho', 'front')];
  const back = [zone('back-gluteos', 'm-gluteos', 'back')];

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function images(): HTMLImageElement[] {
    return Array.from(host().querySelectorAll<HTMLImageElement>('.muscle-map__image'));
  }

  function zones(): SVGGElement[] {
    return Array.from(host().querySelectorAll<SVGGElement>('.muscle-map__zone'));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExerciseMuscleMapComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ExerciseMuscleMapComponent);
    component = fixture.componentInstance;
    component.frontZones = front;
    component.backZones = back;
    fixture.detectChanges();
  });

  it('muestra las dos vistas con sus dimensiones intrínsecas y la frontal activa', () => {
    const [frontImage, backImage] = images();

    expect(images().length).toBe(2);
    expect(frontImage.getAttribute('src')).toBe('assets/mascot/mascot-loading-base.png');
    expect(frontImage.getAttribute('width')).toBe('1024');
    expect(frontImage.getAttribute('height')).toBe('1536');
    expect(backImage.getAttribute('src')).toBe('assets/mascot/mascot-muscles-back.png');
    expect(backImage.getAttribute('width')).toBe('768');
    expect(backImage.getAttribute('height')).toBe('1152');
    expect(frontImage.classList).toContain('muscle-map__image--active');
    expect(backImage.classList).not.toContain('muscle-map__image--active');
  });

  it('cambia de imagen, viewBox y zonas al recibir la vista trasera', () => {
    component.view = 'back';
    fixture.detectChanges();

    const [frontImage, backImage] = images();
    expect(frontImage.classList).not.toContain('muscle-map__image--active');
    expect(backImage.classList).toContain('muscle-map__image--active');
    expect(host().querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 843 1264');
    expect(zones().length).toBe(1);
  });

  it('solo renderiza las zonas de la vista activa', () => {
    expect(zones().length).toBe(1);

    component.view = 'back';
    fixture.detectChanges();

    expect(zones().length).toBe(1);
    expect(zones()[0].querySelector('ellipse')).not.toBeNull();
  });

  it('deja las imágenes decorativas y expone las zonas como botones accesibles', () => {
    const figure = host().querySelector('figure');
    const svg = host().querySelector('svg');
    const zone = zones()[0];

    expect(figure?.hasAttribute('aria-hidden')).toBeFalse();
    expect(figure?.getAttribute('aria-label')).toBe('Mapa de músculos');
    expect(svg?.getAttribute('role')).toBe('group');
    expect(svg?.hasAttribute('aria-hidden')).toBeFalse();
    expect(images().every((image) => image.getAttribute('alt') === '')).toBeTrue();
    expect(images().every((image) => image.getAttribute('aria-hidden') === 'true')).toBeTrue();
    expect(zone.getAttribute('role')).toBe('button');
    expect(zone.getAttribute('tabindex')).toBe('0');
    expect(zone.getAttribute('aria-label')).toBe('m-pecho');
    expect(zone.querySelector('ellipse')?.hasAttribute('tabindex')).toBeFalse();
  });

  it('muestra tooltip al hover y al foco, y lo retira al salir', () => {
    const zone = zones()[0];

    zone.dispatchEvent(new MouseEvent('mouseenter', { clientX: 100, clientY: 100 }));
    component.previewMuscleId = 'm-pecho';
    fixture.detectChanges();

    let tooltip = host().querySelector('.muscle-map__tooltip');
    expect(tooltip?.getAttribute('role')).toBe('tooltip');
    expect(tooltip?.textContent).toContain('m-pecho');
    expect(zone.classList).toContain('muscle-map__zone--preview');

    zone.dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();
    expect(host().querySelector('.muscle-map__tooltip')).toBeNull();

    zone.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    tooltip = host().querySelector('.muscle-map__tooltip');
    expect(tooltip?.textContent).toContain('m-pecho');
    expect(zone.classList).toContain('muscle-map__zone--focused');
    expect(zone.getAttribute('aria-describedby')).toBe(tooltip?.getAttribute('id') ?? null);

    zone.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(host().querySelector('.muscle-map__tooltip')).toBeNull();
    expect(zone.classList).not.toContain('muscle-map__zone--focused');
  });

  it('activa la zona con Enter y con Espacio', () => {
    const pins: string[] = [];
    component.zonePin.subscribe((id) => pins.push(id));
    const zone = zones()[0];

    zone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    zone.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(pins).toEqual(['m-pecho', 'm-pecho']);
  });

  it('cambia la etiqueta y el tooltip del giro según la vista', () => {
    const button = host().querySelector<HTMLButtonElement>('app-button button');

    expect(button?.getAttribute('aria-label')).toBe('Mostrar la espalda de la mascota');
    expect(button?.getAttribute('title')).toBe('Mostrar la espalda de la mascota');

    component.view = 'back';
    fixture.detectChanges();

    const next = host().querySelector<HTMLButtonElement>('app-button button');
    expect(next?.getAttribute('aria-label')).toBe('Mostrar el frente de la mascota');
    expect(host().querySelector('[role="status"]')?.textContent).toContain(
      'Vista trasera de la mascota',
    );
  });

  it('emite el giro sin cambiar nada por sí mismo', () => {
    let flips = 0;
    component.flip.subscribe(() => (flips += 1));

    host().querySelector<HTMLButtonElement>('app-button button')?.click();

    expect(flips).toBe(1);
    expect(component.view).toBe('front');
  });

  it('emite vista previa y fijado desde una zona', () => {
    const previews: (string | null)[] = [];
    const pins: string[] = [];
    component.zonePreview.subscribe((id) => previews.push(id));
    component.zonePin.subscribe((id) => pins.push(id));

    const group = zones()[0];
    group.dispatchEvent(new MouseEvent('mouseenter'));
    group.dispatchEvent(new MouseEvent('mouseleave'));
    group.dispatchEvent(new MouseEvent('click'));

    expect(previews).toEqual(['m-pecho', null]);
    expect(pins).toEqual(['m-pecho']);
  });

  it('en táctil, el primer toque previsualiza y el segundo selecciona', () => {
    setCoarsePointer(true);
    const previews: (string | null)[] = [];
    const pins: string[] = [];
    component.zonePreview.subscribe((id) => previews.push(id));
    component.zonePin.subscribe((id) => pins.push(id));
    const group = zones()[0];

    group.dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 100 }));
    component.previewMuscleId = 'm-pecho';
    fixture.detectChanges();

    expect(previews).toEqual(['m-pecho']);
    expect(pins).toEqual([]);
    expect(component.touchPreviewId).toBe('m-pecho');
    expect(host().querySelector('.muscle-map__tooltip-hint')?.textContent).toContain(
      'Toca de nuevo para elegir',
    );
    expect(group.classList).toContain('muscle-map__zone--preview');

    // El tooltip táctil persiste aunque el navegador sintetice mouseleave/blur.
    group.dispatchEvent(new MouseEvent('mouseleave'));
    group.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(host().querySelector('.muscle-map__tooltip')).not.toBeNull();

    group.dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 100 }));
    fixture.detectChanges();

    expect(pins).toEqual(['m-pecho']);
    expect(component.touchPreviewId).toBeNull();
  });

  it('en táctil, tocar otra zona cambia la previsualización sin seleccionar', () => {
    setCoarsePointer(true);
    const previews: (string | null)[] = [];
    const pins: string[] = [];
    component.frontZones = [
      zone('front-a', 'm-a', 'front'),
      zone('front-b', 'm-b', 'front'),
    ];
    component.zonePreview.subscribe((id) => previews.push(id));
    component.zonePin.subscribe((id) => pins.push(id));
    fixture.detectChanges();

    zones()[0].dispatchEvent(new MouseEvent('click', { clientX: 80, clientY: 100 }));
    fixture.detectChanges();
    zones()[1].dispatchEvent(new MouseEvent('click', { clientX: 120, clientY: 100 }));
    fixture.detectChanges();

    expect(previews).toEqual(['m-a', 'm-b']);
    expect(pins).toEqual([]);
    expect(component.touchPreviewId).toBe('m-b');
    expect(host().querySelector('.muscle-map__tooltip-name')?.textContent).toContain('m-b');
  });

  it('en táctil, tocar fuera de una zona oculta tooltip y preview', () => {
    setCoarsePointer(true);
    const previews: (string | null)[] = [];
    component.zonePreview.subscribe((id) => previews.push(id));
    zones()[0].dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 100 }));
    fixture.detectChanges();
    expect(host().querySelector('.muscle-map__tooltip')).not.toBeNull();

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    fixture.detectChanges();

    expect(host().querySelector('.muscle-map__tooltip')).toBeNull();
    expect(component.touchPreviewId).toBeNull();
    expect(previews).toEqual(['m-pecho', null]);
  });

  it('con ratón, el primer clic selecciona directamente', () => {
    setCoarsePointer(false);
    const pins: string[] = [];
    component.zonePin.subscribe((id) => pins.push(id));

    zones()[0].dispatchEvent(new MouseEvent('click'));

    expect(pins).toEqual(['m-pecho']);
  });

  it('marca visualmente la zona en vista previa y la fijada', () => {
    component.previewMuscleId = 'm-pecho';
    fixture.detectChanges();
    expect(zones()[0].classList).toContain('muscle-map__zone--preview');
    expect(zones()[0].classList).not.toContain('muscle-map__zone--pinned');

    component.previewMuscleId = null;
    component.pinnedMuscleId = 'm-pecho';
    fixture.detectChanges();
    expect(zones()[0].classList).toContain('muscle-map__zone--pinned');
  });

  it('en reposo no dibuja elipses visibles; el glow aparece solo al iluminar', () => {
    const ellipse = zones()[0].querySelector('ellipse') as SVGEllipseElement;
    const rest = getComputedStyle(zones()[0]);

    expect(rest.fillOpacity).toBe('0');
    expect(rest.stroke).toBe('none');
    expect(rest.strokeDasharray === '' || rest.strokeDasharray === 'none').toBeTrue();

    // Sin transición para poder leer el valor final del glow en el mismo tick.
    zones()[0].style.transition = 'none';
    component.previewMuscleId = 'm-pecho';
    fixture.detectChanges();
    const preview = getComputedStyle(zones()[0]);
    expect(Number(preview.fillOpacity)).toBeGreaterThan(0);
    expect(preview.stroke).toBe('none');

    component.previewMuscleId = null;
    component.pinnedMuscleId = 'm-pecho';
    fixture.detectChanges();
    const pinned = getComputedStyle(zones()[0]);
    expect(Number(pinned.fillOpacity)).toBeGreaterThan(0);
    expect(pinned.strokeDasharray === '' || pinned.strokeDasharray === 'none').toBeTrue();
    expect(getComputedStyle(ellipse).stroke).toBe('none');
  });

  it('no renderiza el botón de giro si solo hay una vista con zonas', () => {
    component.backZones = [];
    component.canFlip = false;
    fixture.detectChanges();

    expect(host().querySelector('app-button')).toBeNull();
    expect(host().querySelector('[role="status"]')).not.toBeNull();
  });

  it('mantiene el botón de giro en 44×44', () => {
    const button = host().querySelector<HTMLButtonElement>('app-button button');

    expect(getComputedStyle(button as HTMLElement).width).toBe('44px');
    expect(getComputedStyle(button as HTMLElement).minHeight).toBe('44px');
  });

  it('muestra el glow detallado del cuádriceps al previsualizar', () => {
    component.frontZones = [zone('front-quads', 'm-quads', 'front', 'quads')];
    component.previewMuscleId = 'm-quads';
    fixture.detectChanges();

    const glow = host().querySelector<HTMLImageElement>('.muscle-map__glow');
    expect(glow?.getAttribute('src')).toBe('assets/mascot/muscle-glow/quads.png');
    expect(zones()[0].classList).toContain('muscle-map__zone--has-glow');

    component.previewMuscleId = null;
    fixture.detectChanges();
    expect(host().querySelector('.muscle-map__glow')).toBeNull();
  });

  it('muestra el glow trasero de glúteos con la geometría de la vista trasera', () => {
    component.view = 'back';
    component.backZones = [zone('back-gluteos', 'm-glutes', 'back', 'glutes')];
    component.pinnedMuscleId = 'm-glutes';
    fixture.detectChanges();

    const glow = host().querySelector<HTMLImageElement>('.muscle-map__glow');
    expect(glow?.getAttribute('src')).toBe('assets/mascot/muscle-glow/back/glutes.png');
    expect(glow?.getAttribute('width')).toBe('768');
    expect(glow?.getAttribute('height')).toBe('1152');
    expect(zones()[0].classList).toContain('muscle-map__zone--has-glow');
  });
});

