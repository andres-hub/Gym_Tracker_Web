import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Navigation,
  ParamMap,
  convertToParamMap,
  provideRouter,
  Router,
  withDisabledInitialNavigation,
} from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api-base-url.token';
import { SKIP_GLOBAL_ERROR_ALERT } from '../../../core/errors/alert-context';
import { AlertService } from '../../../core/errors/alert.service';
import {
  WorkoutDetailNavigationState,
  WorkoutExerciseDetail,
  WorkoutSummary,
} from '../../../core/models/workout.model';
import { ExerciseService } from '../../../core/services/exercise.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { WorkoutDetailComponent } from './workout-detail.component';

const BASE_URL = 'https://localhost:7203/api';
const WORKOUT_ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const OTHER_ID = '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c';

const SUMMARY: WorkoutSummary = {
  id: WORKOUT_ID,
  startedAt: '2026-11-17T18:00:00.000Z',
  finishedAt: '2026-11-17T19:05:00.000Z',
  routineName: 'Push A',
  status: 1,
  durationSeconds: 3900,
};

const ACTIVE_SUMMARY: WorkoutSummary = {
  ...SUMMARY,
  status: 0,
  finishedAt: null,
  durationSeconds: null,
};

function exercises(): WorkoutExerciseDetail[] {
  return [
    {
      exerciseId: 'exercise-1',
      exerciseName: 'Press de banca',
      sets: [
        {
          id: 'set-1',
          setNumber: 1,
          weight: 80,
          repetitions: 10,
          restDuration: 60,
          startedAt: '2026-11-17T18:02:00+00:00',
          finishedAt: '2026-11-17T18:02:42+00:00',
          durationSeconds: 42,
        },
        {
          id: 'set-3',
          setNumber: 3,
          weight: 82.5,
          repetitions: 8,
          restDuration: 90,
          startedAt: '2026-11-17T18:06:00+00:00',
          finishedAt: '2026-11-17T18:06:55+00:00',
          durationSeconds: 55,
        },
      ],
    },
    {
      exerciseId: 'exercise-2',
      exerciseName: 'Sentadilla',
      sets: [
        {
          id: 'set-4',
          setNumber: 1,
          weight: 100,
          repetitions: 5,
          restDuration: 0,
          startedAt: '2026-11-17T18:10:00+00:00',
          finishedAt: '2026-11-17T18:10:30+00:00',
          durationSeconds: 30,
        },
      ],
    },
  ];
}

function result(data: readonly WorkoutExerciseDetail[]): {
  success: true;
  message: string;
  data: WorkoutExerciseDetail[];
} {
  return {
    success: true,
    message: 'Ejercicios del entrenamiento obtenidos correctamente',
    data: [...data],
  };
}

function pointer(
  type: string,
  clientX: number,
  clientY = 0,
  pointerId = 1,
): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId,
    pointerType: 'touch',
    isPrimary: true,
    clientX,
    clientY,
  });
}

describe('WorkoutDetailComponent', () => {
  let fixture: ComponentFixture<WorkoutDetailComponent>;
  let component: WorkoutDetailComponent;
  let http: HttpTestingController;
  let router: Router;
  let alertService: AlertService;
  let alertSpy: jasmine.Spy;
  let topbar: TopbarContextService;
  let exerciseServiceSpy: jasmine.SpyObj<ExerciseService>;
  let paramMap$: BehaviorSubject<ParamMap>;

  afterEach(() => {
    http.verify();
  });

  async function setup(
    options: {
      readonly workoutId?: string;
      readonly navState?: WorkoutDetailNavigationState | null;
      readonly historyState?: unknown;
    } = {},
  ): Promise<void> {
    const workoutId = options.workoutId ?? WORKOUT_ID;
    const navState = options.navState === undefined ? {} : options.navState;
    const historyState = options.historyState ?? {};

    exerciseServiceSpy = jasmine.createSpyObj<ExerciseService>(
      'ExerciseService',
      ['getSlug'],
    );
    exerciseServiceSpy.getSlug.and.returnValue(of(null));

    paramMap$ = new BehaviorSubject<ParamMap>(
      convertToParamMap({ workoutId }),
    );

    await TestBed.configureTestingModule({
      imports: [WorkoutDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([], withDisabledInitialNavigation()),
        provideLocationMocks(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: ExerciseService, useValue: exerciseServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
          } as unknown as ActivatedRoute,
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    alertService = TestBed.inject(AlertService);
    topbar = TestBed.inject(TopbarContextService);
    alertSpy = spyOn(alertService, 'showError');

    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    spyOn(router, 'getCurrentNavigation').and.returnValue(
      navState === null
        ? null
        : ({ extras: { state: navState } } as unknown as Navigation),
    );

    window.history.replaceState(historyState, '');

    fixture = TestBed.createComponent(WorkoutDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function exercisesRequest(id = WORKOUT_ID): TestRequest {
    return http.expectOne(
      (request) =>
        request.method === 'GET' &&
        request.url === `${BASE_URL}/workouts/${id}/exercises`,
    );
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function buttonByText(text: string): HTMLButtonElement | null {
    return (
      Array.from(element().querySelectorAll('button')).find((button) =>
        (button.textContent ?? '').includes(text),
      ) ?? null
    );
  }

  function carousel(): HTMLElement {
    return element().querySelector(
      '.workout-detail__carousel',
    ) as HTMLElement;
  }

  it('expone el detalle como región vertical accesible (ANG-024)', async () => {
    await setup();

    const region = element().querySelector('.workout-detail') as HTMLElement;

    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe(
      'Contenido del entrenamiento',
    );
    expect(region.hasAttribute('appScrollableRegion')).toBeTrue();

    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();
    expect(carousel()).not.toBeNull();
  });

  it('hace una sola petición al entrar, sin params y sin alerta global', async () => {
    await setup();

    const request = exercisesRequest();

    expect(request.request.params.keys().length).toBe(0);
    expect(request.request.body).toBeNull();
    expect(request.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    http.expectNone(
      (candidate) => candidate.url === `${BASE_URL}/workouts/${WORKOUT_ID}`,
    );

    request.flush(result(exercises()));
    fixture.detectChanges();

    expect(component.phase).toBe('ready');
    http.expectNone((candidate) => candidate.url.includes('/exercises'));
  });

  it('publica el resumen en la topbar: título, fecha, estado y duración', async () => {
    await setup({ navState: { summary: SUMMARY } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    const context = topbar.context();

    expect(context?.title).toBe('Push A');
    expect(context?.subtitle).toContain('Finalizado');
    expect(context?.subtitle).toContain('1 h 5 min');
    expect(typeof context?.backAction).toBe('function');
    expect(context?.backLabel).toBe('Volver al historial');
    expect(element().querySelector('.workout-detail__header')).toBeNull();
    expect(element().querySelector('h1')).toBeNull();
  });

  it('muestra «En curso» sin duración en un entrenamiento activo', async () => {
    await setup({ navState: { summary: ACTIVE_SUMMARY } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    const context = topbar.context();

    expect(context?.subtitle).toContain('En curso');
    expect(context?.subtitle).not.toContain('1 h');
    expect(component.durationLabel).toBe('');
  });

  it('usa el encabezado genérico sin resumen, sin inventar datos', async () => {
    await setup({ navState: null, historyState: {} });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(topbar.context()?.title).toBe('Detalle del entrenamiento');
    expect(topbar.context()?.subtitle).toBeUndefined();
    expect(component.hasSummary).toBeFalse();
    expect(element().querySelectorAll('.workout-detail__slide').length).toBe(2);
  });

  it('descarta un resumen de otro entrenamiento', async () => {
    await setup({
      navState: { summary: { ...SUMMARY, id: OTHER_ID } },
    });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(component.summary).toBeNull();
    expect(topbar.context()?.title).toBe('Detalle del entrenamiento');
  });

  it('recupera el resumen de history.state al recargar la URL', async () => {
    await setup({ navState: null, historyState: { summary: SUMMARY } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(topbar.context()?.title).toBe('Push A');
  });

  it('no hace petición y avisa con un id inválido, ofreciendo volver en la topbar', async () => {
    await setup({ workoutId: 'no-es-guid' });

    http.expectNone((request) => request.url.includes('/exercises'));
    expect(component.phase).toBe('invalidId');
    expect(element().querySelector('.app-error-state')?.textContent).toContain(
      'El identificador del entrenamiento no es válido',
    );
    expect(topbar.context()?.backLabel).toBe('Volver al historial');
    expect(typeof topbar.context()?.backAction).toBe('function');

    topbar.context()?.backAction?.();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts'], {
      queryParams: {},
      state: undefined,
    });
  });

  it('muestra el estado de carga con spinner y aria-busy', async () => {
    await setup();

    expect(component.phase).toBe('loading');
    expect(element().querySelector('app-spinner')).not.toBeNull();
    expect(
      element().querySelector('.workout-detail')?.getAttribute('aria-busy'),
    ).toBe('true');

    exercisesRequest().flush(result([]));
    fixture.detectChanges();

    expect(
      element().querySelector('.workout-detail')?.getAttribute('aria-busy'),
    ).toBeNull();
  });

  it('enfoca el título de la topbar al entrar en la pantalla', async () => {
    const shellTitle = document.createElement('h1');
    shellTitle.id = 'home-shell-title';
    shellTitle.tabIndex = -1;
    document.body.appendChild(shellTitle);

    try {
      await setup();

      expect(document.activeElement).toBe(shellTitle);

      exercisesRequest().flush(result([]));
      fixture.detectChanges();
    } finally {
      shellTitle.remove();
    }
  });

  it('enfoca la región si no hay topbar montada', async () => {
    await setup();

    expect(document.activeElement).toBe(
      element().querySelector('.workout-detail'),
    );

    exercisesRequest().flush(result([]));
    fixture.detectChanges();
  });

  it('ofrece abrir el resumen por músculo del entrenamiento', async () => {
    await setup({ navState: { summary: SUMMARY } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(buttonByText('Ver resumen por músculo')).not.toBeNull();
  });

  it('incluye la animación del ejercicio en cada slide del carrusel', async () => {
    await setup({ navState: { summary: SUMMARY } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    const animations = element().querySelectorAll(
      'app-workout-exercise-animation',
    );
    expect(animations.length).toBe(2);
  });

  it('pinta un slide por ejercicio en el orden del backend y solo activo alcanzable', async () => {
    await setup({ navState: { summary: SUMMARY } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    const slides = Array.from(
      element().querySelectorAll<HTMLElement>('.workout-detail__slide'),
    );
    const names = slides.map(
      (slide) =>
        slide.querySelector('h2')?.textContent?.trim() ?? '',
    );

    expect(names).toEqual(['Press de banca', 'Sentadilla']);
    expect(
      element().querySelector('.workout-detail__position')?.textContent,
    ).toContain('Ejercicio 1 de 2');
    expect(slides[0].getAttribute('aria-hidden')).toBeNull();
    expect(slides[0].hasAttribute('inert')).toBeFalse();
    expect(slides[1].getAttribute('aria-hidden')).toBe('true');
    expect(slides[1].hasAttribute('inert')).toBeTrue();
    expect(
      element().querySelectorAll('app-workout-series-list').length,
    ).toBe(2);
    expect(carousel().querySelectorAll('button').length).toBe(0);
    expect(element().textContent ?? '').not.toContain('Finalizar');
    expect(element().textContent ?? '').not.toContain('Agregar repetición');
  });

  it('cambia de ejercicio con las flechas, con clamp y sin modificadores', async () => {
    await setup();
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    const target = carousel();
    const right = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });

    target.dispatchEvent(right);
    fixture.detectChanges();

    expect(right.defaultPrevented).toBeTrue();
    expect(component.activeIndex).toBe(1);
    expect(component.announcement).toContain('Ejercicio 2 de 2');
    expect(
      element().querySelector('.workout-detail__position')?.textContent,
    ).toContain('Ejercicio 2 de 2');

    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    expect(component.activeIndex).toBe(1);

    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    );
    expect(component.activeIndex).toBe(0);

    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        ctrlKey: true,
        bubbles: true,
      }),
    );
    expect(component.activeIndex).toBe(0);
    expect(component.goTo(99)).toBeTrue();
    expect(component.activeIndex).toBe(1);
    expect(component.goTo(-5)).toBeTrue();
    expect(component.activeIndex).toBe(0);
  });

  it('cambia de ejercicio con swipe horizontal y respeta el gesto vertical', async () => {
    await setup();
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    const target = carousel();
    target.dispatchEvent(pointer('pointerdown', 100, 100));
    target.dispatchEvent(pointer('pointermove', 40, 100));
    target.dispatchEvent(pointer('pointerup', 40, 100));
    fixture.detectChanges();
    expect(component.activeIndex).toBe(1);

    target.dispatchEvent(pointer('pointerdown', 100, 100));
    target.dispatchEvent(pointer('pointermove', 160, 100));
    target.dispatchEvent(pointer('pointerup', 160, 100));
    fixture.detectChanges();
    expect(component.activeIndex).toBe(0);

    target.dispatchEvent(pointer('pointerdown', 100, 100));
    target.dispatchEvent(pointer('pointermove', 102, 140));
    target.dispatchEvent(pointer('pointerup', 102, 140));
    fixture.detectChanges();
    expect(component.activeIndex).toBe(0);
    expect(component.dragging).toBeFalse();
  });

  it('muestra el vacío real con data: [] y sin carrusel', async () => {
    await setup();
    exercisesRequest().flush(result([]));
    fixture.detectChanges();

    expect(component.phase).toBe('empty');
    expect(element().querySelector('.app-empty-state')?.textContent).toContain(
      'Este entrenamiento no tiene series registradas',
    );
    expect(element().querySelector('.workout-detail__carousel')).toBeNull();
    expect(element().querySelector('app-error-state')).toBeNull();
  });

  it('muestra el 404 inline con el mensaje real, sin alerta ni reintento', async () => {
    await setup();
    exercisesRequest().flush(
      { success: false, message: 'Entrenamiento no encontrado' },
      { status: 404, statusText: 'Not Found' },
    );
    fixture.detectChanges();

    expect(component.phase).toBe('notFound');
    expect(element().querySelector('.app-error-state')?.textContent).toContain(
      'Entrenamiento no encontrado',
    );
    expect(alertSpy).not.toHaveBeenCalled();
    expect(buttonByText('Reintentar')).toBeNull();
    expect(typeof topbar.context()?.backAction).toBe('function');
    expect(element().querySelector('.app-empty-state')).toBeNull();
  });

  it('trata un error de negocio inline y sin alerta global', async () => {
    await setup();
    exercisesRequest().flush({
      success: false,
      message: 'El entrenamiento no está disponible',
    });
    fixture.detectChanges();

    expect(component.phase).toBe('error');
    expect(element().querySelector('.app-error-state')?.textContent).toContain(
      'El entrenamiento no está disponible',
    );
    expect(alertSpy).not.toHaveBeenCalled();
    expect(buttonByText('Reintentar')).not.toBeNull();
  });

  it('usa una sola alerta global en el 500 y reintenta con una petición', async () => {
    await setup();
    exercisesRequest().flush(
      {
        success: false,
        message: 'Error interno del servidor, por favor contacte con el administrador',
        errorId: 'error-1',
      },
      { status: 500, statusText: 'Server Error' },
    );
    fixture.detectChanges();

    expect(component.phase).toBe('error');
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(element().querySelector('.app-error-state')?.textContent).toContain(
      'No pudimos cargar el detalle',
    );
    expect(
      element().querySelector('.app-error-state__message'),
    ).toBeNull();
    expect(buttonByText('Reintentar')).not.toBeNull();

    buttonByText('Reintentar')?.click();

    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(component.phase).toBe('ready');
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it('trata el error de red con el canal global y reintento', async () => {
    await setup();
    exercisesRequest().error(new ProgressEvent('error'));
    fixture.detectChanges();

    expect(component.phase).toBe('error');
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(buttonByText('Reintentar')).not.toBeNull();
  });

  it('deja el 401 al interceptor: sin alerta ni reintento propios', async () => {
    await setup();
    exercisesRequest().flush('', {
      status: 401,
      statusText: 'Unauthorized',
    });
    fixture.detectChanges();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(element().querySelector('app-error-state')).toBeNull();
    expect(buttonByText('Reintentar')).toBeNull();
  });

  it('descarta la respuesta tardía de un workoutId anterior', async () => {
    await setup();
    const first = exercisesRequest();
    const firstData = exercises();

    paramMap$.next(convertToParamMap({ workoutId: OTHER_ID }));
    const second = exercisesRequest(OTHER_ID);
    const secondData: WorkoutExerciseDetail[] = [
      {
        exerciseId: 'exercise-3',
        exerciseName: 'Remo con barra',
        sets: [],
      },
    ];

    second.flush(result(secondData));
    fixture.detectChanges();
    expect(component.exercises[0].exerciseName).toBe('Remo con barra');

    first.flush(result(firstData));
    fixture.detectChanges();

    expect(component.exercises.length).toBe(1);
    expect(component.exercises[0].exerciseName).toBe('Remo con barra');
  });

  it('«Volver» navega al historial con la query y el foco de origen', async () => {
    await setup({
      navState: {
        summary: SUMMARY,
        returnQuery: { page: '2', from: '2026-11-01', to: '2026-11-30' },
        focusWorkoutId: WORKOUT_ID,
      },
    });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    topbar.context()?.backAction?.();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts'], {
      queryParams: { page: '2', from: '2026-11-01', to: '2026-11-30' },
      state: { focusWorkoutId: WORKOUT_ID },
    });
  });

  it('«Volver» propaga el pageSize y el layout restaurados del historial', async () => {
    await setup({
      navState: {
        summary: SUMMARY,
        returnQuery: { page: '2' },
        focusWorkoutId: WORKOUT_ID,
        pageSize: 2,
        pageSizeLayout: { width: 736, height: 463 },
      },
    });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(component.returnPageSize).toBe(2);
    expect(component.returnPageSizeLayout).toEqual({ width: 736, height: 463 });

    component.onBack();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts'], {
      queryParams: { page: '2' },
      state: {
        focusWorkoutId: WORKOUT_ID,
        pageSize: 2,
        pageSizeLayout: { width: 736, height: 463 },
      },
    });
  });

  it('«Volver» omite un pageSizeLayout inválido y conserva el pageSize', async () => {
    await setup({
      navState: {
        returnQuery: { page: '2' },
        pageSize: 2,
        pageSizeLayout: { width: 0, height: 463 },
      },
    });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(component.returnPageSizeLayout).toBeNull();

    component.onBack();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts'], {
      queryParams: { page: '2' },
      state: { pageSize: 2 },
    });
  });

  it('«Volver» no incluye pageSize si el estado no lo trae o no es válido', async () => {
    await setup({ navState: { returnQuery: { page: '2' }, pageSize: 0 } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    expect(component.returnPageSize).toBeNull();

    component.onBack();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts'], {
      queryParams: { page: '2' },
      state: undefined,
    });
  });

  it('solo hace GET y no toca almacenamiento ni la sesión activa', async () => {
    await setup();
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    http.expectNone((request) => request.method !== 'GET');
    expect(
      element().querySelectorAll('input, textarea, select').length,
    ).toBe(0);
  });

  it('mantiene la jerarquía del contenido y el scroll en la columna', async () => {
    await setup({ navState: { summary: SUMMARY } });
    exercisesRequest().flush(result(exercises()));
    fixture.detectChanges();

    // El h1 vive en la topbar global; el contenido usa h2/h3.
    expect(element().querySelectorAll('h1').length).toBe(0);
    expect(element().querySelectorAll('.workout-detail__slide h2').length).toBe(2);
    expect(element().querySelectorAll('app-workout-series-list h3').length).toBe(3);

    const page = element().querySelector('.workout-detail') as HTMLElement;
    const pageStyle = getComputedStyle(page);

    expect(pageStyle.overflow).not.toBe('hidden');
    expect(pageStyle.maxWidth).toBe('736px');
    expect(getComputedStyle(carousel()).touchAction).toBe('pan-y');
    expect(getComputedStyle(carousel()).overflowX).toBe('clip');
  });
});
