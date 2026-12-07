import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Subject, of, throwError } from 'rxjs';

import { ExerciseAnimationEntry } from '../../../../core/models/exercise-animation.model';
import { ExerciseAnimationService } from '../../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../../core/services/exercise.service';
import { ExerciseDemoComponent } from '../../../../shared/components/exercise-demo/exercise-demo.component';
import { WorkoutExerciseAnimationComponent } from './workout-exercise-animation.component';

/** Entrada retrato 2:3, como `barbell-squat`. */
const PORTRAIT_ENTRY: ExerciseAnimationEntry = {
  slug: 'barbell-squat',
  name: 'Sentadilla con barra',
  tier: 'A',
  group: 'legs',
  view: 'front',
  muscles: ['quads'],
  frames: 4,
  fps: 2,
  loop: true,
  sheet: 'sheet.png',
  poster: 'poster.png',
  cell: [512, 768],
  hash: 'abc12345',
  bytes: 900000,
};

/** Entrada panorámica, como `hip-thrust`. */
const LANDSCAPE_ENTRY: ExerciseAnimationEntry = {
  ...PORTRAIT_ENTRY,
  slug: 'hip-thrust',
  name: 'Hip thrust',
  group: 'legs',
  cell: [1293, 545],
  hash: 'def67890',
};

/** Entrada de nivel C: solo póster. */
const POSTER_ENTRY: ExerciseAnimationEntry = {
  ...PORTRAIT_ENTRY,
  slug: 'bench-press',
  name: 'Press banca',
  tier: 'C',
  sheet: null,
  frames: 1,
  fps: 1,
  loop: false,
  cell: [512, 768],
  hash: 'fed54321',
};

/** Entrada sin hoja ni póster: no se puede renderizar. */
const EMPTY_ART_ENTRY: ExerciseAnimationEntry = {
  ...PORTRAIT_ENTRY,
  slug: 'no-art',
  name: 'Sin arte',
  tier: 'C',
  sheet: null,
  poster: '   ',
  frames: 1,
  fps: 1,
  loop: false,
  hash: '00000000',
};

/** Bandera que controla la respuesta simulada de `matchMedia`. */
let reducedMotion = false;

describe('WorkoutExerciseAnimationComponent', () => {
  let fixture: ComponentFixture<WorkoutExerciseAnimationComponent>;
  let exerciseService: jasmine.SpyObj<ExerciseService>;
  let animationService: jasmine.SpyObj<ExerciseAnimationService>;

  function mapSlugs(slugs: Readonly<Record<string, string | null>>): void {
    exerciseService.getSlug.and.callFake((exerciseId: string) =>
      of(slugs[exerciseId] ?? null),
    );
  }

  function mapEntries(entries: Readonly<Record<string, ExerciseAnimationEntry>>): void {
    animationService.entry.and.callFake((slug: string) => of(entries[slug] ?? null));
  }

  function create(inputs: {
    exerciseId?: string | null;
    slideKey?: string | null;
    active?: boolean;
  } = {}): void {
    fixture = TestBed.createComponent(WorkoutExerciseAnimationComponent);
    fixture.componentRef.setInput('exerciseId', inputs.exerciseId ?? null);
    fixture.componentRef.setInput('slideKey', inputs.slideKey ?? 'slide-1');
    fixture.componentRef.setInput('active', inputs.active ?? true);
    fixture.detectChanges();
  }

  function setInputs(inputs: {
    exerciseId?: string | null;
    slideKey?: string | null;
    active?: boolean;
  }): void {
    if ('exerciseId' in inputs) {
      fixture.componentRef.setInput('exerciseId', inputs.exerciseId ?? null);
    }
    if ('slideKey' in inputs) {
      fixture.componentRef.setInput('slideKey', inputs.slideKey ?? null);
    }
    if ('active' in inputs) {
      fixture.componentRef.setInput('active', inputs.active ?? false);
    }
    fixture.detectChanges();
  }

  function demoInstance(): ExerciseDemoComponent | null {
    const debug = fixture.debugElement.query(By.directive(ExerciseDemoComponent));
    return debug?.componentInstance ?? null;
  }

  function hasDemo(): boolean {
    return fixture.nativeElement.querySelector('app-exercise-demo') !== null;
  }

  function hasMascot(): boolean {
    return fixture.nativeElement.querySelector('app-mascot-animation') !== null;
  }

  beforeEach(async () => {
    reducedMotion = false;
    spyOn(window, 'matchMedia').and.callFake(
      (query: string) =>
        ({
          matches: reducedMotion && query.includes('prefers-reduced-motion'),
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList,
    );
    spyOn(console, 'warn');

    exerciseService = jasmine.createSpyObj<ExerciseService>('ExerciseService', [
      'getSlug',
      'getExercises',
      'getExerciseById',
    ]);
    animationService = jasmine.createSpyObj<ExerciseAnimationService>(
      'ExerciseAnimationService',
      ['manifest', 'entry', 'assetUrl', 'sheetUrl', 'posterUrl'],
    );

    exerciseService.getSlug.and.returnValue(of(null));
    animationService.entry.and.returnValue(of(null));
    animationService.sheetUrl.and.returnValue(
      '/assets/mascot/exercises/barbell-squat/sheet.png',
    );
    animationService.posterUrl.and.callFake(
      (entry: ExerciseAnimationEntry) =>
        `/assets/mascot/exercises/${entry.slug}/poster.png`,
    );

    await TestBed.configureTestingModule({
      imports: [WorkoutExerciseAnimationComponent],
      providers: [
        { provide: ExerciseService, useValue: exerciseService },
        { provide: ExerciseAnimationService, useValue: animationService },
      ],
    }).compileComponents();
  });

  it('no resuelve ni muestra demo si el slide está inactivo', () => {
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1', active: false });

    expect(exerciseService.getSlug).not.toHaveBeenCalled();
    expect(animationService.entry).not.toHaveBeenCalled();
    expect(hasMascot()).toBeTrue();
    expect(hasDemo()).toBeFalse();
  });

  it('resuelve el slug del slide activo y monta la demo cuando hay hoja', () => {
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1', active: true });

    expect(exerciseService.getSlug).toHaveBeenCalledWith('ex-squat');
    expect(animationService.entry).toHaveBeenCalledWith('barbell-squat');
    expect(hasDemo()).toBeTrue();
    expect(hasMascot()).toBeFalse();
    expect(demoInstance()?.slug).toBe('barbell-squat');
  });

  it('deriva el ancho de una celda retrato para no desbordar la altura', () => {
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1' });

    const figure = fixture.nativeElement.querySelector(
      '.exercise-demo',
    ) as HTMLElement;
    const wrapper = fixture.nativeElement.querySelector(
      '.workout-exercise-animation__demo',
    ) as HTMLElement;

    expect(figure.style.maxWidth).toContain('var(--workout-animation-slot');
    expect(figure.style.maxWidth).toContain('0.667');
    expect(wrapper.style.inlineSize).toContain('0.667');
  });

  it('deja el ancho completo a una celda panorámica', () => {
    mapSlugs({ 'ex-thrust': 'hip-thrust' });
    mapEntries({ 'hip-thrust': LANDSCAPE_ENTRY });

    create({ exerciseId: 'ex-thrust', slideKey: 'slide-1' });

    const figure = fixture.nativeElement.querySelector(
      '.exercise-demo',
    ) as HTMLElement;
    expect(figure.style.maxWidth).toContain('* 1)');
  });

  it('usa el póster de una entrada de nivel C', () => {
    mapSlugs({ 'ex-bench': 'bench-press' });
    mapEntries({ 'bench-press': POSTER_ENTRY });

    create({ exerciseId: 'ex-bench', slideKey: 'slide-1' });

    expect(fixture.nativeElement.querySelector('.exercise-demo__poster')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.exercise-demo__sheet')).toBeNull();
  });

  it('cae a la mascota si el slug es nulo, sin spinner ni error', () => {
    mapSlugs({ 'ex-null': null });

    create({ exerciseId: 'ex-null', slideKey: 'slide-1' });

    expect(hasMascot()).toBeTrue();
    expect(hasDemo()).toBeFalse();
    expect(fixture.nativeElement.querySelector('.spinner')).toBeNull();
    expect(fixture.nativeElement.textContent?.trim()).toBe('');
  });

  it('cae a la mascota si la entrada no está publicada', () => {
    mapSlugs({ 'ex-missing': 'not-published' });
    mapEntries({});

    create({ exerciseId: 'ex-missing', slideKey: 'slide-1' });

    expect(hasMascot()).toBeTrue();
    expect(hasDemo()).toBeFalse();
  });

  it('cae a la mascota si getSlug falla', () => {
    exerciseService.getSlug.and.returnValue(
      throwError(() => new Error('500')),
    );

    create({ exerciseId: 'ex-error', slideKey: 'slide-1' });

    expect(hasMascot()).toBeTrue();
    expect(hasDemo()).toBeFalse();
  });

  it('cae a la mascota si la entrada no tiene hoja ni póster', () => {
    mapSlugs({ 'ex-empty': 'no-art' });
    mapEntries({ 'no-art': EMPTY_ART_ENTRY });

    create({ exerciseId: 'ex-empty', slideKey: 'slide-1' });

    expect(hasMascot()).toBeTrue();
    expect(hasDemo()).toBeFalse();
  });

  it('no pide slug si el slide activo no tiene ejercicio', () => {
    create({ exerciseId: '   ', slideKey: 'slide-1', active: true });

    expect(exerciseService.getSlug).not.toHaveBeenCalled();
    expect(hasMascot()).toBeTrue();
  });

  it('nunca renderiza demo y mascota a la vez', () => {
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });
    create({ exerciseId: 'ex-squat', slideKey: 'slide-1' });

    const demoCount =
      fixture.nativeElement.querySelectorAll('app-exercise-demo').length;
    const mascotCount =
      fixture.nativeElement.querySelectorAll('app-mascot-animation').length;
    expect(demoCount + mascotCount).toBe(1);
  });

  it('actualiza la demo y descarta la respuesta obsoleta de otro ejercicio', () => {
    const squat$ = new Subject<string | null>();
    const thrust$ = new Subject<string | null>();
    exerciseService.getSlug.and.callFake((exerciseId: string) =>
      exerciseId === 'ex-squat' ? squat$ : thrust$,
    );
    mapEntries({
      'barbell-squat': PORTRAIT_ENTRY,
      'hip-thrust': LANDSCAPE_ENTRY,
    });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1' });
    squat$.next('barbell-squat');
    squat$.complete();
    fixture.detectChanges();
    expect(demoInstance()?.slug).toBe('barbell-squat');

    setInputs({ exerciseId: 'ex-thrust', slideKey: 'slide-2' });
    thrust$.next('hip-thrust');
    thrust$.complete();
    fixture.detectChanges();
    expect(demoInstance()?.slug).toBe('hip-thrust');

    // `switchMap` ya canceló la petición anterior; el token también la descarta.
    squat$.next('barbell-squat');
    squat$.complete();
    fixture.detectChanges();

    expect(demoInstance()?.slug).toBe('hip-thrust');
  });

  it('no repite la resolución mientras sigue activo con el mismo ejercicio', () => {
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1', active: true });
    expect(exerciseService.getSlug).toHaveBeenCalledTimes(1);

    setInputs({ exerciseId: 'ex-squat', slideKey: 'slide-2', active: true });

    expect(exerciseService.getSlug).toHaveBeenCalledTimes(1);
    expect(demoInstance()?.slug).toBe('barbell-squat');
  });

  it('al desactivarse vuelve a la mascota, descarta la respuesta pendiente y al reactivarse resuelve de nuevo', () => {
    const pending$ = new Subject<string | null>();
    let calls = 0;
    exerciseService.getSlug.and.callFake(() => {
      calls += 1;
      return calls === 1 ? pending$ : of('barbell-squat');
    });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1', active: true });
    expect(hasMascot()).toBeTrue();
    expect(hasDemo()).toBeFalse();

    setInputs({ active: false });
    pending$.next('barbell-squat');
    pending$.complete();
    fixture.detectChanges();

    expect(hasMascot()).toBeTrue();
    expect(hasDemo()).toBeFalse();

    setInputs({ active: true });
    expect(calls).toBe(2);
    expect(hasDemo()).toBeTrue();
    expect(demoInstance()?.slug).toBe('barbell-squat');
  });

  it('demo y mascota comparten la misma altura de slot', () => {
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1', active: true });
    const demoHeight = (fixture.nativeElement as HTMLElement).getBoundingClientRect()
      .height;

    setInputs({ active: false });
    const mascotHeight = (fixture.nativeElement as HTMLElement).getBoundingClientRect()
      .height;

    expect(demoHeight).toBeGreaterThan(0);
    expect(mascotHeight).toBe(demoHeight);
  });

  it('con movimiento reducido muestra el póster y no deja animación interna', () => {
    reducedMotion = true;
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1' });

    expect(fixture.nativeElement.querySelector('.exercise-demo__poster')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.exercise-demo__sheet')).toBeNull();

    const host = fixture.nativeElement as HTMLElement;
    expect(getComputedStyle(host).animationName).toBe('none');
  });

  it('no añade controles ni paradas de tabulación', () => {
    mapSlugs({ 'ex-squat': 'barbell-squat' });
    mapEntries({ 'barbell-squat': PORTRAIT_ENTRY });

    create({ exerciseId: 'ex-squat', slideKey: 'slide-1' });

    const focusable = fixture.nativeElement.querySelectorAll(
      'a, button, input, select, textarea, [tabindex]',
    );
    expect(focusable.length).toBe(0);
  });
});
