import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
  withDisabledInitialNavigation,
} from '@angular/router';
import { of } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api-base-url.token';
import { SKIP_GLOBAL_ERROR_ALERT } from '../../../core/errors/alert-context';
import { AlertService } from '../../../core/errors/alert.service';
import { ExerciseAnimationEntry } from '../../../core/models/exercise-animation.model';
import { ExerciseLastExecution } from '../../../core/models/exercise.model';
import { RoutineExercise } from '../../../core/models/routine.model';
import { WorkoutSessionState } from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';
import { ExerciseAnimationService } from '../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../core/services/exercise.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { ExerciseDemoComponent } from '../../../shared/components/exercise-demo/exercise-demo.component';
import { workoutSessionKey } from './workout-session.storage';
import { WorkoutSessionComponent } from './workout-session.component';

/**
 * Nombre de rutina simulado en el estado de navegación. No se usa la API real
 * de `history` porque Chrome ignora `replaceState` a partir de 200 llamadas en
 * pocos segundos, lo que hacía la suite no determinista.
 */
let navigationState: unknown = null;

/**
 * Spec de la pantalla de sesión — ANG-015 (T-ANG015-03…07).
 *
 * Cubre parámetros, carga/orden/series, swipe como única navegación, check y
 * `POST` de serie, persistencia en `sessionStorage`, finalización y matriz de
 * errores. Los errores HTTP se prueban sin interceptor: el componente aplica
 * `ApiErrorService` y los canales inline/negocio como en la app real.
 */
const BASE_URL = 'https://localhost:7203/api';
const WORKOUT_ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const ROUTINE_ID = '7c3c5336-3f9b-4f5a-9e1b-2a2f5f1d3a01';
const SET_ID = '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c';

function makeExercise(overrides: Partial<RoutineExercise> = {}): RoutineExercise {
  return {
    id: 're-1',
    routineId: ROUTINE_ID,
    routine: 'Push A',
    exerciseId: '11111111-1111-4111-8111-111111111111',
    exercise: 'Press de banca',
    videoLink: null,
    animationLink: null,
    sets: 2,
    repetitions: 10,
    weight: 60,
    restTimeSeconds: 90,
    order: 1,
    ...overrides,
  };
}

function defaultExercises(): RoutineExercise[] {
  return [
    makeExercise({
      id: 're-2',
      exerciseId: '22222222-2222-4222-8222-222222222222',
      exercise: 'Sentadilla',
      sets: 3,
      repetitions: 8,
      weight: 80,
      order: 2,
    }),
    makeExercise(),
  ];
}

/** Ejercicio activo en la carga por defecto (orden 1, «Press de banca»). */
const FIRST_EXERCISE_ID = '11111111-1111-4111-8111-111111111111';
/** Segundo ejercicio de la rutina por defecto (orden 2, «Sentadilla»). */
const SECOND_EXERCISE_ID = '22222222-2222-4222-8222-222222222222';

/** Entrada de manifiesto mínima para las pruebas de integración de ANG-037. */
function animationEntry(
  slug: string,
  cell: readonly [number, number] = [512, 768],
): ExerciseAnimationEntry {
  return {
    slug,
    name: slug,
    tier: 'A',
    group: 'legs',
    view: 'front',
    muscles: ['quads'],
    frames: 4,
    fps: 2,
    loop: true,
    sheet: 'sheet.png',
    poster: 'poster.png',
    cell,
    hash: 'abc12345',
    bytes: 900000,
  };
}

describe('WorkoutSessionComponent', () => {
  let fixture: ComponentFixture<WorkoutSessionComponent>;
  let component: WorkoutSessionComponent;
  let http: HttpTestingController;
  let router: Router;
  let alertService: AlertService;
  let activeWorkoutService: jasmine.SpyObj<ActiveWorkoutService>;
  let exerciseServiceSpy: jasmine.SpyObj<ExerciseService>;
  let animationServiceSpy: jasmine.SpyObj<ExerciseAnimationService>;
  let topbarService: TopbarContextService;

  beforeEach(() => {
    navigationState = null;
    spyOnProperty(window.history, 'state', 'get').and.callFake(() => navigationState);
  });

  async function setup(
    options: { workoutId?: string; routineId?: string | null; routineName?: string } = {},
  ): Promise<void> {
    const workoutId = options.workoutId ?? WORKOUT_ID;
    const routineId = options.routineId === undefined ? ROUTINE_ID : options.routineId;
    const queryParams = routineId === null ? {} : { routineId };

    activeWorkoutService = jasmine.createSpyObj<ActiveWorkoutService>(
      'ActiveWorkoutService',
      ['refresh', 'setActiveFromStart', 'clear', 'isCurrent'],
    );
    activeWorkoutService.refresh.and.returnValue(of(null));

    // ANG-037: la zona superior resuelve el slug y lee el manifiesto. Se
    // sustituyen ambos servicios para no dejar peticiones pendientes; por
    // defecto no hay animación y la zona usa la mascota de fallback.
    exerciseServiceSpy = jasmine.createSpyObj<ExerciseService>('ExerciseService', [
      'getSlug',
      'getLatestExecutions',
      'getExercises',
      'getExerciseById',
    ]);
    exerciseServiceSpy.getSlug.and.returnValue(of(null));
    exerciseServiceSpy.getLatestExecutions.and.returnValue(of([]));

    animationServiceSpy = jasmine.createSpyObj<ExerciseAnimationService>(
      'ExerciseAnimationService',
      ['manifest', 'entry', 'assetUrl', 'sheetUrl', 'posterUrl'],
    );
    animationServiceSpy.entry.and.returnValue(of(null));
    animationServiceSpy.sheetUrl.and.returnValue(null);
    animationServiceSpy.posterUrl.and.callFake(
      (entry: ExerciseAnimationEntry) =>
        `/assets/mascot/exercises/${entry.slug}/poster.png`,
    );

    await TestBed.configureTestingModule({
      imports: [WorkoutSessionComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([], withDisabledInitialNavigation()),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: ActiveWorkoutService, useValue: activeWorkoutService },
        { provide: ExerciseService, useValue: exerciseServiceSpy },
        { provide: ExerciseAnimationService, useValue: animationServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ workoutId }),
              queryParamMap: convertToParamMap(queryParams),
              data: {},
            },
          },
        },
      ],
    }).compileComponents();

    // El estado se fija justo antes de crear el componente: una navegación
    // pendiente de otro spec no puede pisarlo a mitad de `setup`.
    navigationState =
      options.routineName === undefined ? null : { routineName: options.routineName };

    fixture = TestBed.createComponent(WorkoutSessionComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    alertService = TestBed.inject(AlertService);
    topbarService = TestBed.inject(TopbarContextService);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    spyOn(alertService, 'showSuccess').and.returnValue(Promise.resolve());
    spyOn(alertService, 'showBusiness');
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
    sessionStorage.removeItem(workoutSessionKey(WORKOUT_ID));
    navigationState = null;
  });

  function exercisesRequest(): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'GET' &&
        request.url === `${BASE_URL}/routines/${ROUTINE_ID}/exercises`,
    );
  }

  function load(list: readonly RoutineExercise[] = defaultExercises()): void {
    exercisesRequest().flush({ success: true, message: 'Proceso exitoso', data: [...list] });
    fixture.detectChanges();
  }

  function activeSlideElement(): HTMLElement {
    const slide = fixture.nativeElement.querySelector(
      '.workout-session__slide--active',
    ) as HTMLElement | null;
    if (!slide) {
      throw new Error('No existe el slide activo');
    }
    return slide;
  }

  function slides(): HTMLElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '.workout-session__slide',
      ) as NodeListOf<HTMLElement>,
    );
  }

  function activeCheck(index = 0): HTMLButtonElement {
    const checks = Array.from(
      activeSlideElement().querySelectorAll('.workout-session__check'),
    ) as HTMLButtonElement[];
    const check = checks[index];
    if (!check) {
      throw new Error(`No existe el check ${index}`);
    }
    return check;
  }

  function setRows(): HTMLElement[] {
    return Array.from(
      activeSlideElement().querySelectorAll(
        '.workout-session__set',
      ) as NodeListOf<HTMLElement>,
    );
  }

  function rowInputs(index = 0): HTMLInputElement[] {
    const row = setRows()[index];
    if (!row) {
      throw new Error(`No existe la fila ${index}`);
    }
    return Array.from(row.querySelectorAll('input') as NodeListOf<HTMLInputElement>);
  }

  function typeInto(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function rowPointer(index: number, type: string, x: number, y: number): void {
    const row = setRows()[index];
    if (!row) {
      throw new Error(`No existe la fila ${index}`);
    }
    row.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        pointerId: 2,
        pointerType: 'touch',
      }),
    );
  }

  function updateRequest(): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'PUT' &&
        request.url.startsWith(`${BASE_URL}/workouts/${WORKOUT_ID}/sets/`),
    );
  }

  function storeSession(state: WorkoutSessionState): void {
    sessionStorage.setItem(workoutSessionKey(WORKOUT_ID), JSON.stringify(state));
  }

  function storedSession(): WorkoutSessionState | null {
    const raw = sessionStorage.getItem(workoutSessionKey(WORKOUT_ID));
    return raw === null ? null : (JSON.parse(raw) as WorkoutSessionState);
  }

  function setRequest(): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'POST' &&
        request.url === `${BASE_URL}/workouts/${WORKOUT_ID}/sets`,
    );
  }

  function deleteRequest(): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'DELETE' &&
        request.url === `${BASE_URL}/workouts/${WORKOUT_ID}/sets/${SET_ID}`,
    );
  }

  /** Desliza la fila `index` a la izquierda para abrir la acción «Eliminar». */
  function swipeRowLeft(index: number): void {
    rowPointer(index, 'pointerdown', 200, 100);
    rowPointer(index, 'pointermove', 100, 100);
    rowPointer(index, 'pointerup', 100, 100);
    fixture.detectChanges();
  }

  /** Botón oculto «Eliminar» de la fila abierta por el swipe. */
  function deleteAction(): HTMLButtonElement {
    const action = fixture.nativeElement.querySelector(
      '.workout-session__set-delete',
    ) as HTMLButtonElement | null;
    if (action === null) {
      throw new Error('No existe el botón «Eliminar» revelado por el swipe');
    }
    return action;
  }

  /**
   * Flujo real de borrado de una serie completada: swipe izquierdo sobre la
   * fila y pulsación del botón oculto «Eliminar». Devuelve la `DELETE` en vuelo.
   */
  function startDeleteViaSwipe(index = 0): TestRequest {
    swipeRowLeft(index);
    deleteAction().click();
    fixture.detectChanges();
    return deleteRequest();
  }

  /** Carga, ejecuta y completa la primera serie con `POST 200`. */
  function completeFirstSet(): void {
    load();
    startExecution();
    activeCheck().click();
    flushSetRequest(setRequest());
    fixture.detectChanges();
  }

  /** Salta la preparación de 30 s para probar la ejecución sin esperar. */
  function startExecution(): void {
    if (component.phase === 'prep') {
      component.skipPrep();
      fixture.detectChanges();
    }
  }

  function flushSetRequest(request: TestRequest): void {
    request.flush({ success: true, message: 'ok', data: SET_ID });
  }

  function finishRequest(): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'PATCH' &&
        request.url === `${BASE_URL}/workouts/${WORKOUT_ID}/finish`,
    );
  }

  function deleteSetRequest(setId: string = SET_ID): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'DELETE' &&
        request.url === `${BASE_URL}/workouts/${WORKOUT_ID}/sets/${setId}`,
    );
  }

  function deleteWorkoutRequest(): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'DELETE' &&
        request.url === `${BASE_URL}/workouts/${WORKOUT_ID}`,
    );
  }

  function modalElement(): HTMLElement | null {
    return fixture.nativeElement.querySelector(
      '.app-modal__dialog[role="alertdialog"]',
    ) as HTMLElement | null;
  }

  function modalButton(label: string): HTMLButtonElement {
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('app-modal button') as NodeListOf<HTMLButtonElement>,
    );
    const button = buttons.find((item) => item.textContent?.trim() === label);
    if (!button) {
      throw new Error(`No se encontró el botón «${label}» del modal`);
    }
    return button;
  }

  /**
   * Configura la animación de ANG-037: el primer ejercicio («Press de banca»)
   * resuelve `barbell-squat` (retrato) y el segundo («Sentadilla»)
   * `incline-bench-press` (panorámica). Ambos están publicados.
   */
  function configureAnimation(
    overrides: Readonly<Record<string, string | null>> = {},
  ): void {
    const slugs: Record<string, string | null> = {
      [FIRST_EXERCISE_ID]: 'barbell-squat',
      [SECOND_EXERCISE_ID]: 'incline-bench-press',
      ...overrides,
    };
    exerciseServiceSpy.getSlug.and.callFake((exerciseId: string) =>
      of(slugs[exerciseId] ?? null),
    );

    const entries: Record<string, ExerciseAnimationEntry> = {
      'barbell-squat': animationEntry('barbell-squat', [512, 768]),
      'incline-bench-press': animationEntry('incline-bench-press', [1293, 545]),
    };
    animationServiceSpy.entry.and.callFake((slug: string) =>
      of(entries[slug] ?? null),
    );
  }

  function animationHosts(): HTMLElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        'app-workout-exercise-animation',
      ) as NodeListOf<HTMLElement>,
    );
  }

  function slideAnimationHost(index: number): HTMLElement {
    const host = slides()[index]?.querySelector(
      'app-workout-exercise-animation',
    ) as HTMLElement | null;
    if (!host) {
      throw new Error(`No existe la animación del slide ${index}`);
    }
    return host;
  }

  function activeAnimationHost(): HTMLElement {
    return slideAnimationHost(component.activeIndex);
  }

  function demoComponent(): ExerciseDemoComponent | null {
    const element = activeSlideElement().querySelector('app-exercise-demo');
    if (!element) {
      return null;
    }
    const debug = fixture.debugElement
      .queryAll(By.directive(ExerciseDemoComponent))
      .find((item) => item.nativeElement === element);
    return debug?.componentInstance ?? null;
  }

  function activeMascotStage(): HTMLElement {
    const stage = activeSlideElement().querySelector(
      '.mascot-animation__stage',
    ) as HTMLElement | null;
    if (!stage) {
      throw new Error('No existe la mascota del slide activo');
    }
    return stage;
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

  function carouselPointer(type: string, x: number, y: number, target?: EventTarget): void {
    const carousel = fixture.nativeElement.querySelector(
      '.workout-session__carousel',
    ) as HTMLElement;
    (target ?? carousel).dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        pointerId: 1,
        pointerType: 'touch',
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // Parámetros y estados
  // ---------------------------------------------------------------------------

  it('expone el contenido como región y deja el temporizador fuera (ANG-024)', async () => {
    await setup();
    load();

    const element = fixture.nativeElement as HTMLElement;
    const region = element.querySelector(
      '.workout-session__scroll',
    ) as HTMLElement;

    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe('Contenido de la sesión');
    expect(region.hasAttribute('appScrollableRegion')).toBeTrue();
    expect(region.querySelector('app-workout-timer')).toBeNull();
    expect(element.querySelector('app-workout-timer')).not.toBeNull();
  });

  it('sin routineId muestra error de navegación y no ejecuta el GET', () => {
    return setup({ routineId: null }).then(() => {
      expect(component.navigationError).toBe('missingRoutine');
      expect(component.loading).toBeFalse();
      http.expectNone((request) => request.method === 'GET');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'No pudimos abrir el entrenamiento',
      );
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Finalizar entrenamiento',
      );
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Volver a rutinas',
      );
    });
  });

  it('con routineId inválido muestra error y no llama al backend', () => {
    return setup({ routineId: 'no-es-guid' }).then(() => {
      expect(component.navigationError).toBe('invalidRoutine');
      http.expectNone((request) => request.method === 'GET');
    });
  });

  it('con workoutId inválido muestra error, no llama al GET y no ofrece Finalizar', () => {
    return setup({ workoutId: 'no-es-guid' }).then(() => {
      expect(component.navigationError).toBe('invalidWorkout');
      http.expectNone((request) => request.method === 'GET');
      expect(component.canFinishWorkout).toBeFalse();
      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('Volver a rutinas');
      expect(text).not.toContain('Finalizar entrenamiento');
    });
  });

  it('carga con spinner y siempre ejecuta el GET con skipGlobalErrorAlert', () => {
    return setup().then(() => {
      expect(component.loading).toBeTrue();
      expect(fixture.nativeElement.querySelector('app-spinner')).not.toBeNull();

      const request = exercisesRequest();
      expect(request.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
      request.flush({ success: true, message: 'ok', data: defaultExercises() });
      fixture.detectChanges();

      expect(component.loading).toBeFalse();
      expect(component.exercises.length).toBe(2);
      expect(fixture.nativeElement.querySelector('app-spinner')).toBeNull();
    });
  });

  it('ordena por order/id, construye series y pinta la cabecera y el progreso segmentado', () => {
    return setup({ routineName: 'Push A' }).then(() => {
      load(defaultExercises());

      // La lista llega con Sentadilla (order 2) antes; se ordena por `order`.
      expect(component.exercises.map((slide) => slide.name)).toEqual([
        'Press de banca',
        'Sentadilla',
      ]);
      expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([1, 2]);
      expect(component.exercises[1].sets.map((row) => row.setNumber)).toEqual([1, 2, 3]);
      expect(component.totalSets).toBe(5);
      expect(component.completedSets).toBe(0);
      expect(component.progressPercent).toBe(0);
      expect(component.routineName).toBe('Push A');

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('Ejercicio 1 de 2');
      expect(text).not.toContain('de 5 series');
      expect(text).not.toContain('pendientes');
      expect(text).not.toContain('Desliza');
      expect(text).toContain('Press de banca');

      const segments = Array.from(
        fixture.nativeElement.querySelectorAll(
          '.workout-session__segment[role="progressbar"]',
        ) as NodeListOf<HTMLElement>,
      );
      expect(segments.length).toBe(2);
      expect(segments[0].getAttribute('aria-valuenow')).toBe('0');
      expect(segments[0].getAttribute('aria-valuemin')).toBe('0');
      expect(segments[0].getAttribute('aria-valuemax')).toBe('100');
      expect(segments[0].getAttribute('aria-label')).toBe(
        'Press de banca: 0 de 2 series',
      );
      expect(segments[1].getAttribute('aria-label')).toBe(
        'Sentadilla: 0 de 3 series',
      );

      // Filas con reps y peso editables de la rutina.
      const firstRow = fixture.nativeElement.querySelector(
        '.workout-session__set',
      ) as HTMLElement;
      const inputs = Array.from(
        firstRow.querySelectorAll('input') as NodeListOf<HTMLInputElement>,
      );
      expect(firstRow.textContent).toContain('Serie 1');
      expect(firstRow.textContent).toContain('Descanso 90 s');
      const meta = fixture.nativeElement.querySelector(
        '.workout-session__exercise-meta',
      ) as HTMLElement;
      expect(meta.textContent).toContain('90 s descanso');
      expect(inputs.length).toBe(2);
      expect(inputs[0].value).toBe('10');
      expect(inputs[1].value).toBe('60');
    });
  });

    it('muestra peso y repeticiones de la última ejecución por número de serie', () => {
      return setup().then(() => {
        const lastExecutions: ExerciseLastExecution[] = [
          {
            exerciseId: FIRST_EXERCISE_ID,
            sets: [
              {
                id: 'last-1',
                setNumber: 1,
                weight: 65.5,
                repetitions: 12,
                restDuration: 90,
                startedAt: '2026-11-28T10:00:00+00:00',
                finishedAt: '2026-11-28T10:01:00+00:00',
              },
              {
                id: 'last-2',
                setNumber: 2,
                weight: 50,
                repetitions: 8,
                restDuration: 90,
                startedAt: '2026-11-28T10:02:00+00:00',
                finishedAt: '2026-11-28T10:03:00+00:00',
              },
            ],
          },
        ];
        exerciseServiceSpy.getLatestExecutions.and.returnValue(of(lastExecutions));

        load();
        fixture.detectChanges();

        const rows = Array.from(
          fixture.nativeElement.querySelectorAll(
            '.workout-session__slide--active .workout-session__set',
          ) as NodeListOf<HTMLElement>,
        );
        expect(rows.length).toBe(2);
        expect(rows[0].textContent).toContain('Última');
        expect(rows[0].textContent).toContain('12 × 65,5 kg');
        expect(rows[1].textContent).toContain('Última');
        expect(rows[1].textContent).toContain('8 × 50 kg');

        const weightInputs = rows.map(
          (row) =>
            (row.querySelectorAll('.workout-session__set-input')[1] as HTMLInputElement)
              .value,
        );
        // Solo sube el peso cuando la última serie supera el de la rutina.
        expect(weightInputs).toEqual(['65.5', '60']);

        const repInputs = rows.map(
          (row) =>
            (row.querySelectorAll('.workout-session__set-input')[0] as HTMLInputElement)
              .value,
        );
        // Las repeticiones también se quedan con la última si superan a la rutina.
        expect(repInputs).toEqual(['12', '10']);

        expect(exerciseServiceSpy.getLatestExecutions).toHaveBeenCalledOnceWith([
          FIRST_EXERCISE_ID,
          SECOND_EXERCISE_ID,
        ]);
      });
    });

    it('precarga las repeticiones de la última ejecución si superan a la rutina', () => {
      return setup().then(() => {
        exerciseServiceSpy.getLatestExecutions.and.returnValue(
          of([
            {
              exerciseId: FIRST_EXERCISE_ID,
              sets: [1, 2, 3].map((setNumber) => ({
                id: `last-${setNumber}`,
                setNumber,
                weight: 60,
                repetitions: setNumber === 3 ? 12 : 10,
                restDuration: 90,
                startedAt: '2026-11-28T10:00:00+00:00',
                finishedAt: '2026-11-28T10:01:00+00:00',
              })),
            },
          ]),
        );

        load([makeExercise({ sets: 3, repetitions: 10, weight: 60 })]);
        fixture.detectChanges();

        const rows = Array.from(
          fixture.nativeElement.querySelectorAll(
            '.workout-session__slide--active .workout-session__set',
          ) as NodeListOf<HTMLElement>,
        );
        expect(rows.length).toBe(3);

        const inputs = rows[2].querySelectorAll(
          '.workout-session__set-input',
        ) as NodeListOf<HTMLInputElement>;
        expect(inputs[0].value).toBe('12');
        expect(inputs[1].value).toBe('60');
        expect(rows[2].textContent).toContain('12 × 60 kg');
      });
    });

    it('conserva las series de la última ejecución que superan a la rutina', () => {
      return setup().then(() => {
        const lastExecutions: ExerciseLastExecution[] = [
          {
            exerciseId: FIRST_EXERCISE_ID,
            sets: [1, 2, 3].map((setNumber) => ({
              id: `last-${setNumber}`,
              setNumber,
              weight: 60 + setNumber * 5,
              repetitions: 10 + setNumber,
              restDuration: 90,
              startedAt: '2026-11-28T10:00:00+00:00',
              finishedAt: '2026-11-28T10:01:00+00:00',
            })),
          },
        ];
        exerciseServiceSpy.getLatestExecutions.and.returnValue(
          of(lastExecutions),
        );

        load();
        fixture.detectChanges();

        const rows = Array.from(
          fixture.nativeElement.querySelectorAll(
            '.workout-session__slide--active .workout-session__set',
          ) as NodeListOf<HTMLElement>,
        );
        expect(rows.length).toBe(3);
        expect(rows[2].textContent).toContain('Última');
        expect(rows[2].textContent).toContain('13 × 75 kg');

        const inputs = rows[2].querySelectorAll(
          '.workout-session__set-input',
        ) as NodeListOf<HTMLInputElement>;
        expect(inputs[0].value).toBe('13');
        expect(inputs[1].value).toBe('75');

        expect(component.exercises[0].sets.length).toBe(3);
        expect(component.exercises[0].sets[2].added).toBeTrue();
        expect(component.exercises[0].series).toBe(3);
        expect(activeSlideElement().textContent).toContain(
          '3 series × 10 reps',
        );
      });
    });

    it('actualiza reps y peso de una serie extra restaurada con la última ejecución', async () => {
      storeSession({
        workoutId: WORKOUT_ID,
        routineId: ROUTINE_ID,
        routineName: 'Push A',
        startedAtLocal: '2026-11-12T10:00:00.000Z',
        currentExerciseIndex: 0,
        sets: [
          {
            exerciseId: FIRST_EXERCISE_ID,
            setNumber: 3,
            status: 'pending',
            repetitions: 10,
            weight: 50,
            added: true,
          },
        ],
      });

      await setup();
      exerciseServiceSpy.getLatestExecutions.and.returnValue(
        of([
          {
            exerciseId: FIRST_EXERCISE_ID,
            sets: [1, 2, 3].map((setNumber) => ({
              id: `last-${setNumber}`,
              setNumber,
              weight: 60,
              repetitions: 12,
              restDuration: 90,
              startedAt: '2026-11-28T10:00:00+00:00',
              finishedAt: '2026-11-28T10:01:00+00:00',
            })),
          },
        ]),
      );

      load();
      fixture.detectChanges();

      const row = component.exercises[0].sets[2];
      expect(row.setNumber).toBe(3);
      expect(row.repetitions).toBe(12);
      expect(row.weight).toBe(60);

      const inputs = activeSlideElement()
        .querySelectorAll('.workout-session__set')[2]
        .querySelectorAll('.workout-session__set-input') as NodeListOf<HTMLInputElement>;
      expect(inputs[0].value).toBe('12');
      expect(inputs[1].value).toBe('60');

      expect(storedSession()?.sets).toEqual(
        jasmine.arrayWithExactContents([
          jasmine.objectContaining({
            exerciseId: FIRST_EXERCISE_ID,
            setNumber: 3,
            repetitions: 12,
            weight: 60,
            added: true,
          }),
        ]),
      );
    });

    it('no vuelve a añadir una serie extra que el usuario eliminó', () => {
      return setup().then(() => {
        const lastExecutions: ExerciseLastExecution[] = [
          {
            exerciseId: FIRST_EXERCISE_ID,
            sets: [1, 2, 3].map((setNumber) => ({
              id: `last-${setNumber}`,
              setNumber,
              weight: 60 + setNumber * 5,
              repetitions: 10 + setNumber,
              restDuration: 90,
              startedAt: '2026-11-28T10:00:00+00:00',
              finishedAt: '2026-11-28T10:01:00+00:00',
            })),
          },
        ];
        exerciseServiceSpy.getLatestExecutions.and.returnValue(
          of(lastExecutions),
        );

        load();
        fixture.detectChanges();
        expect(component.exercises[0].sets.length).toBe(3);

        component.removeSet(
          component.exercises[0],
          component.exercises[0].sets[2],
          new Event('click'),
        );
        fixture.detectChanges();
        expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([
          1, 2,
        ]);

        (
          component as unknown as { loadLatestExecutions: () => void }
        ).loadLatestExecutions();
        fixture.detectChanges();

        expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([
          1, 2,
        ]);
        expect(storedSession()?.sets).toEqual(
          jasmine.arrayWithExactContents([
            jasmine.objectContaining({
              exerciseId: FIRST_EXERCISE_ID,
              setNumber: 3,
              removed: true,
            }),
          ]),
        );
      });
    });

    it('sin historial no pinta la referencia de la última ejecución', () => {
      return setup().then(() => {
        exerciseServiceSpy.getLatestExecutions.and.returnValue(of([]));
        load();
        fixture.detectChanges();

        const firstRow = fixture.nativeElement.querySelector(
          '.workout-session__slide--active .workout-session__set',
        ) as HTMLElement;
        expect(firstRow.textContent).not.toContain('Última');
        expect(
          firstRow.querySelector('.workout-session__set-last'),
        ).toBeNull();
      });
    });

    it('no reutiliza una serie con un setNumber distinto', () => {
      return setup().then(() => {
        exerciseServiceSpy.getLatestExecutions.and.returnValue(
          of([
            {
              exerciseId: FIRST_EXERCISE_ID,
              sets: [
                {
                  id: 'last-1',
                  setNumber: 1,
                  weight: 65.5,
                  repetitions: 12,
                  restDuration: 90,
                  startedAt: '2026-11-28T10:00:00+00:00',
                  finishedAt: '2026-11-28T10:01:00+00:00',
                },
              ],
            },
          ]),
        );

        load();
        fixture.detectChanges();

        const rows = Array.from(
          fixture.nativeElement.querySelectorAll(
            '.workout-session__slide--active .workout-session__set',
          ) as NodeListOf<HTMLElement>,
        );
        expect(rows.length).toBe(2);
        expect(rows[0].textContent).toContain('Última');
        expect(rows[0].textContent).toContain('12 × 65,5 kg');
        // La serie 2 no existía en la última sesión: no se reutiliza la 1.
        expect(rows[1].textContent).not.toContain('Última');
        expect(rows[1].querySelector('.workout-session__set-last')).toBeNull();
      });
    });

    it('aplica el peso mayor en una sesión restaurada sin pisar una serie completada', async () => {
      storeSession({
        workoutId: WORKOUT_ID,
        routineId: ROUTINE_ID,
        routineName: 'Push A',
        startedAtLocal: '2026-11-12T10:00:00.000Z',
        currentExerciseIndex: 0,
        sets: [
          {
            exerciseId: FIRST_EXERCISE_ID,
            setNumber: 1,
            status: 'completed',
            setId: SET_ID,
            weight: 80,
            repetitions: 10,
            startedAt: '2026-11-12T10:00:00.000Z',
            finishedAt: '2026-11-12T10:01:00.000Z',
          },
          {
            exerciseId: FIRST_EXERCISE_ID,
            setNumber: 2,
            status: 'pending',
          },
        ],
      });

      await setup();
      exerciseServiceSpy.getLatestExecutions.and.returnValue(
        of([
          {
            exerciseId: FIRST_EXERCISE_ID,
            sets: [
              {
                id: 'last-1',
                setNumber: 1,
                weight: 65.5,
                repetitions: 12,
                restDuration: 90,
                startedAt: '2026-11-28T10:00:00+00:00',
                finishedAt: '2026-11-28T10:01:00+00:00',
              },
              {
                id: 'last-2',
                setNumber: 2,
                weight: 70,
                repetitions: 8,
                restDuration: 90,
                startedAt: '2026-11-28T10:02:00+00:00',
                finishedAt: '2026-11-28T10:03:00+00:00',
              },
            ],
          },
        ]),
      );

      load();
      fixture.detectChanges();

      expect(component.restoredFromStorage).toBeTrue();
      // La serie completada conserva el peso registrado (80).
      expect(component.exercises[0].sets[0].weight).toBe(80);
      // La pendiente intacta recibe el peso mayor de la última sesión (70).
      expect(component.exercises[0].sets[1].weight).toBe(70);
    });

  it('mantiene un aria-live oculto y sin pista visible de swipe', () => {
    return setup().then(() => {
      load();

      const live = fixture.nativeElement.querySelector(
        '[aria-live="polite"]',
      ) as HTMLElement;
      expect(live).not.toBeNull();
      expect(live.classList).toContain('visually-hidden');
      expect(live.getAttribute('role')).toBe('status');
      expect(fixture.nativeElement.querySelector('.workout-session__hint')).toBeNull();
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'Desliza: derecha',
      );
    });
  });

  it('usa el nombre de la primera rutina del GET si no hay routineName en el estado', () => {
    return setup().then(() => {
      load();
      expect(component.routineName).toBe('Push A');
      expect(topbarService.context()?.title).toBe('Push A');
    });
  });

  it('muestra empty state con Finalizar y Volver cuando el GET devuelve []', () => {
    return setup().then(() => {
      load([]);

      expect(component.showEmpty).toBeTrue();
      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('Esta rutina no tiene ejercicios');
      expect(text).toContain('Finalizar entrenamiento');
      expect(text).toContain('Volver a rutinas');
      expect(fixture.nativeElement.querySelector('.workout-session__check')).toBeNull();
    });
  });

  it('un ejercicio con series = 0 no muestra filas ni check y lo informa', () => {
    return setup().then(() => {
      load([
        makeExercise({ sets: 0 }),
        makeExercise({ id: 're-2', exerciseId: 'ex-2', exercise: 'Remo', order: 2, sets: 1 }),
      ]);

      expect(component.exercises[0].sets.length).toBe(0);
      expect(activeSlideElement().textContent).toContain(
        'Este ejercicio no tiene series configuradas',
      );
      expect(activeSlideElement().querySelector('.workout-session__check')).toBeNull();
      expect(component.totalSets).toBe(1);

      component.goTo(1);
      fixture.detectChanges();
      expect(
        activeSlideElement().querySelectorAll('.workout-session__check').length,
      ).toBe(1);
    });
  });

  it('un error de carga muestra app-error-state y permite reintentar', () => {
    return setup().then(() => {
      exercisesRequest().flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(component.loadError).toBeTrue();
      expect(component.loading).toBeFalse();
      const errorState = fixture.nativeElement.querySelector('app-error-state') as HTMLElement;
      expect(errorState).not.toBeNull();
      expect(errorState.textContent).toContain('No pudimos cargar los ejercicios');
      expect(errorState.textContent).toContain('Reintentar');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Finalizar entrenamiento',
      );

      const retry = Array.from(errorState.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Reintentar',
      ) as HTMLButtonElement;
      retry.click();
      fixture.detectChanges();
      expect(component.loading).toBeTrue();
      load();
      expect(component.loadError).toBeFalse();
      expect(component.exercises.length).toBe(2);
    });
  });

  // ---------------------------------------------------------------------------
  // Swipe y accesibilidad
  // ---------------------------------------------------------------------------

  it('el swipe izquierdo pasa al siguiente y el derecho al anterior', () => {
    return setup().then(() => {
      load();

      carouselPointer('pointerdown', 200, 100);
      carouselPointer('pointermove', 120, 100);
      carouselPointer('pointerup', 120, 100);
      fixture.detectChanges();
      expect(component.activeIndex).toBe(1);

      carouselPointer('pointerdown', 120, 100);
      carouselPointer('pointermove', 200, 100);
      carouselPointer('pointerup', 200, 100);
      fixture.detectChanges();
      expect(component.activeIndex).toBe(0);
    });
  });

  it('en los extremos el swipe no sale ni finaliza la sesión', () => {
    return setup().then(() => {
      load();

      carouselPointer('pointerdown', 120, 100);
      carouselPointer('pointermove', 200, 100);
      carouselPointer('pointerup', 200, 100);
      expect(component.activeIndex).toBe(0);

      component.goTo(1);
      carouselPointer('pointerdown', 200, 100);
      carouselPointer('pointermove', 120, 100);
      carouselPointer('pointerup', 120, 100);
      expect(component.activeIndex).toBe(1);

      http.expectNone((request) => request.method === 'PATCH');
      expect(component.finishModalOpen).toBeFalse();
    });
  });

  it('un gesto vertical no cambia de ejercicio', () => {
    return setup().then(() => {
      load();

      carouselPointer('pointerdown', 200, 100);
      carouselPointer('pointermove', 198, 180);
      carouselPointer('pointerup', 198, 180);

      expect(component.activeIndex).toBe(0);
      expect(component.dragging).toBeFalse();
      expect(component.carouselOffset).toBe(0);
    });
  });

  it('el gesto no se inicia al pulsar el check', () => {
    return setup().then(() => {
      load();
      const check = activeCheck();

      carouselPointer('pointerdown', 200, 100, check);
      carouselPointer('pointermove', 120, 100);
      carouselPointer('pointerup', 120, 100);

      expect(component.activeIndex).toBe(0);
      http.expectNone((request) => request.method === 'POST');
    });
  });

  it('no hay botones Anterior/Siguiente ni navegación con flechas (D6b)', () => {
    return setup().then(() => {
      load();

      const labels = Array.from(
        fixture.nativeElement.querySelectorAll(
          'button',
        ) as NodeListOf<HTMLButtonElement>,
      ).map((button) => button.getAttribute('aria-label') ?? button.textContent ?? '');
      expect(labels.some((label) => /anterior|siguiente/i.test(label))).toBeFalse();
      expect(fixture.nativeElement.querySelector('.workout-session__prev')).toBeNull();
      expect(fixture.nativeElement.querySelector('.workout-session__next')).toBeNull();

      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      );
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      fixture.detectChanges();
      expect(component.activeIndex).toBe(0);
    });
  });

  it('renderiza todos los ejercicios en un track y solo el activo es interactivo', () => {
    return setup().then(() => {
      load();

      const track = fixture.nativeElement.querySelector(
        '.workout-session__track',
      ) as HTMLElement;
      expect(track).not.toBeNull();
      expect(track.style.transform).toBe('translateX(calc(0% + 0px))');

      const all = slides();
      expect(all.length).toBe(2);
      expect(all[0].classList).toContain('workout-session__slide--active');
      expect(all[0].hasAttribute('inert')).toBeFalse();
      expect(all[0].getAttribute('aria-hidden')).toBeNull();
      expect(all[1].classList).not.toContain('workout-session__slide--active');
      expect(all[1].hasAttribute('inert')).toBeTrue();
      expect(all[1].getAttribute('aria-hidden')).toBe('true');

      component.goTo(1);
      fixture.detectChanges();

      expect(track.style.transform).toBe('translateX(calc(-100% + 0px))');
      expect(all[0].hasAttribute('inert')).toBeTrue();
      expect(all[0].getAttribute('aria-hidden')).toBe('true');
      expect(all[1].hasAttribute('inert')).toBeFalse();
      expect(all[1].getAttribute('aria-hidden')).toBeNull();
    });
  });

  it('atenúa los slides inactivos sin escalar el contenido ni los inputs', () => {
    return setup().then(() => {
      load();
      const all = slides();
      const inactive = getComputedStyle(all[1]);
      const active = getComputedStyle(all[0]);

      expect(inactive.opacity).toBe('0.45');
      expect(active.opacity).toBe('1');
      // Sin `scale`: los inputs y el contenido conservan su tamaño real.
      expect(inactive.transform).toBe('none');
      expect(active.transform).toBe('none');

      const inputTransform = getComputedStyle(rowInputs(0)[0]).transform;
      expect(inputTransform).toBe('none');
    });
  });

  it('mueve el track durante el arrastre y hace snap al slide entrante', () => {
    return setup().then(() => {
      load();
      const track = fixture.nativeElement.querySelector(
        '.workout-session__track',
      ) as HTMLElement;

      carouselPointer('pointerdown', 200, 100);
      carouselPointer('pointermove', 120, 100);
      fixture.detectChanges();

      expect(component.dragging).toBeTrue();
      expect(component.carouselOffset).toBe(-80);
      expect(track.classList).toContain('workout-session__track--dragging');
      expect(track.style.transform).toBe('translateX(calc(0% - 80px))');

      carouselPointer('pointerup', 120, 100);
      fixture.detectChanges();

      expect(component.dragging).toBeFalse();
      expect(component.activeIndex).toBe(1);
      expect(component.carouselOffset).toBe(0);
      expect(track.classList).not.toContain('workout-session__track--dragging');
      expect(track.style.transform).toBe('translateX(calc(-100% + 0px))');
    });
  });

  it('anuncia el cambio de ejercicio con aria-live y persiste el índice', () => {
    return setup().then(() => {
      load();
      component.goTo(1);
      fixture.detectChanges();

      const live = fixture.nativeElement.querySelector(
        '[aria-live="polite"]',
      ) as HTMLElement;
      expect(live.textContent).toContain('Ejercicio 2 de 2: Sentadilla');
      expect(storedSession()?.currentExerciseIndex).toBe(1);
    });
  });

  it('el check es accesible y tiene etiqueta con serie, reps y peso', () => {
    return setup().then(() => {
      load();
      startExecution();
      const check = activeCheck();

      expect(check.getAttribute('role')).toBe('checkbox');
      expect(check.getAttribute('aria-checked')).toBe('false');
      expect(check.getAttribute('aria-label')).toBe(
        'Serie 1 de Press de banca, 10 repeticiones, 60 kilogramos',
      );
      expect(check.disabled).toBeFalse();
      expect(getComputedStyle(check).width).toBe('44px');
      expect(getComputedStyle(check).height).toBe('44px');
    });
  });

  // ---------------------------------------------------------------------------
  // sessionStorage: hidratación y degradación
  // ---------------------------------------------------------------------------

  it('hidrata marcas completed, setId e índice tras recargar, siempre con GET', async () => {
    storeSession({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: 'Push A',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 1,
      sets: [
        {
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 1,
          status: 'completed',
          setId: SET_ID,
        },
      ],
    });

    await setup();
    load();

    expect(component.restoredFromStorage).toBeTrue();
    expect(component.activeIndex).toBe(1);
    expect(component.exercises[0].sets[0].status).toBe('completed');
    expect(component.exercises[0].sets[0].setId).toBe(SET_ID);
    expect(component.exercises[0].sets[1].status).toBe('pending');
    expect(component.completedSets).toBe(1);
  });

  it('restaura los valores editados y las marcas de una serie completada', async () => {
    storeSession({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: 'Push A',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        {
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 1,
          status: 'completed',
          setId: SET_ID,
          weight: 72.5,
          repetitions: 6,
          startedAt: '2026-11-12T10:00:00.000Z',
          finishedAt: '2026-11-12T10:00:01.000Z',
        },
      ],
    });

    await setup();
    load();

    const row = component.exercises[0].sets[0];
    expect(row.status).toBe('completed');
    expect(row.weight).toBe(72.5);
    expect(row.repetitions).toBe(6);
    expect(row.startedAt).toBe('2026-11-12T10:00:00.000Z');
    expect(row.finishedAt).toBe('2026-11-12T10:00:01.000Z');
    const inputs = rowInputs(0);
    expect(inputs[0].value).toBe('6');
    expect(inputs[1].value).toBe('72.5');
  });

  it('usa paso de 2.5 kg en el peso y de 1 repetición en las reps', () => {
    return setup().then(() => {
      load();
      const inputs = rowInputs(0);
      const reps = inputs[0];
      const weight = inputs[1];

      expect(reps.type).toBe('number');
      expect(reps.getAttribute('step')).toBe('1');
      expect(reps.getAttribute('min')).toBe('1');
      expect(reps.getAttribute('inputmode')).toBe('numeric');

      expect(weight.type).toBe('number');
      expect(weight.getAttribute('step')).toBe('2.5');
      expect(weight.getAttribute('min')).toBe('0');
      expect(weight.getAttribute('inputmode')).toBe('decimal');
    });
  });

  it('hidrata la eliminación local de una serie pendiente', async () => {
    storeSession({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: 'Push A',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        {
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 2,
          status: 'pending',
          removed: true,
        },
      ],
    });

    await setup();
    load();

    expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([1]);
    expect(component.exercises[0].series).toBe(1);
    expect(component.totalSets).toBe(4);
    expect(storedSession()?.sets).toEqual([
      jasmine.objectContaining({ setNumber: 2, removed: true }),
    ]);
  });

  it('ignora una entrada de otro routineId', async () => {
    storeSession({
      workoutId: WORKOUT_ID,
      routineId: '33333333-3333-4333-8333-333333333333',
      routineName: 'Otra',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 1,
      sets: [
        {
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 1,
          status: 'completed',
          setId: SET_ID,
        },
      ],
    });

    await setup();
    load();

    expect(component.restoredFromStorage).toBeFalse();
    expect(component.activeIndex).toBe(0);
    expect(component.exercises[0].sets[0].status).toBe('pending');
    expect(component.completedSets).toBe(0);
  });

  it('ignora una entrada corrupta sin error visible', async () => {
    sessionStorage.setItem(workoutSessionKey(WORKOUT_ID), '{no-json');

    await setup();
    load();

    expect(component.restoredFromStorage).toBeFalse();
    expect(component.activeIndex).toBe(0);
    expect(component.completedSets).toBe(0);
  });

  it('degradación silenciosa si sessionStorage lanza al leer y escribir', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
    spyOn(Storage.prototype, 'setItem').and.throwError('bloqueado');

    return setup().then(() => {
      load();

      expect(component.exercises.length).toBe(2);
      expect(component.restoredFromStorage).toBeFalse();
      component.goTo(1);
      expect(component.activeIndex).toBe(1);
    });
  });

  // ---------------------------------------------------------------------------
  // Check de serie y POST
  // ---------------------------------------------------------------------------

  it('registra una serie con el payload exacto y solo la completa tras el 200', () => {
    return setup().then(() => {
      load();
      startExecution();
      const check = activeCheck();

      check.click();
      fixture.detectChanges();

      expect(component.savingSetKey).toBe(
        '11111111-1111-4111-8111-111111111111:1',
      );
      expect(activeCheck().disabled).toBeTrue();
      expect(activeCheck().getAttribute('aria-busy')).toBe('true');

      const request = setRequest();
      const body = request.request.body as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual([
        'exerciseId',
        'finishedAt',
        'repetitions',
        'setNumber',
        'startedAt',
        'weight',
      ]);
      expect(body['exerciseId']).toBe('11111111-1111-4111-8111-111111111111');
      expect(body['setNumber']).toBe(1);
      expect(body['weight']).toBe(60);
      expect(body['repetitions']).toBe(10);
      expect(body['restDuration']).toBeUndefined();
      expect(new Date(body['finishedAt'] as string).getTime()).toBeGreaterThan(
        new Date(body['startedAt'] as string).getTime(),
      );
      expect((body['finishedAt'] as string).endsWith('Z')).toBeTrue();

      // Aún no completada antes del 200.
      expect(component.exercises[0].sets[0].status).toBe('saving');

      request.flush({ success: true, message: 'Serie registrada correctamente', data: SET_ID });
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.exercises[0].sets[0].setId).toBe(SET_ID);
      expect(component.savingSetKey).toBeNull();
      expect(component.completedSets).toBe(1);
      expect(component.progressPercent).toBe(20);
      expect(activeCheck().getAttribute('aria-checked')).toBe('true');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Serie 1 de Press de banca registrada',
      );
      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 1,
          status: 'completed',
          setId: SET_ID,
          weight: 60,
          repetitions: 10,
          startedAt: body['startedAt'],
          finishedAt: body['finishedAt'],
        }),
      ]);
    });
  });

  it('usa los valores editados de la fila en el POST', () => {
    return setup().then(() => {
      load();
      const inputs = rowInputs(0);
      typeInto(inputs[0], '12');
      typeInto(inputs[1], '72.5');
      fixture.detectChanges();

      startExecution();
      activeCheck().click();
      const body = setRequest().request.body as Record<string, unknown>;

      expect(body['repetitions']).toBe(12);
      expect(body['weight']).toBe(72.5);
      expect(body['setNumber']).toBe(1);
    });
  });

  it('valida reps/peso antes del POST y muestra el error inline', () => {
    return setup().then(() => {
      load();
      const inputs = rowInputs(0);
      typeInto(inputs[0], '0');
      fixture.detectChanges();

      startExecution();
      activeCheck().click();
      fixture.detectChanges();

      http.expectNone((request) => request.method === 'POST');
      expect(component.exercises[0].sets[0].status).toBe('pending');
      const error = fixture.nativeElement.querySelector(
        '.workout-session__set-error[role="alert"]',
      ) as HTMLElement;
      expect(error.textContent).toContain('Las repeticiones deben ser un número entero mayor que 0');
      expect(component.savingSetKey).toBeNull();
    });
  });

  it('corrige reps/kg de una serie completada con PUT y las marcas originales', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      const postRequest = setRequest();
      const postBody = postRequest.request.body as Record<string, unknown>;
      postRequest.flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('completed');

      const inputs = rowInputs(0);
      typeInto(inputs[0], '5');
      fixture.detectChanges();

      expect(component.savingSetKey).toBe('11111111-1111-4111-8111-111111111111:1');
      expect(rowInputs(0)[0].disabled).toBeTrue();
      expect(activeCheck().disabled).toBeTrue();

      const request = updateRequest();
      expect(request.request.url).toBe(
        `${BASE_URL}/workouts/${WORKOUT_ID}/sets/${SET_ID}`,
      );
      const body = request.request.body as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual([
        'exerciseId',
        'finishedAt',
        'repetitions',
        'setNumber',
        'startedAt',
        'weight',
      ]);
      expect(body['repetitions']).toBe(5);
      expect(body['weight']).toBe(60);
      expect(body['setNumber']).toBe(1);
      expect(body['startedAt']).toBe(postBody['startedAt']);
      expect(body['finishedAt']).toBe(postBody['finishedAt']);
      expect(body['restDuration']).toBeUndefined();

      request.flush({ success: true, message: 'Serie actualizada correctamente', data: SET_ID });
      fixture.detectChanges();

      const row = component.exercises[0].sets[0];
      expect(row.status).toBe('completed');
      expect(row.repetitions).toBe(5);
      expect(row.weight).toBe(60);
      expect(component.savingSetKey).toBeNull();
      expect(storedSession()?.sets[0]).toEqual(
        jasmine.objectContaining({ repetitions: 5, weight: 60, setId: SET_ID }),
      );
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Serie 1 de Press de banca actualizada',
      );
    });
  });

  it('corrige el kg de una serie completada y conserva el estado completed', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      typeInto(rowInputs(0)[1], '65.25');
      fixture.detectChanges();

      const body = updateRequest().request.body as Record<string, unknown>;
      expect(body['weight']).toBe(65.25);
      expect(body['repetitions']).toBe(10);
    });
  });

  it('no envía PUT si el valor de una serie completada no cambia', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      typeInto(rowInputs(0)[0], '10');
      fixture.detectChanges();

      http.expectNone((request) => request.method === 'PUT');
      expect(component.exercises[0].sets[0].status).toBe('completed');
    });
  });

  const updateErrors: readonly { status: number; label: string }[] = [
    { status: 400, label: '400' },
    { status: 409, label: '409' },
    { status: 500, label: '500' },
    { status: 401, label: '401' },
  ];

  for (const { status, label } of updateErrors) {
    it(`restaura los valores y mantiene completed ante un ${label} del PUT`, () => {
      return setup().then(() => {
        load();
        startExecution();
        activeCheck().click();
        flushSetRequest(setRequest());
        fixture.detectChanges();

        typeInto(rowInputs(0)[0], '4');
        fixture.detectChanges();
        updateRequest().flush(
          { success: false, message: `Error ${label}` },
          { status, statusText: `Status ${label}` },
        );
        fixture.detectChanges();

        const row = component.exercises[0].sets[0];
        expect(row.status).toBe('completed');
        expect(row.repetitions).toBe(10);
        expect(row.weight).toBe(60);
        expect(component.savingSetKey).toBeNull();
        expect(rowInputs(0)[0].value).toBe('10');
        expect(rowInputs(0)[0].disabled).toBeFalse();
      });
    });
  }

  it('restaura los valores ante un fallo de red del PUT', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      typeInto(rowInputs(0)[1], '99');
      updateRequest().error(new ProgressEvent('error'), {
        status: 0,
        statusText: 'Unknown Error',
      });
      fixture.detectChanges();

      const row = component.exercises[0].sets[0];
      expect(row.status).toBe('completed');
      expect(row.weight).toBe(60);
      expect(component.savingSetKey).toBeNull();
      expect(activeWorkoutService.clear).not.toHaveBeenCalled();
    });
  });

  it('un 404 del PUT marca workoutNotFound y mantiene la fila completada', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      typeInto(rowInputs(0)[0], '3');
      updateRequest().flush(
        { success: false, message: 'Serie no encontrada' },
        { status: 404, statusText: 'Not Found' },
      );
      fixture.detectChanges();

      expect(component.workoutNotFound).toBeTrue();
      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.exercises[0].sets[0].repetitions).toBe(10);
      expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
    });
  });

  it('un 409 «no activo» del PUT limpia el entrenamiento activo', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      typeInto(rowInputs(0)[0], '7');
      updateRequest().flush(
        { success: false, message: 'El entrenamiento no está activo' },
        { status: 409, statusText: 'Conflict' },
      );
      fixture.detectChanges();

      expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
      expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
      expect(component.exercises[0].sets[0].status).toBe('completed');
    });
  });

  it('el check de una serie completada está habilitado y la desmarca con una sola DELETE sin quitar la fila', () => {
    return setup().then(() => {
      completeFirstSet();
      const deletedKey = '11111111-1111-4111-8111-111111111111:1';
      const rowsBefore = component.exercises[0].sets.length;
      expect(component.completedSets).toBe(1);
      expect(component.progressPercent).toBe(20);

      expect(activeCheck().disabled).toBeFalse();
      expect(activeCheck().getAttribute('aria-disabled')).toBeNull();
      expect(activeCheck().getAttribute('aria-label')).toContain(
        'Completada. Pulsa para desmarcar la serie.',
      );

      activeCheck().click();
      fixture.detectChanges();

      // Una única DELETE en vuelo: no hay POST, ni modal, ni borrado optimista.
      expect(modalElement()).toBeNull();
      expect(component.deletingSetKey).toBe(deletedKey);
      expect(activeCheck().getAttribute('aria-busy')).toBe('true');
      expect(activeCheck().disabled).toBeTrue();
      expect(component.exercises[0].sets.length).toBe(rowsBefore);
      expect(component.exercises[0].sets[0].status).toBe('completed');
      http.expectNone((request) => request.method === 'POST');
      expect(
        fixture.nativeElement.querySelector(`[data-set-key="${deletedKey}"]`),
      ).not.toBeNull();

      deleteRequest().flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      // La fila no se quita: vuelve a pendiente con sus datos y sin setId/marcas.
      const row = component.exercises[0].sets[0];
      expect(component.deletingSetKey).toBeNull();
      expect(component.exercises[0].sets.length).toBe(rowsBefore);
      expect(row.setNumber).toBe(1);
      expect(row.status).toBe('pending');
      expect(row.repetitions).toBe(10);
      expect(row.weight).toBe(60);
      expect(row.setId).toBeNull();
      expect(row.startedAt).toBeUndefined();
      expect(row.finishedAt).toBeUndefined();
      expect(row.errorMessage).toBeNull();
      expect(component.completedSets).toBe(0);
      expect(component.pendingSets).toBe(5);
      expect(component.progressPercent).toBe(0);
      expect(component.exerciseProgress[0].percent).toBe(0);
      expect(
        fixture.nativeElement.querySelector(`[data-set-key="${deletedKey}"]`),
      ).not.toBeNull();
      expect(document.activeElement).toBe(activeCheck());
      expect(component.announcement).toContain(
        'Serie 1 de Press de banca desmarcada.',
      );
      // Ni completada ni eliminada: al recargar debe quedar pendiente.
      expect(storedSession()?.sets).toEqual([]);
      http.expectNone((request) => request.method === 'DELETE');
    });
  });

  it('tras desmarcar, un nuevo check registra la fila con el mismo setNumber, reps y kg', () => {
    return setup().then(() => {
      completeFirstSet();
      const deletedKey = '11111111-1111-4111-8111-111111111111:1';

      activeCheck().click();
      deleteRequest().flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();
      expect(component.exercises[0].sets[0].status).toBe('pending');

      activeCheck().click();
      fixture.detectChanges();

      expect(component.savingSetKey).toBe(deletedKey);
      const request = setRequest();
      const body = request.request.body as Record<string, unknown>;
      expect(body['setNumber']).toBe(1);
      expect(body['repetitions']).toBe(10);
      expect(body['weight']).toBe(60);

      request.flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.exercises[0].sets[0].setId).toBe(SET_ID);
      expect(component.completedSets).toBe(1);
      http.expectNone((pending) => pending.method === 'DELETE');
    });
  });

  it('un error del DELETE al desmarcar deja la fila completada y no la quita', () => {
    return setup().then(() => {
      completeFirstSet();
      const deletedKey = '11111111-1111-4111-8111-111111111111:1';

      activeCheck().click();
      deleteRequest().flush(
        { success: false, message: 'Error interno', errorId: 'e2e' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      fixture.detectChanges();

      expect(component.deletingSetKey).toBeNull();
      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.exercises[0].sets[0].setId).toBe(SET_ID);
      expect(component.completedSets).toBe(1);
      expect(
        fixture.nativeElement.querySelector(`[data-set-key="${deletedKey}"]`),
      ).not.toBeNull();
      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({ setNumber: 1, status: 'completed' }),
      ]);

      // La fila sigue habilitada para reintentar el desmarcado.
      expect(activeCheck().disabled).toBeFalse();
      activeCheck().click();
      deleteRequest().flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();
      expect(component.exercises[0].sets[0].status).toBe('pending');
    });
  });

  it('desmarcar en exerciseComplete vuelve a preparar la serie pendiente', () => {
    return setup().then(() => {
      load([makeExercise({ sets: 1 })]);
      startExecution();
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      expect(component.phase).toBe('exerciseComplete');
      expect(component.currentSet).toBeNull();
      expect(activeCheck().disabled).toBeFalse();

      activeCheck().click();
      deleteRequest().flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      expect(component.phase).toBe('prep');
      expect(component.currentSetNumber).toBe(1);
      expect(component.exercises[0].sets[0].status).toBe('pending');
      expect(component.exercises[0].sets[0].setId).toBeNull();
      expect(activeCheck().disabled).toBeTrue();

      component.skipPrep();
      fixture.detectChanges();
      expect(component.phase).toBe('executing');
      expect(activeCheck().disabled).toBeFalse();
    });
  });

  it('una doble pulsación del check completado genera una sola DELETE', () => {
    return setup().then(() => {
      completeFirstSet();
      const slide = component.exercises[0];
      const row = slide.sets[0];

      component.uncheckSet(slide, row);
      component.uncheckSet(slide, row);
      component.toggleSet(slide, row);
      fixture.detectChanges();

      // `expectOne` falla si la doble pulsación hubiera generado otra petición.
      const request = deleteRequest();
      request.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('pending');
      http.expectNone((pending) => pending.method === 'DELETE');
    });
  });

  it('el botón oculto «Eliminar» del swipe inicia una única DELETE sin modal', () => {
    return setup().then(() => {
      completeFirstSet();
      const deletedKey = '11111111-1111-4111-8111-111111111111:1';

      swipeRowLeft(0);
      expect(component.openSetKey).toBe(deletedKey);
      expect(deleteAction().textContent).toContain('Eliminar');
      expect(modalElement()).toBeNull();

      deleteAction().click();
      fixture.detectChanges();

      expect(modalElement()).toBeNull();
      http.expectNone((request) => request.method === 'POST' || request.method === 'PUT');
      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.deletingSetKey).toBe(deletedKey);

      const request = deleteRequest();
      expect(request.request.body).toBeNull();
      expect(request.request.params.keys().length).toBe(0);

      // Una segunda invocación mientras vuela no genera otra petición.
      component.requestDeleteSet(
        component.exercises[0],
        component.exercises[0].sets[0],
      );
      http.expectNone((other) => other.method === 'DELETE');

      request.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();
      expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([2]);
    });
  });

  it('un 400 de validación se muestra inline en la fila y permite reintentar', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      fixture.detectChanges();

      setRequest().flush(
        {
          success: false,
          message: 'Errores de validación',
          errors: ['La fecha de fin debe ser posterior a la de inicio'],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('error');
      expect(component.exercises[0].sets[0].setId).toBeNull();
      expect(component.savingSetKey).toBeNull();
      const rowError = fixture.nativeElement.querySelector(
        '.workout-session__set-error',
      ) as HTMLElement;
      expect(rowError).not.toBeNull();
      expect(rowError.getAttribute('role')).toBe('alert');
      expect(rowError.textContent).toContain('La fecha de fin debe ser posterior');
      expect(storedSession()?.sets).toEqual([]);
      expect(activeCheck().disabled).toBeFalse();

      // Reintento manual: nueva petición y esta vez 200.
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();
      expect(component.exercises[0].sets[0].status).toBe('completed');
    });
  });

  it('un 409 de duplicado se muestra con showBusiness y no completa la fila', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().flush(
        { success: false, message: 'Ya existe una serie con ese número para este ejercicio' },
        { status: 409, statusText: 'Conflict' },
      );
      fixture.detectChanges();

      expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
      expect(
        (alertService.showBusiness as jasmine.Spy).calls.mostRecent().args[0],
      ).toEqual(
        jasmine.objectContaining({
          message: 'Ya existe una serie con ese número para este ejercicio',
        }),
      );
      expect(component.exercises[0].sets[0].status).toBe('error');
      expect(component.exercises[0].sets[0].setId).toBeNull();
      expect(component.completedSets).toBe(0);
      // Un duplicado no invalida el entrenamiento activo.
      expect(activeWorkoutService.clear).not.toHaveBeenCalled();
      expect(activeWorkoutService.refresh).not.toHaveBeenCalled();
      const rowError = fixture.nativeElement.querySelector(
        '.workout-session__set-error',
      ) as HTMLElement;
      expect(rowError.textContent).toContain('Ya existe una serie con ese número');
    });
  });

  it('un 409 «no activo» limpia el activo y refresca el estado', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().flush(
        { success: false, message: 'El entrenamiento no está activo' },
        { status: 409, statusText: 'Conflict' },
      );
      fixture.detectChanges();

      expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
      expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
      expect(activeWorkoutService.refresh).toHaveBeenCalledTimes(1);
      expect(component.exercises[0].sets[0].status).toBe('error');
    });
  });

  it('un 404 de la serie marca workoutNotFound y ofrece volver sin duplicar inline', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().flush(
        { success: false, message: 'Entrenamiento no encontrado' },
        { status: 404, statusText: 'Not Found' },
      );
      fixture.detectChanges();

      expect(component.workoutNotFound).toBeTrue();
      expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
      expect(component.exercises[0].sets[0].status).toBe('error');
      expect(component.exercises[0].sets[0].errorMessage).toBeNull();
      expect(fixture.nativeElement.querySelector('.workout-session__set-error')).toBeNull();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'El entrenamiento ya no está disponible',
      );
    });
  });

  const globalSetErrors: readonly { status: number; label: string }[] = [
    { status: 500, label: '500' },
    { status: 401, label: '401' },
  ];

  for (const { status, label } of globalSetErrors) {
    it(`un ${label} de la serie deja la fila reintentable sin mensaje inline duplicado`, () => {
      return setup().then(() => {
        load();
        startExecution();
        activeCheck().click();
        setRequest().flush(
          { success: false, message: `Error ${label}` },
          { status, statusText: `Status ${label}` },
        );
        fixture.detectChanges();

        expect(component.exercises[0].sets[0].status).toBe('error');
        expect(component.exercises[0].sets[0].errorMessage).toBeNull();
        expect(component.completedSets).toBe(0);
        expect(component.savingSetKey).toBeNull();
        expect(activeCheck().disabled).toBeFalse();
        expect(activeWorkoutService.clear).not.toHaveBeenCalled();
        expect(activeWorkoutService.refresh).not.toHaveBeenCalled();
      });
    });
  }

  it('un fallo de red de la serie no la completa y permite reintentar', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().error(new ProgressEvent('error'), {
        status: 0,
        statusText: 'Unknown Error',
      });
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('error');
      expect(component.completedSets).toBe(0);
      expect(alertService.showBusiness).not.toHaveBeenCalled();
      expect(activeWorkoutService.clear).not.toHaveBeenCalled();

      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();
      expect(component.exercises[0].sets[0].status).toBe('completed');
    });
  });

  it('un doble toque genera una sola petición y bloquea el resto de checks', () => {
    return setup().then(() => {
      load();
      startExecution();

      component.toggleSet(component.exercises[0], component.exercises[0].sets[0]);
      component.toggleSet(component.exercises[0], component.exercises[0].sets[0]);
      component.toggleSet(component.exercises[0], component.exercises[0].sets[1]);
      fixture.detectChanges();

      expect(activeCheck(1).disabled).toBeTrue();
      const request = setRequest();
      request.flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.exercises[0].sets[1].status).toBe('pending');
    });
  });

  it('una fila completada no vuelve a enviar POST: el check la desmarca con DELETE', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      component.toggleSet(component.exercises[0], component.exercises[0].sets[0]);
      fixture.detectChanges();
      http.expectNone((request) => request.method === 'POST');
      expect(component.deletingSetKey).toBe(
        '11111111-1111-4111-8111-111111111111:1',
      );

      deleteRequest().flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();
      expect(component.exercises[0].sets[0].status).toBe('pending');
    });
  });

  it('solo habilita el check de la serie actual y explica el resto', () => {
    return setup().then(() => {
      load();

      // En preparación todos los checks pendientes están deshabilitados.
      expect(activeCheck(0).disabled).toBeTrue();
      expect(activeCheck(0).getAttribute('title')).toContain('Primero inicia');

      startExecution();

      expect(activeCheck(0).disabled).toBeFalse();
      expect(activeCheck(1).disabled).toBeTrue();
      expect(activeCheck(1).getAttribute('title')).toContain('Completa primero la serie 1');

      activeCheck(1).click();
      http.expectNone((request) => request.method === 'POST');
      expect(component.exercises[0].sets[1].status).toBe('pending');
    });
  });

  it('la numeración continúa si se repite el mismo exerciseId (R1)', () => {
    return setup().then(() => {
      load([
        makeExercise({ id: 're-1', exerciseId: 'same', sets: 1, order: 1 }),
        makeExercise({
          id: 're-2',
          exerciseId: 'same',
          exercise: 'Press inclinado',
          sets: 1,
          order: 2,
        }),
      ]);

      expect(component.exercises[0].sets[0].setNumber).toBe(1);
      expect(component.exercises[1].sets[0].setNumber).toBe(2);
      expect(component.exercises[1].continuesNumbering).toBeTrue();

      component.goTo(1);
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Continúa la numeración de este ejercicio',
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Eliminación local de series pendientes (swipe izquierda)
  // ---------------------------------------------------------------------------

  it('revela «Eliminar» al deslizar a la izquierda una serie pendiente', () => {
    return setup().then(() => {
      load();

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 100, 100);
      rowPointer(0, 'pointerup', 100, 100);
      fixture.detectChanges();

      expect(component.openSetKey).toBe('11111111-1111-4111-8111-111111111111:1');
      expect((setRows()[0] as HTMLElement).style.transform).toBe('translateX(-96px)');
      const action = fixture.nativeElement.querySelector(
        '.workout-session__set-delete',
      ) as HTMLButtonElement;
      expect(action).not.toBeNull();
      expect(action.textContent).toContain('Eliminar');
      expect(
        fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
      ).not.toBeNull();
    });
  });

  it('una fila pendiente cerrada no renderiza la capa roja de eliminar', () => {
    return setup().then(() => {
      load();

      expect(
        fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('.workout-session__set-delete'),
      ).toBeNull();
    });
  });

  it('pinta la acción «Eliminar» en rojo, a ancho completo y sin transparencia', () => {
    return setup().then(() => {
      load();

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 100, 100);
      rowPointer(0, 'pointerup', 100, 100);
      fixture.detectChanges();

      const action = fixture.nativeElement.querySelector(
        '.workout-session__set-delete',
      ) as HTMLButtonElement;
      const style = getComputedStyle(action);
      expect(style.backgroundColor).toBe('rgb(225, 29, 72)');
      expect(style.color).toBe('rgb(255, 255, 255)');
      expect(style.width).toBe('96px');
      expect(parseFloat(style.height)).toBeGreaterThan(0);
      expect(style.opacity).toBe('1');
    });
  });

  it('cierra la acción si el swipe no supera el umbral de 44 px', () => {
    return setup().then(() => {
      load();

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 170, 100);
      rowPointer(0, 'pointerup', 170, 100);
      fixture.detectChanges();

      expect(component.openSetKey).toBeNull();
      expect((setRows()[0] as HTMLElement).style.transform).toBe('translateX(0px)');
      expect(
        fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
      ).toBeNull();
    });
  });

  it('elimina una serie pendiente sin llamada HTTP y actualiza progreso y storage', () => {
    return setup().then(() => {
      load();
      startExecution();
      // Completa la serie 1 (actual) para comprobar que el storage conserva lo completo.
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();
      expect(component.completedSets).toBe(1);
      expect(component.phase).toBe('rest');

      // Borra la serie 2 pendiente mientras el descanso global sigue en curso.
      rowPointer(1, 'pointerdown', 200, 100);
      rowPointer(1, 'pointermove', 100, 100);
      rowPointer(1, 'pointerup', 100, 100);
      fixture.detectChanges();

      const action = fixture.nativeElement.querySelector(
        '.workout-session__set-delete',
      ) as HTMLButtonElement;
      action.click();
      fixture.detectChanges();

      expect(component.exercises[0].sets.length).toBe(1);
      expect(component.exercises[0].sets[0].setNumber).toBe(1);
      expect(component.exercises[0].series).toBe(1);
      expect(component.totalSets).toBe(4);
      expect(component.completedSets).toBe(1);
      expect(component.phase).toBe('rest');
      expect(component.openSetKey).toBeNull();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Serie 2 de Press de banca eliminada',
      );

      const segments = fixture.nativeElement.querySelectorAll(
        '.workout-session__segment',
      ) as NodeListOf<HTMLElement>;
      expect(segments[0].getAttribute('aria-label')).toBe('Press de banca: 1 de 1 series');
      expect(segments[0].getAttribute('aria-valuenow')).toBe('100');

      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({ setNumber: 1, status: 'completed' }),
        jasmine.objectContaining({ setNumber: 2, status: 'pending', removed: true }),
      ]);
      http.expectNone((request) => request.method === 'DELETE');
    });
  });

  it('una fila en error se elimina en local con «Eliminar» sin llamada HTTP', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().flush(
        { success: false, message: 'Error interno' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('error');

      swipeRowLeft(0);
      deleteAction().click();
      fixture.detectChanges();

      expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([2]);
      expect(component.exercises[0].series).toBe(1);
      http.expectNone((request) => request.method === 'DELETE');
      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 1,
          status: 'pending',
          removed: true,
        }),
      ]);
    });
  });

  it('un swipe izquierdo sobre una fila pendiente no cambia de ejercicio', () => {
    return setup().then(() => {
      load();
      expect(component.activeIndex).toBe(0);

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 80, 100);
      rowPointer(0, 'pointerup', 80, 100);
      fixture.detectChanges();

      expect(component.activeIndex).toBe(0);
      expect(component.openSetKey).not.toBeNull();
    });
  });

  it('una serie completada puede eliminarse desde el botón oculto del swipe', () => {
    return setup().then(() => {
      completeFirstSet();

      expect(component.canDeleteSet(component.exercises[0].sets[0])).toBeTrue();
      const deletedKey = '11111111-1111-4111-8111-111111111111:1';
      const actionsInRow = (): Element | null =>
        fixture.nativeElement.querySelector(
          `[data-set-key="${deletedKey}"] .workout-session__set-delete`,
        );
      // Cerrada no hay capa roja ni botón.
      expect(actionsInRow()).toBeNull();

      swipeRowLeft(0);

      expect(component.openSetKey).toBe(deletedKey);
      expect(actionsInRow()).not.toBeNull();
    });
  });

  it('un swipe sobre una fila completada abre «Eliminar» y no cambia de ejercicio', () => {
    return setup().then(() => {
      completeFirstSet();
      expect(component.activeIndex).toBe(0);

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 80, 100);
      rowPointer(0, 'pointerup', 80, 100);
      fixture.detectChanges();

      expect(component.activeIndex).toBe(0);
      expect(component.openSetKey).toBe('11111111-1111-4111-8111-111111111111:1');
      expect(component.exercises[0].sets.length).toBe(2);
      expect(
        fixture.nativeElement.querySelector('.workout-session__set-delete'),
      ).not.toBeNull();
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'no se puede eliminar',
      );
      http.expectNone((request) => request.method === 'DELETE');
    });
  });

  it('la acción revelada se puede enfocar y usar con teclado', () => {
    return setup().then(() => {
      load();

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 100, 100);
      rowPointer(0, 'pointerup', 100, 100);
      fixture.detectChanges();

      const action = fixture.nativeElement.querySelector(
        '.workout-session__set-delete',
      ) as HTMLButtonElement;
      action.focus();
      fixture.detectChanges();

      expect(component.openSetKey).toBe('11111111-1111-4111-8111-111111111111:1');
      expect((setRows()[0] as HTMLElement).style.transform).toBe('translateX(-96px)');
      expect(action.getAttribute('aria-label')).toContain('Eliminar serie 1');
    });
  });

  it('un pointerdown fuera de la fila abierta cierra la acción y vuelve a la posición inicial', () => {
    return setup().then(() => {
      load();

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 100, 100);
      rowPointer(0, 'pointerup', 100, 100);
      fixture.detectChanges();
      expect(component.openSetKey).not.toBeNull();

      const outside = fixture.nativeElement.querySelector(
        '.workout-session__progress',
      ) as HTMLElement;
      outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      fixture.detectChanges();

      expect(component.openSetKey).toBeNull();
      expect((setRows()[0] as HTMLElement).style.transform).toBe('translateX(0px)');
    });
  });

  it('tocar otra fila cierra la acción abierta', () => {
    return setup().then(() => {
      load();

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 100, 100);
      rowPointer(0, 'pointerup', 100, 100);
      fixture.detectChanges();
      expect(component.openSetKey).not.toBeNull();

      rowPointer(1, 'pointerdown', 200, 100);
      fixture.detectChanges();

      expect(component.openSetKey).toBeNull();
      expect((setRows()[0] as HTMLElement).style.transform).toBe('translateX(0px)');
    });
  });

  it('al mover el foco fuera de la fila abierta se cierra la acción', () => {
    return setup().then(() => {
      load();
      component.revealSet(component.exercises[0], component.exercises[0].sets[0]);
      fixture.detectChanges();
      expect(component.openSetKey).not.toBeNull();

      const outsideButton = fixture.nativeElement.querySelector(
        '.workout-session__timer-action--primary',
      ) as HTMLButtonElement;
      outsideButton.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      fixture.detectChanges();

      expect(component.openSetKey).toBeNull();
      expect((setRows()[0] as HTMLElement).style.transform).toBe('translateX(0px)');
    });
  });

  it('un pointerdown dentro de la fila abierta no la cierra y Eliminar sigue funcionando', () => {
    return setup().then(() => {
      load();

      rowPointer(0, 'pointerdown', 200, 100);
      rowPointer(0, 'pointermove', 100, 100);
      rowPointer(0, 'pointerup', 100, 100);
      fixture.detectChanges();

      const action = fixture.nativeElement.querySelector(
        '.workout-session__set-delete',
      ) as HTMLButtonElement;
      action.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, pointerId: 5, pointerType: 'mouse' }),
      );
      fixture.detectChanges();
      expect(component.openSetKey).not.toBeNull();
      expect((setRows()[0] as HTMLElement).style.transform).toBe('translateX(-96px)');

      action.click();
      fixture.detectChanges();

      expect(component.exercises[0].sets.length).toBe(1);
      expect(component.openSetKey).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Eliminación real de una serie completada — ANG-016
  // ---------------------------------------------------------------------------

  it('con 200 quita la fila del DOM solo tras el DELETE y actualiza progreso, storage y foco', () => {
    return setup().then(() => {
      completeFirstSet();
      const deletedKey = '11111111-1111-4111-8111-111111111111:1';
      const rowsBefore = activeSlideElement().querySelectorAll('[data-set-key]').length;
      expect(
        fixture.nativeElement.querySelector(`[data-set-key="${deletedKey}"]`),
      ).not.toBeNull();

      swipeRowLeft(0);
      deleteAction().click();
      fixture.detectChanges();
      expect(modalElement()).toBeNull();

      // La fila sigue visible, completada y bloqueada con spinner.
      expect(component.deletingSetKey).toBe(deletedKey);
      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.completedSets).toBe(1);
      expect(activeCheck(0).disabled).toBeTrue();
      expect(activeCheck(0).getAttribute('aria-busy')).toBe('true');
      expect(activeCheck(0).getAttribute('aria-disabled')).toBe('true');
      expect(fixture.nativeElement.querySelector('.workout-session__check-spinner')).not.toBeNull();
      expect(rowInputs(0).every((input) => input.disabled)).toBeTrue();
      expect(component.canFinish).toBeFalse();
      expect(component.canAddSet).toBeFalse();
      component.openFinishModal();
      expect(component.finishModalOpen).toBeFalse();
      expect(component.goTo(1)).toBeFalse();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Eliminando serie 1 de Press de banca',
      );
      expect(activeSlideElement().querySelectorAll('[data-set-key]').length).toBe(rowsBefore);

      const request = deleteRequest();
      expect(request.request.body).toBeNull();
      expect(request.request.params.keys().length).toBe(0);
      request.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      expect(component.deletingSetKey).toBeNull();
      expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([2]);
      expect(component.exercises[0].series).toBe(1);
      expect(component.totalSets).toBe(4);
      expect(component.completedSets).toBe(0);
      expect(component.progressPercent).toBe(0);
      expect(component.exercises[0].sets[0].status).toBe('pending');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Serie 1 de Press de banca eliminada.',
      );
      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 1,
          status: 'pending',
          removed: true,
        }),
      ]);
      http.expectNone((pending) => pending.method === 'DELETE');

      // La fila eliminada desaparece del DOM y el total baja; no queda capa roja.
      const rowsAfter = activeSlideElement().querySelectorAll('[data-set-key]');
      expect(rowsAfter.length).toBe(rowsBefore - 1);
      expect(
        fixture.nativeElement.querySelector(`[data-set-key="${deletedKey}"]`),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelectorAll('.workout-session__set-delete-layer').length,
      ).toBe(0);

      const neighbor = fixture.nativeElement.querySelector(
        '[data-set-key="11111111-1111-4111-8111-111111111111:2"] .workout-session__check',
      ) as HTMLButtonElement;
      expect(document.activeElement).toBe(neighbor);
    });
  });

  it('trata el 200 idempotente como éxito sin mensaje de error', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();

      request.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      expect(component.exercises[0].sets.length).toBe(1);
      expect(component.completedSets).toBe(0);
      expect(component.announcement).not.toContain('No se pudo');
      expect(alertService.showBusiness).not.toHaveBeenCalled();
    });
  });

  it('una sola DELETE aunque se vuelva a invocar la acción de eliminar', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();
      const slide = component.exercises[0];
      const row = component.exercises[0].sets[0];

      component.removeSet(slide, row, new Event('click'));
      component.removeSet(slide, row, new Event('click'));
      component.requestDeleteSet(slide, row);
      fixture.detectChanges();

      http.expectNone((other) => other.method === 'DELETE');

      request.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();
      expect(component.exercises[0].sets.length).toBe(1);
      http.expectNone((pending) => pending.method === 'DELETE');
    });
  });

  it('sin setId válido no llama al backend y muestra el mensaje inline', () => {
    return setup().then(() => {
      completeFirstSet();
      const row = component.exercises[0].sets[0];

      row.setId = null;
      component.requestDeleteSet(component.exercises[0], row);
      fixture.detectChanges();

      expect(component.deletingSetKey).toBeNull();
      http.expectNone((request) => request.method === 'DELETE');
      expect(row.errorMessage).toBe(
        'No se puede eliminar esta serie porque falta su identificador.',
      );
      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.completedSets).toBe(1);

      row.setId = '00000000-0000-0000-0000-000000000000';
      component.requestDeleteSet(component.exercises[0], row);
      fixture.detectChanges();
      http.expectNone((request) => request.method === 'DELETE');
    });
  });

  it('un 400 de validación deja la fila completada y muestra el error inline', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();

      request.flush(
        {
          success: false,
          message: 'Errores de validación',
          errors: ['El id de la serie es obligatorio'],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();

      const row = component.exercises[0].sets[0];
      expect(component.deletingSetKey).toBeNull();
      expect(component.exercises[0].sets.length).toBe(2);
      expect(row.status).toBe('completed');
      expect(row.errorMessage).toBe('El id de la serie es obligatorio');
      expect(component.completedSets).toBe(1);
      expect(component.announcement).toContain(
        'No se pudo eliminar la serie 1 de Press de banca.',
      );
      expect(alertService.showBusiness).not.toHaveBeenCalled();
      expect(activeWorkoutService.clear).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('.workout-session__set-error')).not.toBeNull();
      expect(
        fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
      ).toBeNull();
      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({ setNumber: 1, status: 'completed' }),
      ]);
    });
  });

  it('un 400 de negocio usa showBusiness sin duplicar el mensaje inline', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();

      request.flush(
        { success: false, message: 'No se puede eliminar esta serie' },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();

      expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.exercises[0].sets[0].errorMessage).toBeNull();
      expect(fixture.nativeElement.querySelector('.workout-session__set-error')).toBeNull();
    });
  });

  it('un 404 de entrenamiento invalida la sesión sin quitar la fila', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();

      request.flush(
        { success: false, message: 'Entrenamiento no encontrado' },
        { status: 404, statusText: 'Not Found' },
      );
      fixture.detectChanges();

      expect(component.workoutNotFound).toBeTrue();
      expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.completedSets).toBe(1);
      expect(component.exercises[0].sets[0].errorMessage).toBeNull();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'El entrenamiento ya no está disponible',
      );
      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({ setNumber: 1, status: 'completed' }),
      ]);
    });
  });

  it('un 409 «no activo» usa showBusiness, limpia el activo y deja la fila intacta', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();

      request.flush(
        { success: false, message: 'El entrenamiento no está activo' },
        { status: 409, statusText: 'Conflict' },
      );
      fixture.detectChanges();

      expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
      expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
      expect(activeWorkoutService.refresh).toHaveBeenCalledTimes(1);
      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.completedSets).toBe(1);
      expect(component.deletingSetKey).toBeNull();
    });
  });

  it('un 500 y un fallo de red dejan la fila intacta y permiten reintentar con 200', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();

      request.flush(
        { success: false, message: 'Error interno', errorId: 'e2e' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      fixture.detectChanges();

      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.deletingSetKey).toBeNull();
      expect(component.exercises[0].sets[0].errorMessage).toBeNull();
      expect(alertService.showBusiness).not.toHaveBeenCalled();
      expect(activeWorkoutService.clear).not.toHaveBeenCalled();
      // La fila permanece en el DOM y la capa roja no queda abierta.
      expect(
        fixture.nativeElement.querySelector(
          '[data-set-key="11111111-1111-4111-8111-111111111111:1"]',
        ),
      ).not.toBeNull();
      expect(
        fixture.nativeElement.querySelectorAll('.workout-session__set-delete-layer').length,
      ).toBe(0);

      // Reintento manual: fallo de red y, después, 200 idempotente.
      const networkRequest = startDeleteViaSwipe();
      networkRequest.error(new ProgressEvent('error'), {
        status: 0,
        statusText: 'Unknown Error',
      });
      fixture.detectChanges();
      expect(component.exercises[0].sets.length).toBe(2);
      expect(component.deletingSetKey).toBeNull();

      const retryRequest = startDeleteViaSwipe();
      retryRequest.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();
      expect(component.exercises[0].sets.length).toBe(1);
      expect(component.exercises[0].sets[0].setNumber).toBe(2);
    });
  });

  it('un 401 deja la fila intacta sin alerta de negocio (logout del interceptor)', () => {
    return setup().then(() => {
      completeFirstSet();

      const request = startDeleteViaSwipe();

      request.flush(
        { success: false, message: 'No autorizado' },
        { status: 401, statusText: 'Unauthorized' },
      );
      fixture.detectChanges();

      expect(component.exercises[0].sets[0].status).toBe('completed');
      expect(component.deletingSetKey).toBeNull();
      expect(alertService.showBusiness).not.toHaveBeenCalled();
      expect(activeWorkoutService.clear).not.toHaveBeenCalled();
    });
  });

  it('PUT y DELETE no se solapan y tras eliminar no se envía PUT', () => {
    return setup().then(() => {
      completeFirstSet();

      // `PUT` en vuelo: el check no inicia el DELETE.
      typeInto(rowInputs(0)[0], '5');
      fixture.detectChanges();
      expect(component.savingSetKey).not.toBeNull();
      component.requestDeleteSet(
        component.exercises[0],
        component.exercises[0].sets[0],
      );
      expect(component.deletingSetKey).toBeNull();
      http.expectNone((request) => request.method === 'DELETE');
      updateRequest().flush({
        success: true,
        message: 'Serie actualizada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      // `DELETE` en vuelo: no se inicia un `PUT`.
      const request = startDeleteViaSwipe();
      typeInto(rowInputs(0)[0], '3');
      http.expectNone((pending) => pending.method === 'PUT');
      request.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      expect(component.exercises[0].sets.length).toBe(1);
      expect(component.exercises[0].sets[0].status).toBe('pending');
      http.expectNone((request) => request.method === 'PUT');
    });
  });

  it('eliminar una serie intermedia conserva los números originales sin renumerar', () => {
    return setup().then(() => {
      load([
        makeExercise({ id: 're-1', sets: 3, repetitions: 10, weight: 60 }),
      ]);
      startExecution();

      // Completa la serie 1 y, durante el descanso, la 2.
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();
      activeCheck(1).click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      expect(component.completedSets).toBe(2);

      // Elimina la serie 2, que es intermedia.
      const request = startDeleteViaSwipe(1);
      request.flush({
        success: true,
        message: 'Serie eliminada correctamente',
        data: SET_ID,
      });
      fixture.detectChanges();

      // Se eliminó la serie 2: quedan 1 y 3, sin renumerar.
      expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([1, 3]);
      expect(component.exercises[0].series).toBe(2);
      expect(component.totalSets).toBe(2);
      expect(component.completedSets).toBe(1);
      expect(component.progressPercent).toBe(50);
      expect(component.exerciseProgress[0]).toEqual(
        jasmine.objectContaining({ completed: 1, total: 2, percent: 50 }),
      );
    });
  });

  it('al recargar, una serie eliminada con removed:true no reaparece como pendiente', async () => {
    storeSession({
      workoutId: WORKOUT_ID,
      routineId: ROUTINE_ID,
      routineName: 'Push A',
      startedAtLocal: '2026-11-12T10:00:00.000Z',
      currentExerciseIndex: 0,
      sets: [
        {
          exerciseId: '11111111-1111-4111-8111-111111111111',
          setNumber: 1,
          status: 'pending',
          removed: true,
        },
      ],
    });

    await setup();
    load();

    expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([2]);
    expect(component.totalSets).toBe(4);
    expect(component.completedSets).toBe(0);
  });

  it('AV2: con animación el slot del slide activo mide entre 220 y 280 px', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      fixture.detectChanges();

      const rect = activeAnimationHost().getBoundingClientRect();

      expect(rect.height).toBeGreaterThanOrEqual(220);
      expect(rect.height).toBeLessThanOrEqual(280);
      expect(
        activeSlideElement().querySelector('app-exercise-demo'),
      ).not.toBeNull();
      expect(
        activeSlideElement().querySelector('app-mascot-animation'),
      ).toBeNull();
      // Los slides inactivos mantienen la mascota, sin resolver ni huecos.
      expect(
        slides()[1].querySelector('app-mascot-animation'),
      ).not.toBeNull();
    });
  });

  it('AV2: sin animación la mascota de fallback mide 176 px y sigue centrada', () => {
    return setup().then(() => {
      load();

      const mascot = activeSlideElement().querySelector(
        'app-mascot-animation',
      ) as HTMLElement;
      const stage = activeMascotStage();
      const rect = stage.getBoundingClientRect();

      expect(Math.round(rect.width)).toBe(176);
      expect(Math.round(rect.height)).toBe(176);
      expect(getComputedStyle(mascot).justifyContent).toBe('center');
      expect(getComputedStyle(stage).width).toBe('176px');
    });
  });

  it('AV3: goTo anima el contenido, reinicia el tick y deriva la dirección', () => {
    return setup().then(() => {
      load();
      expect(component.slideTransitionTick).toBe(0);
      expect(slides()[0].classList).not.toContain('workout-session__slide--entering');

      expect(component.goTo(1)).toBeTrue();
      fixture.detectChanges();

      expect(component.slideTransitionTick).toBe(1);
      expect(component.slideEnterDirection).toBe('forward');
      expect(slides()[1].classList).toContain('workout-session__slide--entering');
      expect(slides()[1].classList).not.toContain(
        'workout-session__slide--entering-back',
      );
      expect(slides()[0].classList).not.toContain('workout-session__slide--entering');
      expect(slides()[0].hasAttribute('inert')).toBeTrue();
      expect(slides()[0].getAttribute('aria-hidden')).toBe('true');

      expect(component.goTo(0)).toBeTrue();
      fixture.detectChanges();

      expect(component.slideTransitionTick).toBe(2);
      expect(component.slideEnterDirection).toBe('backward');
      expect(slides()[0].classList).toContain('workout-session__slide--entering');
      expect(slides()[0].classList).toContain(
        'workout-session__slide--entering-back',
      );
      expect(slides()[0].hasAttribute('inert')).toBeFalse();
      expect(slides()[0].getAttribute('aria-hidden')).toBeNull();
    });
  });

  it('AV3: no anima ni incrementa el tick si el índice no cambia', () => {
    return setup().then(() => {
      load();

      expect(component.goTo(0)).toBeFalse();
      expect(component.slideTransitionTick).toBe(0);
      expect(slides()[0].classList).not.toContain('workout-session__slide--entering');

      component.goTo(1);
      fixture.detectChanges();
      const tick = component.slideTransitionTick;

      expect(component.goTo(1)).toBeFalse();
      expect(component.slideTransitionTick).toBe(tick);
    });
  });

  it('AV3 animación: vive dentro de cada slide y no hay slot fijo encima', () => {
    return setup().then(() => {
      load();

      const hosts = animationHosts();
      expect(hosts.length).toBe(slides().length);
      for (const host of hosts) {
        expect(host.closest('.workout-session__slide')).not.toBeNull();
        expect(host.closest('.workout-session__track')).not.toBeNull();
      }

      expect(
        fixture.nativeElement.querySelector('.workout-session__animation'),
      ).toBeNull();
    });
  });

  it('AV3 animación: solo el slide activo resuelve y muestra demo; los inactivos muestran mascota', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      fixture.detectChanges();

      expect(exerciseServiceSpy.getSlug).toHaveBeenCalledTimes(1);
      expect(exerciseServiceSpy.getSlug).toHaveBeenCalledWith(FIRST_EXERCISE_ID);
      expect(
        activeSlideElement().querySelector('app-exercise-demo'),
      ).not.toBeNull();
      expect(
        activeSlideElement().querySelector('app-mascot-animation'),
      ).toBeNull();

      for (let index = 1; index < slides().length; index += 1) {
        expect(slides()[index].querySelector('app-exercise-demo')).toBeNull();
        expect(
          slides()[index].querySelector('app-mascot-animation'),
        ).not.toBeNull();
      }
    });
  });

  it('AV3 animación: al cambiar de slide la demo viaja en el activo y el anterior vuelve a la mascota', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      expect(demoComponent()?.slug).toBe('barbell-squat');

      expect(component.goTo(1)).toBeTrue();
      fixture.detectChanges();

      expect(exerciseServiceSpy.getSlug).toHaveBeenCalledTimes(2);
      expect(exerciseServiceSpy.getSlug).toHaveBeenCalledWith(SECOND_EXERCISE_ID);
      expect(demoComponent()?.slug).toBe('incline-bench-press');
      expect(slides()[1].querySelector('app-exercise-demo')).not.toBeNull();
      expect(slides()[0].querySelector('app-exercise-demo')).toBeNull();
      expect(
        slides()[0].querySelector('app-mascot-animation'),
      ).not.toBeNull();
    });
  });

  it('AV3 animación: con prefers-reduced-motion la demo activa usa póster y la mascota queda estática', () => {
    matchesReducedMotion();
    return setup().then(() => {
      configureAnimation();
      load();
      fixture.detectChanges();

      const active = activeSlideElement();
      expect(active.querySelector('.exercise-demo__poster')).not.toBeNull();
      expect(active.querySelector('.exercise-demo__sheet')).toBeNull();

      const inactiveMascot = slides()[1].querySelector(
        '.mascot-animation',
      ) as HTMLElement;
      expect(inactiveMascot.getAttribute('data-state')).toBe('idle');
      expect(
        inactiveMascot.querySelector('.mascot-animation__layer--overlay'),
      ).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // ANG-037 — animación del ejercicio activo
  // ---------------------------------------------------------------------------

  it('ANG-037: muestra la demo del ejercicio activo y conserva el nombre en la tarjeta', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      fixture.detectChanges();

      expect(demoComponent()?.slug).toBe('barbell-squat');
      expect(
        activeSlideElement().querySelector('app-exercise-demo'),
      ).not.toBeNull();
      expect(
        activeSlideElement().querySelector('app-mascot-animation'),
      ).toBeNull();
      // Los slides inactivos no resuelven y mantienen la mascota.
      expect(slides()[1].querySelector('app-exercise-demo')).toBeNull();
      expect(
        slides()[1].querySelector('app-mascot-animation'),
      ).not.toBeNull();

      const heading = activeSlideElement().querySelector(
        '.workout-session__exercise-name',
      );
      expect(heading?.textContent?.trim()).toBe('Press de banca');
    });
  });

  it('ANG-037: al cambiar de slide resuelve la demo del nuevo activo dentro del slide', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      expect(demoComponent()?.slug).toBe('barbell-squat');

      expect(component.goTo(1)).toBeTrue();
      fixture.detectChanges();

      expect(exerciseServiceSpy.getSlug).toHaveBeenCalledWith(SECOND_EXERCISE_ID);
      expect(demoComponent()?.slug).toBe('incline-bench-press');
      expect(component.slideTransitionTick).toBe(1);
      expect(slides()[1].classList).toContain(
        'workout-session__slide--entering',
      );
      expect(slides()[1].querySelector('app-exercise-demo')).not.toBeNull();
      expect(slides()[0].querySelector('app-exercise-demo')).toBeNull();
    });
  });

  it('ANG-037: sin publicación mantiene la mascota y una altura estable', () => {
    return setup().then(() => {
      load();

      expect(
        activeSlideElement().querySelector('app-mascot-animation'),
      ).not.toBeNull();
      expect(
        activeSlideElement().querySelector('app-exercise-demo'),
      ).toBeNull();

      const rect = activeAnimationHost().getBoundingClientRect();
      expect(rect.height).toBeGreaterThanOrEqual(220);
      expect(rect.height).toBeLessThanOrEqual(280);
    });
  });

  it('ANG-037: al pasar a un ejercicio sin animación vuelve la mascota sin saltar de altura', () => {
    return setup().then(() => {
      configureAnimation({ [SECOND_EXERCISE_ID]: null });
      load();

      expect(demoComponent()?.slug).toBe('barbell-squat');
      const heightBefore = activeAnimationHost().getBoundingClientRect().height;

      expect(component.goTo(1)).toBeTrue();
      fixture.detectChanges();

      expect(
        activeSlideElement().querySelector('app-exercise-demo'),
      ).toBeNull();
      expect(
        activeSlideElement().querySelector('app-mascot-animation'),
      ).not.toBeNull();
      expect(
        Math.abs(
          activeAnimationHost().getBoundingClientRect().height - heightBefore,
        ),
      ).toBeLessThanOrEqual(1);
    });
  });

  it('ANG-037: no resuelve el slug al cambiar de fase, marcar series, ajustar el temporizador ni abrir el modal', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      expect(exerciseServiceSpy.getSlug).toHaveBeenCalledTimes(1);

      component.adjustPrep(-10);
      fixture.detectChanges();
      startExecution();
      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();
      expect(component.phase).toBe('rest');

      component.adjustRest(15);
      fixture.detectChanges();
      component.skipRest();
      fixture.detectChanges();

      component.openFinishModal();
      fixture.detectChanges();
      component.closeFinishModal();
      fixture.detectChanges();

      expect(exerciseServiceSpy.getSlug).toHaveBeenCalledTimes(1);
    });
  });

  it('ANG-037: la demo permanece montada en prep, executing y rest', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      expect(component.phase).toBe('prep');
      const demo = demoComponent();
      expect(demo).not.toBeNull();

      startExecution();
      expect(component.phase).toBe('executing');
      expect(demoComponent()).toBe(demo);

      activeCheck().click();
      flushSetRequest(setRequest());
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      expect(demoComponent()).toBe(demo);
    });
  });

  it('ANG-037: la zona es decorativa y conserva el aria-live del carrusel', () => {
    return setup().then(() => {
      configureAnimation();
      load();
      fixture.detectChanges();

      const host = activeAnimationHost();
      expect(
        host.querySelectorAll('a, button, input, select, textarea, [tabindex]')
          .length,
      ).toBe(0);

      const sheet = host.querySelector('.exercise-demo__sheet');
      expect(sheet?.getAttribute('role')).toBe('img');
      expect(sheet?.getAttribute('aria-label')).toBe('barbell-squat');

      const status = fixture.nativeElement.querySelector(
        '[role="status"][aria-live="polite"]',
      ) as HTMLElement | null;
      expect(status).not.toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // D7 — topbar contextual
  // ---------------------------------------------------------------------------

  it('D7: publica título, subtítulo, Terminar y oculta las acciones globales', async () => {
    await setup();

    let context = topbarService.context();
    expect(context).not.toBeNull();
    expect(context?.title).toBe('Entrenamiento');
    expect(context?.subtitle).toBeUndefined();
    expect(context?.action?.label).toBe('Terminar');
    expect(context?.action?.ariaLabel).toBe('Terminar entrenamiento');
    expect(context?.action?.disabled).toBeFalse();
    expect(context?.hideGlobalActions).toBeTrue();

    load();

    context = topbarService.context();
    expect(context?.title).toBe('Push A');
    expect(context?.subtitle).toBe('Ejercicio 1 de 2');
  });

  it('D7: actualiza el subtítulo al cambiar de slide y conserva la acción', () => {
    return setup().then(() => {
      load();
      expect(topbarService.context()?.subtitle).toBe('Ejercicio 1 de 2');

      expect(component.goTo(1)).toBeTrue();
      fixture.detectChanges();

      const context = topbarService.context();
      expect(context?.subtitle).toBe('Ejercicio 2 de 2');
      expect(context?.title).toBe('Push A');
      expect(context?.action?.label).toBe('Terminar');
    });
  });

  it('D7: Terminar abre el modal y se deshabilita durante una escritura', () => {
    return setup().then(() => {
      load();

      const action = topbarService.context()?.action;
      expect(action?.disabled).toBeFalse();
      action?.run();
      fixture.detectChanges();
      expect(component.finishModalOpen).toBeTrue();
      component.closeFinishModal();
      fixture.detectChanges();

      startExecution();
      activeCheck().click();
      fixture.detectChanges();

      expect(topbarService.context()?.action?.disabled).toBeTrue();

      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(topbarService.context()?.action?.disabled).toBeFalse();
    });
  });

  it('D7: elimina la cabecera interna y deja progreso y carrusel', () => {
    return setup().then(() => {
      load();

      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('.workout-session__header')).toBeNull();
      expect(element.querySelector('.workout-session__title')).toBeNull();
      expect(element.querySelector('.workout-session__kicker')).toBeNull();
      expect(element.querySelector('.workout-session__subtitle')).toBeNull();
      expect(element.querySelectorAll('h1').length).toBe(0);
      expect(element.querySelector('.workout-session__progress')).not.toBeNull();
      expect(element.querySelector('.workout-session__carousel')).not.toBeNull();
    });
  });

  it('D7: limpia el contexto de la topbar al destruir la sesión', () => {
    return setup().then(() => {
      load();
      expect(topbarService.context()).not.toBeNull();

      fixture.destroy();

      expect(topbarService.context()).toBeNull();
    });
  });

  it('D7: no publica contexto si los parámetros de la ruta no son válidos', () => {
    return setup({ workoutId: 'no-es-guid' }).then(() => {
      expect(component.navigationError).toBe('invalidWorkout');
      expect(topbarService.context()).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Finalización
  // ---------------------------------------------------------------------------

  it('abre el modal con el resumen y no ejecuta PATCH al cancelar', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      const action = topbarService.context()?.action;
      expect(action?.label).toBe('Terminar');
      action?.run();
      fixture.detectChanges();

      const modal = modalElement();
      expect(modal).not.toBeNull();
      expect(modal?.textContent).toContain('Has completado 1 de 5 series');
      expect(modal?.textContent).toContain('Las series sin marcar no se guardarán');
      expect(modal?.textContent).toContain('¿Finalizar de todas formas?');
      expect(modal?.getAttribute('aria-modal')).toBe('true');
      expect(modal?.getAttribute('aria-describedby')).toBe(component.finishDescriptionId);

      modalButton('Cancelar').click();
      fixture.detectChanges();

      http.expectNone((request) => request.method === 'PATCH');
      expect(component.finishModalOpen).toBeFalse();
      expect(modalElement()).toBeNull();
    });
  });

  it('Escape u overlay cierran el modal sin PATCH', () => {
    return setup().then(() => {
      load();
      component.openFinishModal();
      fixture.detectChanges();

      component.onFinishModalClosed();
      fixture.detectChanges();
      http.expectNone((request) => request.method === 'PATCH');
      expect(component.finishModalOpen).toBeFalse();

      component.openFinishModal();
      fixture.detectChanges();
      expect(modalElement()).not.toBeNull();
      component.onFinishModalClosed();
      http.expectNone((request) => request.method === 'PATCH');
    });
  });

  it('finaliza con una sola PATCH sin body, limpia sessionStorage y abre el resumen', async () => {
    await setup();
    load();
    startExecution();
    activeCheck().click();
    setRequest().flush({ success: true, message: 'ok', data: SET_ID });
    fixture.detectChanges();
    expect(storedSession()).not.toBeNull();

    component.openFinishModal();
    fixture.detectChanges();
    modalButton('Finalizar').click();
    fixture.detectChanges();

    expect(component.finishing).toBeTrue();
    expect(modalButton('Cancelar').disabled).toBeTrue();
    expect(modalButton('Finalizar').disabled).toBeTrue();
    component.onFinishModalClosed();
    expect(component.finishModalOpen).toBeTrue();

    const request = finishRequest();
    expect(request.request.body).toBeNull();
    request.flush({
      success: true,
      message: 'Entrenamiento finalizado correctamente',
      data: WORKOUT_ID,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.finishing).toBeFalse();
    expect(component.finishModalOpen).toBeFalse();
    expect(storedSession()).toBeNull();
    expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledOnceWith(
      ['/workouts', WORKOUT_ID, 'summary'],
      { state: { routineName: 'Push A' } },
    );
  });

  it('el modal de finalización ofrece Cancelar, Finalizar y Descartar', () => {
    return setup().then(() => {
      load();
      component.openFinishModal();
      fixture.detectChanges();

      expect(modalButton('Cancelar')).not.toBeNull();
      expect(modalButton('Finalizar')).not.toBeNull();
      expect(modalButton('Descartar')).not.toBeNull();
      expect(modalButton('Descartar').className).toContain('app-button--danger');

      component.closeFinishModal();
      http.expectNone(
        (request) => request.method === 'DELETE' || request.method === 'PATCH',
      );
    });
  });

  it('Descartar elimina el entrenamiento y sus series con DELETE', async () => {
    await setup();
    load();
    startExecution();
    activeCheck().click();
    setRequest().flush({ success: true, message: 'ok', data: SET_ID });
    fixture.detectChanges();

    component.openFinishModal();
    fixture.detectChanges();
    modalButton('Descartar').click();
    fixture.detectChanges();

    expect(component.discarding).toBeTrue();
    expect(modalButton('Descartar').disabled).toBeTrue();

    const remove = deleteWorkoutRequest();
    expect(remove.request.body).toBeNull();
    expect(remove.request.params.keys().length).toBe(0);
    expect(
      remove.request.context.get(SKIP_GLOBAL_ERROR_ALERT),
    ).toBeTrue();
    remove.flush({
      success: true,
      message: 'Entrenamiento eliminado correctamente',
      data: WORKOUT_ID,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    http.expectNone(
      (request) =>
        request.method === 'PATCH' ||
        request.url.includes(`/workouts/${WORKOUT_ID}/sets/`),
    );

    expect(component.discarding).toBeFalse();
    expect(component.finishModalOpen).toBeFalse();
    expect(storedSession()).toBeNull();
    expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
    expect(alertService.showSuccess).toHaveBeenCalledOnceWith(
      'Entrenamiento descartado.',
      'Entrenamiento descartado',
    );
    expect(router.navigate).toHaveBeenCalledOnceWith(['/routines']);
  });

  it('Descartar sin series registradas también elimina el entrenamiento', async () => {
    await setup();
    load();
    component.openFinishModal();
    fixture.detectChanges();
    modalButton('Descartar').click();
    fixture.detectChanges();

    deleteWorkoutRequest().flush({
      success: true,
      message: 'Entrenamiento eliminado correctamente',
      data: WORKOUT_ID,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    http.expectNone(
      (request) =>
        request.method === 'PATCH' ||
        request.url.includes(`/workouts/${WORKOUT_ID}/sets/`),
    );

    expect(component.discarding).toBeFalse();
    expect(storedSession()).toBeNull();
    expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/routines']);
  });

  it('un fallo al eliminar el entrenamiento mantiene el modal y no navega', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      component.openFinishModal();
      fixture.detectChanges();
      modalButton('Descartar').click();
      fixture.detectChanges();

      deleteWorkoutRequest().flush(
        { success: false, message: 'Error al eliminar el entrenamiento' },
        { status: 500, statusText: 'Server Error' },
      );
      fixture.detectChanges();

      http.expectNone((request) => request.method === 'PATCH');
      expect(component.discarding).toBeFalse();
      expect(component.finishModalOpen).toBeTrue();
      expect(component.finishError).toContain('No se pudo descartar');
      expect(storedSession()).not.toBeNull();
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  it('un 404 al descartar libera la sesión porque el entrenamiento ya no existe', async () => {
    await setup();
    load();
    component.openFinishModal();
    fixture.detectChanges();
    modalButton('Descartar').click();
    fixture.detectChanges();

    deleteWorkoutRequest().flush(
      { success: false, message: 'Entrenamiento no encontrado' },
      { status: 404, statusText: 'Not Found' },
    );
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.discarding).toBeFalse();
    expect(component.finishModalOpen).toBeFalse();
    expect(storedSession()).toBeNull();
    expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
    expect(alertService.showSuccess).toHaveBeenCalledOnceWith(
      'Entrenamiento descartado.',
      'Entrenamiento descartado',
    );
    expect(router.navigate).toHaveBeenCalledOnceWith(['/routines']);
  });

  it('un 400 «ya finalizado» limpia, muestra negocio y vuelve sin éxito', async () => {
    await setup();
    load();
    component.openFinishModal();
    fixture.detectChanges();
    modalButton('Finalizar').click();

    finishRequest().flush(
      { success: false, message: 'El entrenamiento ya está finalizado' },
      { status: 400, statusText: 'Bad Request' },
    );
    fixture.detectChanges();

    expect(component.finishing).toBeFalse();
    expect(component.finishModalOpen).toBeFalse();
    expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(storedSession()).toBeNull();
    expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/routines']);
  });

  it('un 400 de validación al finalizar se muestra inline sin navegar', () => {
    return setup().then(() => {
      load();
      component.openFinishModal();
      fixture.detectChanges();
      modalButton('Finalizar').click();

      finishRequest().flush(
        {
          success: false,
          message: 'Errores de validación',
          errors: ['No se pudo finalizar'],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();

      expect(component.finishing).toBeFalse();
      expect(component.finishError).toBe('No se pudo finalizar');
      expect(component.finishModalOpen).toBeFalse();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(storedSession()).not.toBeNull();
      const inline = fixture.nativeElement.querySelector(
        '.workout-session__finish-error',
      ) as HTMLElement;
      expect(inline.getAttribute('role')).toBe('alert');
      expect(inline.textContent).toContain('No se pudo finalizar');
    });
  });

  const finishGlobalErrors: readonly { status: number; label: string }[] = [
    { status: 500, label: '500' },
    { status: 401, label: '401' },
  ];

  for (const { status, label } of finishGlobalErrors) {
    it(`un ${label} al finalizar permanece sin limpiar y permite reintentar`, () => {
      return setup().then(() => {
        load();
        component.openFinishModal();
        fixture.detectChanges();
        modalButton('Finalizar').click();

        finishRequest().flush(
          { success: false, message: `Error ${label}` },
          { status, statusText: `Status ${label}` },
        );
        fixture.detectChanges();

        expect(component.finishing).toBeFalse();
        expect(component.finishModalOpen).toBeFalse();
        expect(router.navigate).not.toHaveBeenCalled();
        expect(alertService.showSuccess).not.toHaveBeenCalled();
        expect(storedSession()).not.toBeNull();

        component.openFinishModal();
        fixture.detectChanges();
        component.onFinishModalClosed();
        http.expectNone((request) => request.method === 'PATCH');
      });
    });
  }

  it('un fallo de red al finalizar no limpia el estado local', () => {
    return setup().then(() => {
      load();
      component.openFinishModal();
      fixture.detectChanges();
      modalButton('Finalizar').click();

      finishRequest().error(new ProgressEvent('error'), {
        status: 0,
        statusText: 'Unknown Error',
      });
      fixture.detectChanges();

      expect(component.finishing).toBeFalse();
      expect(storedSession()).not.toBeNull();
      expect(activeWorkoutService.clear).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  it('un 404 al finalizar limpia el activo y vuelve a rutinas tras el cierre de la alerta', () => {
    return setup().then(() => {
      load();
      component.openFinishModal();
      fixture.detectChanges();
      modalButton('Finalizar').click();

      finishRequest().flush(
        { success: false, message: 'Entrenamiento no encontrado' },
        { status: 404, statusText: 'Not Found' },
      );
      fixture.detectChanges();

      expect(component.finishing).toBeFalse();
      expect(storedSession()).not.toBeNull();
      expect(activeWorkoutService.clear).toHaveBeenCalledOnceWith(WORKOUT_ID);
      expect(router.navigate).toHaveBeenCalledOnceWith(['/routines']);
    });
  });

  it('bloquea Finalizar mientras hay una serie en vuelo', () => {
    return setup().then(() => {
      load();
      startExecution();
      activeCheck().click();
      fixture.detectChanges();

      component.openFinishModal();
      component.confirmFinish();
      fixture.detectChanges();

      expect(component.finishModalOpen).toBeFalse();
      expect(component.finishing).toBeFalse();
      http.expectNone((request) => request.method === 'PATCH');

      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      component.openFinishModal();
      expect(component.finishModalOpen).toBeTrue();
      component.onFinishModalClosed();
    });
  });

  it('no permite un segundo PATCH desde la UI', () => {
    return setup().then(() => {
      load();
      component.openFinishModal();
      component.confirmFinish();
      component.confirmFinish();
      fixture.detectChanges();

      const request = finishRequest();
      expect(component.finishing).toBeTrue();
      request.flush({ success: true, message: 'ok', data: WORKOUT_ID });
      fixture.detectChanges();
      http.expectNone((request2) => request2.method === 'PATCH');
    });
  });

  it('el resumen del modal sin series completadas lo indica sin bloquear', () => {
    return setup().then(() => {
      load();
      component.openFinishModal();
      fixture.detectChanges();

      const modal = modalElement();
      expect(modal?.textContent).toContain('Has completado 0 de 5 series');
      expect(modal?.textContent).toContain('Las series sin marcar no se guardarán');
      component.onFinishModalClosed();
    });
  });

  it('ofrece Finalizar también desde el error de carga y el empty state', () => {
    return setup().then(() => {
      exercisesRequest().flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      component.openFinishModal();
      fixture.detectChanges();
      expect(modalElement()).not.toBeNull();
      component.onFinishModalClosed();
      expect(component.finishModalOpen).toBeFalse();
    });
  });

  // ---------------------------------------------------------------------------
  // Flujo guiado por temporizador (prep → executing → rest → exerciseComplete)
  // ---------------------------------------------------------------------------

  describe('flujo guiado por temporizador', () => {
    const BASE_TIME = new Date('2026-11-12T10:00:00.000Z');
    let clockInstalled = false;

    function installClock(): void {
      jasmine.clock().install();
      jasmine.clock().mockDate(BASE_TIME);
      clockInstalled = true;
    }

    function tick(milliseconds: number): void {
      jasmine.clock().tick(milliseconds);
      fixture.detectChanges();
    }

    function panelText(): string {
      const panel = fixture.nativeElement.querySelector(
        '.workout-session__timer',
      ) as HTMLElement | null;
      return panel?.textContent ?? '';
    }

    function shortExercise(overrides: Partial<RoutineExercise> = {}): RoutineExercise {
      return makeExercise({
        id: 're-rest',
        exerciseId: '99999999-9999-4999-8999-999999999999',
        exercise: 'Press corto',
        sets: 2,
        repetitions: 10,
        weight: 50,
        restTimeSeconds: 2,
        order: 1,
        ...overrides,
      });
    }

    afterEach(() => {
      if (!clockInstalled) {
        return;
      }
      try {
        fixture?.destroy();
      } catch {
        // El fixture puede no haberse creado si el setup falló.
      }
      jasmine.clock().uninstall();
      clockInstalled = false;
    });

    it('muestra prep de 30 s con −10/+10/Saltar y arranca la ejecución', async () => {
      installClock();
      await setup();
      load();

      expect(component.phase).toBe('prep');
      expect(component.prepLabel).toBe('00:30');
      expect(panelText()).toContain('Inicia entrenamiento');
      expect(panelText()).toContain('Prepárate');
      expect(panelText()).toContain('00:30');
      expect(panelText()).toContain('−10 s');
      expect(panelText()).toContain('+10 s');
      expect(panelText()).toContain('Saltar');

      component.adjustPrep(-10);
      fixture.detectChanges();
      expect(component.prepLabel).toBe('00:20');

      component.adjustPrep(10);
      fixture.detectChanges();
      expect(component.prepLabel).toBe('00:30');

      tick(10_000);
      expect(component.prepLabel).toBe('00:20');

      component.skipPrep();
      fixture.detectChanges();

      expect(component.phase).toBe('executing');
      expect(component.currentSetNumber).toBe(1);
      expect(component.elapsedLabel).toBe('00:00');
      expect(component.exercises[0].sets[0].startedAt).toBe(
        '2026-11-12T10:00:10.000Z',
      );
      expect(panelText()).toContain('En ejecución · Serie 1');
      expect(panelText()).toContain('00:00');
    });

    it('la cuenta atrás de prep llega a 0 y arranca la ejecución sola', async () => {
      installClock();
      await setup();
      load();

      tick(30_000);

      expect(component.phase).toBe('executing');
      expect(component.currentSetNumber).toBe(1);
      expect(component.exercises[0].sets[0].startedAt).toBe(
        '2026-11-12T10:00:30.000Z',
      );
    });

    it('cronometra la serie, registra el check con startedAt real y descansa con beep', async () => {
      installClock();
      await setup();
      load([shortExercise()]);

      component.skipPrep();
      fixture.detectChanges();
      tick(42_000);

      expect(component.elapsedLabel).toBe('00:42');

      spyOn(component.restBeep, 'play').and.stub();
      spyOn(component.restBeep, 'unlock');

      activeCheck().click();
      fixture.detectChanges();

      const request = setRequest();
      const body = request.request.body as Record<string, unknown>;
      expect(body['startedAt']).toBe('2026-11-12T10:00:00.000Z');
      expect(body['finishedAt']).toBe('2026-11-12T10:00:42.000Z');
      expect(new Date(body['finishedAt'] as string).getTime()).toBeGreaterThan(
        new Date(body['startedAt'] as string).getTime(),
      );

      request.flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      expect(component.restLabel).toBe('00:02');
      expect(panelText()).toContain('Descanso');
      expect(panelText()).toContain('−15 s');
      expect(panelText()).toContain('+15 s');
      expect(component.setTimeLabel(component.exercises[0], component.exercises[0].sets[0])).toBe(
        '00:42',
      );
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('00:42');
      // ANG-016: el check de una serie completada queda habilitado para desmarcar.
      expect(activeCheck().disabled).toBeFalse();
      expect(activeCheck().getAttribute('aria-disabled')).toBeNull();
      expect(activeCheck().getAttribute('title')).toBeNull();

      tick(2_000);

      expect(component.restBeep.play).toHaveBeenCalledTimes(1);
      expect(component.phase).toBe('executing');
      expect(component.currentSetNumber).toBe(2);
      expect(component.restFinishedMessage).toBe('Se terminó el tiempo de descanso.');
      expect(panelText()).toContain('Se terminó el tiempo de descanso.');
      expect(component.exercises[0].sets[1].startedAt).toBe(
        '2026-11-12T10:00:44.000Z',
      );

      tick(5_000);
      expect(component.elapsedLabel).toBe('00:05');

      activeCheck(1).click();
      fixture.detectChanges();
      const second = setRequest();
      const secondBody = second.request.body as Record<string, unknown>;
      expect(secondBody['startedAt']).toBe('2026-11-12T10:00:44.000Z');
      expect(secondBody['finishedAt']).toBe('2026-11-12T10:00:49.000Z');
      second.flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('exerciseComplete');
      expect(panelText()).toContain('Ejercicio completado');
      expect(component.currentSet).toBeNull();
    });

    it('ajusta el descanso ±15 s, permite saltarlo y no bloquea con restTimeSeconds = 0', async () => {
      installClock();
      await setup();
      load([shortExercise({ restTimeSeconds: 20 })]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      expect(component.restLabel).toBe('00:20');

      component.adjustRest(-15);
      fixture.detectChanges();
      expect(component.restLabel).toBe('00:05');

      component.adjustRest(15);
      fixture.detectChanges();
      expect(component.restLabel).toBe('00:20');

      spyOn(component.restBeep, 'play');
      component.skipRest();
      fixture.detectChanges();

      expect(component.phase).toBe('executing');
      expect(component.restFinishedMessage).toBe('Descanso saltado.');
      expect(component.restBeep.play).not.toHaveBeenCalled();
      expect(component.currentSetNumber).toBe(2);
    });

    it('con restTimeSeconds = 0 pasa directo a la siguiente ejecución con mensaje', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 2, restTimeSeconds: 0 })]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('executing');
      expect(component.currentSetNumber).toBe(2);
      expect(component.restFinishedMessage).toBe('Sin descanso.');
      expect(panelText()).toContain('Sin descanso.');
    });

    it('habilita el check de la serie actual durante el descanso y no reinicia el descanso tras el 200', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 3, restTimeSeconds: 20 })]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      expect(component.restLabel).toBe('00:20');
      // La completada queda habilitada para desmarcar; las pendientes siguen activas.
      expect(activeCheck(0).disabled).toBeFalse();
      expect(activeCheck(1).disabled).toBeFalse();
      expect(activeCheck(1).getAttribute('title')).toBeNull();
      // En descanso se habilitan todas las pendientes del ejercicio activo.
      expect(activeCheck(2).disabled).toBeFalse();
      expect(activeCheck(2).getAttribute('title')).toBeNull();

      tick(5_000);
      expect(component.restLabel).toBe('00:15');
      expect(component.savingSetKey).toBeNull();

      activeCheck(1).click();
      fixture.detectChanges();
      expect(component.phase).toBe('rest');
      const request = setRequest();
      const body = request.request.body as Record<string, unknown>;
      expect(body['startedAt']).toBe('2026-11-12T10:00:04.000Z');
      expect(body['finishedAt']).toBe('2026-11-12T10:00:05.000Z');
      expect(body['setNumber']).toBe(2);

      // El descanso queda pausado mientras hay una petición en vuelo.
      tick(3_000);
      expect(component.restLabel).toBe('00:15');
      expect(activeCheck(2).disabled).toBeTrue();

      request.flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      // Tras el 200 no vuelve a descansar: arranca la serie 3 directamente.
      expect(component.phase).toBe('executing');
      expect(component.currentSetNumber).toBe(3);
      expect(component.elapsedLabel).toBe('00:00');
      expect(component.restRemainingMs).toBe(15_000);
      expect(component.exercises[0].sets[2].startedAt).toBe(
        '2026-11-12T10:00:08.000Z',
      );
      expect(component.exercises[0].sets[1].status).toBe('completed');
      expect(panelText()).toContain('En ejecución · Serie 3');
    });

    it('si falla el registro durante el descanso, reanuda con el remanente y avisa', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 3, restTimeSeconds: 20 })]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();
      expect(component.phase).toBe('rest');

      tick(5_000);
      activeCheck(1).click();
      fixture.detectChanges();
      expect(component.phase).toBe('rest');

      setRequest().flush(
        { success: false, message: 'No se pudo registrar la serie' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      expect(component.restLabel).toBe('00:15');
      expect(component.exercises[0].sets[1].status).toBe('error');
      expect(component.savingSetKey).toBeNull();
      expect(component.announcement).toContain('No se pudo registrar la serie 2');
      expect(activeCheck(1).disabled).toBeFalse();

      // El descanso sigue corriendo desde el remanente que había al pulsar.
      tick(3_000);
      expect(component.restLabel).toBe('00:12');
      expect(component.phase).toBe('rest');
    });

    it('en descanso habilita todas las pendientes del ejercicio activo y los otros ejercicios piden deslizar', async () => {
      installClock();
      await setup();
      load([
        shortExercise({ sets: 3, restTimeSeconds: 20 }),
        makeExercise({
          id: 're-otro',
          exerciseId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          exercise: 'Sentadilla',
          sets: 2,
          restTimeSeconds: 90,
          order: 2,
        }),
      ]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      // Pendientes del ejercicio activo: todas habilitadas y sin explicación.
      expect(activeCheck(1).disabled).toBeFalse();
      expect(activeCheck(2).disabled).toBeFalse();
      expect(activeCheck(1).getAttribute('title')).toBeNull();
      expect(activeCheck(2).getAttribute('title')).toBeNull();
      // La completada queda habilitada para desmarcarla con el check.
      expect(activeCheck(0).disabled).toBeFalse();
      expect(activeCheck(0).getAttribute('title')).toBeNull();

      // Los otros ejercicios siguen requiriendo deslizar.
      const otherChecks = Array.from(
        slides()[1].querySelectorAll('.workout-session__check'),
      ) as HTMLButtonElement[];
      expect(otherChecks.length).toBe(2);
      for (const check of otherChecks) {
        expect(check.disabled).toBeTrue();
        expect(check.getAttribute('title')).toBe(
          'Desliza hasta este ejercicio para registrar su serie.',
        );
      }
    });

    it('registra una fila no actual en descanso sin cortarlo y conserva el remanente', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 3, restTimeSeconds: 20 })]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();
      tick(5_000);
      expect(component.restLabel).toBe('00:15');

      // La serie 3 no es la actual (la 2 sigue pendiente).
      activeCheck(2).click();
      fixture.detectChanges();
      expect(component.phase).toBe('rest');
      expect(component.savingSetKey).not.toBeNull();
      const request = setRequest();
      expect((request.request.body as Record<string, unknown>)['setNumber']).toBe(3);

      // El temporizador no se pausa: sigue descontando mientras se guarda.
      tick(3_000);
      expect(component.restLabel).toBe('00:12');

      request.flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      expect(component.restLabel).toBe('00:12');
      expect(component.currentSetNumber).toBe(2);
      expect(component.exercises[0].sets[2].status).toBe('completed');
      expect(component.savingSetKey).toBeNull();
      // La serie no actual completada queda habilitada para desmarcar; la actual sigue activa.
      expect(activeCheck(2).disabled).toBeFalse();
      expect(activeCheck(1).disabled).toBeFalse();
      expect(component.announcement).toContain('Serie 3 de Press corto registrada.');
      expect(component.announcement).not.toContain('Descanso finalizado.');

      tick(2_000);
      expect(component.restLabel).toBe('00:10');
      expect(component.phase).toBe('rest');
    });

    it('un error al registrar una fila no actual no altera el descanso', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 3, restTimeSeconds: 20 })]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();
      tick(5_000);
      expect(component.restLabel).toBe('00:15');

      activeCheck(2).click();
      fixture.detectChanges();
      const request = setRequest();
      tick(3_000);
      expect(component.restLabel).toBe('00:12');

      request.flush(
        { success: false, message: 'No se pudo registrar la serie' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      fixture.detectChanges();

      expect(component.phase).toBe('rest');
      expect(component.restLabel).toBe('00:12');
      expect(component.savingSetKey).toBeNull();
      expect(component.exercises[0].sets[2].status).toBe('error');
      expect(component.currentSetNumber).toBe(2);
      expect(component.announcement).toContain('No se pudo registrar la serie 3');
      expect(activeCheck(2).disabled).toBeFalse();

      tick(2_000);
      expect(component.restLabel).toBe('00:10');
      expect(component.phase).toBe('rest');
    });

    it('cambia de ejercicio: prep de 30 s y descanso global sin reiniciar', async () => {
      installClock();
      await setup();
      load();

      component.skipPrep();
      fixture.detectChanges();
      expect(component.phase).toBe('executing');

      component.goTo(1);
      fixture.detectChanges();

      expect(component.activeIndex).toBe(1);
      expect(component.phase).toBe('prep');
      expect(component.prepLabel).toBe('00:30');
      expect(component.exercises[0].sets[0].startedAt).toBeUndefined();

      component.goTo(0);
      fixture.detectChanges();
      component.skipPrep();
      fixture.detectChanges();

      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();
      expect(component.phase).toBe('rest');

      component.goTo(1);
      fixture.detectChanges();
      expect(component.phase).toBe('rest');
      expect(component.restLabel).toBe('01:30');

      tick(90_000);

      expect(component.phase).toBe('executing');
      expect(component.activeIndex).toBe(1);
      expect(component.currentSetNumber).toBe(1);
      expect(component.exercises[1].sets[0].startedAt).toBe(
        '2026-11-12T10:01:30.000Z',
      );
    });

    it('mantiene el descanso al borrar otra fila y lo reinicia con prep al borrar la actual', async () => {
      installClock();
      await setup();
      load();

      component.skipPrep();
      fixture.detectChanges();
      expect(component.phase).toBe('executing');

      // Borrar la serie actual cancela la ejecución y prepara la siguiente.
      component.removeSet(
        component.exercises[0],
        component.exercises[0].sets[0],
        new Event('click'),
      );
      fixture.detectChanges();

      expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([2]);
      expect(component.phase).toBe('prep');
      expect(component.currentSetNumber).toBe(2);
      expect(component.prepLabel).toBe('00:30');

      // Borrar otra fila no altera la preparación en curso.
      component.addSet(component.exercises[0]);
      fixture.detectChanges();
      expect(component.phase).toBe('prep');
      const remaining = component.prepLabel;
      component.removeSet(
        component.exercises[0],
        component.exercises[0].sets[1],
        new Event('click'),
      );
      fixture.detectChanges();
      expect(component.phase).toBe('prep');
      expect(component.prepLabel).toBe(remaining);
      expect(component.currentSetNumber).toBe(2);
    });

    it('al borrar la última serie pendiente muestra ejercicio completado', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 1 })]);

      component.skipPrep();
      fixture.detectChanges();
      component.removeSet(
        component.exercises[0],
        component.exercises[0].sets[0],
        new Event('click'),
      );
      fixture.detectChanges();

      expect(component.phase).toBe('exerciseComplete');
      expect(component.currentSet).toBeNull();
      expect(panelText()).toContain('Ejercicio completado');
    });

    it('agrega una serie con el siguiente setNumber, copia reps/kg y la persiste', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 2, repetitions: 9, weight: 55.5 })]);

      expect(component.phase).toBe('prep');
      const prepBefore = component.prepLabel;

      component.addSet(component.exercises[0]);
      fixture.detectChanges();

      const added = component.exercises[0].sets[2];
      expect(added).toEqual(
        jasmine.objectContaining({
          setNumber: 3,
          repetitions: 9,
          weight: 55.5,
          status: 'pending',
          added: true,
        }),
      );
      expect(component.exercises[0].sets.length).toBe(3);
      expect(component.totalSets).toBe(3);
      expect(component.phase).toBe('prep');
      expect(component.prepLabel).toBe(prepBefore);

      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({
          exerciseId: '99999999-9999-4999-8999-999999999999',
          setNumber: 3,
          status: 'pending',
          repetitions: 9,
          weight: 55.5,
          added: true,
        }),
      ]);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Agregar repetición',
      );
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('3 series');
    });

    it('no reutiliza el setNumber de una serie eliminada al agregar otra', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 3 })]);

      component.removeSet(
        component.exercises[0],
        component.exercises[0].sets[2],
        new Event('click'),
      );
      fixture.detectChanges();
      expect(component.exercises[0].sets.map((row) => row.setNumber)).toEqual([1, 2]);

      component.addSet(component.exercises[0]);
      fixture.detectChanges();

      expect(component.exercises[0].sets[2].setNumber).toBe(4);
      expect(storedSession()?.sets).toEqual(
        jasmine.arrayWithExactContents([
          jasmine.objectContaining({ setNumber: 3, removed: true }),
          jasmine.objectContaining({ setNumber: 4, added: true, status: 'pending' }),
        ]),
      );
    });

    it('agrega una serie cuando el ejercicio está completado e inicia prep de 30 s', async () => {
      installClock();
      await setup();
      load([shortExercise({ sets: 1 })]);

      component.skipPrep();
      fixture.detectChanges();
      activeCheck().click();
      setRequest().flush({ success: true, message: 'ok', data: SET_ID });
      fixture.detectChanges();

      expect(component.phase).toBe('exerciseComplete');

      component.addSet(component.exercises[0]);
      fixture.detectChanges();

      expect(component.phase).toBe('prep');
      expect(component.currentSetNumber).toBe(2);
      expect(component.prepLabel).toBe('00:30');
      expect(component.exercises[0].sets[1]).toEqual(
        jasmine.objectContaining({ setNumber: 2, status: 'pending', added: true }),
      );
    });

    it('restaura una serie añadida pendiente desde sessionStorage', async () => {
      installClock();
      storeSession({
        workoutId: WORKOUT_ID,
        routineId: ROUTINE_ID,
        routineName: 'Push A',
        startedAtLocal: '2026-11-12T10:00:00.000Z',
        currentExerciseIndex: 0,
        sets: [
          {
            exerciseId: '99999999-9999-4999-8999-999999999999',
            setNumber: 3,
            status: 'pending',
            repetitions: 6,
            weight: 70.5,
            added: true,
          },
        ],
      });

      await setup();
      load([shortExercise({ sets: 2 })]);

      const restored = component.exercises[0].sets[2];
      expect(restored).toEqual(
        jasmine.objectContaining({
          setNumber: 3,
          repetitions: 6,
          weight: 70.5,
          status: 'pending',
          added: true,
        }),
      );
      expect(component.phase).toBe('prep');
      expect(component.currentSetNumber).toBe(1);
      expect(component.totalSets).toBe(3);
      expect(storedSession()?.sets).toEqual([
        jasmine.objectContaining({ setNumber: 3, added: true }),
      ]);
    });
  });
});

