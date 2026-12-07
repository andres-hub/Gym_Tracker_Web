import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ExerciseManifest } from '../../../core/models/exercise-animation.model';
import { ExerciseDemoComponent } from './exercise-demo.component';

const MANIFEST: ExerciseManifest = {
  version: 1,
  updated: '2026-11-18',
  exercises: {
    'barbell-squat': {
      slug: 'barbell-squat',
      name: 'Sentadilla con barra',
      tier: 'A',
      group: 'legs',
      view: 'front',
      muscles: ['quads', 'abs'],
      frames: 4,
      fps: 3.3,
      loop: true,
      sheet: 'sheet.png',
      poster: 'poster.png',
      cell: [512, 768],
      hash: 'abc12345',
      bytes: 380000,
    },
    'bench-press': {
      slug: 'bench-press',
      name: 'Press banca',
      tier: 'C',
      group: 'chest',
      view: 'front',
      muscles: ['chest', 'triceps'],
      frames: 1,
      fps: 1,
      loop: false,
      sheet: null,
      poster: 'poster.png',
      cell: [512, 768],
      hash: 'def67890',
      bytes: 40000,
    },
  },
};

/** Bandera que controla la respuesta simulada de `matchMedia`. */
let reducedMotion = false;

describe('ExerciseDemoComponent', () => {
  let fixture: ComponentFixture<ExerciseDemoComponent>;
  let httpMock: HttpTestingController;

  function create(slug: string, expectRequest = true): void {
    fixture = TestBed.createComponent(ExerciseDemoComponent);
    fixture.componentRef.setInput('slug', slug);
    fixture.detectChanges();

    if (expectRequest) {
      httpMock.expectOne('/assets/mascot/exercises/manifest.json').flush(MANIFEST);
    }
    fixture.detectChanges();
  }

  beforeEach(async () => {
    reducedMotion = false;
    spyOn(window, 'matchMedia').and.callFake(
      () =>
        ({
          matches: reducedMotion,
          media: '(prefers-reduced-motion: reduce)',
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );

    await TestBed.configureTestingModule({
      imports: [ExerciseDemoComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('pide el manifiesto una sola vez', () => {
    create('barbell-squat');
    create('bench-press', false);

    httpMock.expectNone('/assets/mascot/exercises/manifest.json');
  });

  it('reproduce la hoja de un ejercicio de nivel A', () => {
    create('barbell-squat');

    const component = fixture.componentInstance;
    component.visible = true;
    fixture.detectChanges();

    const sheet = fixture.nativeElement.querySelector(
      '.exercise-demo__sheet',
    ) as HTMLElement | null;

    expect(sheet).not.toBeNull();
    expect(sheet?.getAttribute('aria-label')).toBe('Sentadilla con barra');
    expect(sheet?.style.backgroundImage).toContain('barbell-squat/sheet.png');
    expect(sheet?.style.backgroundSize).toBe('400% 100%');
    expect(sheet?.style.animationTimingFunction).toBe('steps(4, jump-none)');
  });

  it('aplica la hoja aunque la visibilidad se resuelva antes de que llegue el manifiesto', () => {
    fixture = TestBed.createComponent(ExerciseDemoComponent);
    fixture.componentRef.setInput('slug', 'barbell-squat');
    fixture.detectChanges();

    // El observador marca visible cuando el div de la hoja todavía no existe.
    fixture.componentInstance.visible = true;
    fixture.detectChanges();

    httpMock.expectOne('/assets/mascot/exercises/manifest.json').flush(MANIFEST);
    fixture.detectChanges();

    const sheet = fixture.nativeElement.querySelector(
      '.exercise-demo__sheet',
    ) as HTMLElement | null;

    expect(sheet).not.toBeNull();
    expect(sheet?.style.backgroundImage).toContain('barbell-squat/sheet.png');
  });

  it('cae al póster en un ejercicio de nivel C', () => {
    create('bench-press');

    const poster = fixture.nativeElement.querySelector(
      '.exercise-demo__poster',
    ) as HTMLImageElement | null;

    expect(poster).not.toBeNull();
    expect(poster?.getAttribute('src')).toBe(
      '/assets/mascot/exercises/bench-press/poster.png?v=def67890',
    );
    expect(poster?.getAttribute('alt')).toBe('');
    expect(poster?.getAttribute('aria-hidden')).toBe('true');
  });

  it('con movimiento reducido muestra el póster en vez de la hoja', () => {
    reducedMotion = true;
    create('barbell-squat');

    expect(
      fixture.nativeElement.querySelector('.exercise-demo__sheet'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.exercise-demo__poster'),
    ).not.toBeNull();
  });

  it('no dibuja nada si el ejercicio no está en el manifiesto', () => {
    create('unknown-exercise');

    expect(fixture.nativeElement.querySelector('.exercise-demo')).toBeNull();
  });
});
