import { Location } from '@angular/common';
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
import { PagedResult } from '../../../core/models/paged-result.model';
import {
  ActiveWorkout,
  WorkoutSummary,
} from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';
import { RoutineMusclesService } from '../../../core/services/routine-muscles.service';
import { WorkoutHistoryComponent } from './workout-history.component';
import {
  WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
  WORKOUT_HISTORY_RANGE_ERROR,
  endOfLocalDay,
  startOfLocalDay,
} from './workout-history.helpers';

const BASE_URL = 'https://localhost:7203/api';

function makeWorkout(
  index: number,
  overrides: Partial<WorkoutSummary> = {},
): WorkoutSummary {
  return {
    id: `workout-${index}`,
    startedAt: new Date(2026, 10, 17, 12, 0, index).toISOString(),
    finishedAt: new Date(2026, 10, 17, 13, 0, index).toISOString(),
    routineName: `Rutina ${index}`,
    status: 1,
    durationSeconds: 3600 + index,
    ...overrides,
  };
}

function makeItems(count: number, start = 1): WorkoutSummary[] {
  return Array.from({ length: count }, (_, offset) =>
    makeWorkout(start + offset),
  );
}

function paged(
  items: readonly WorkoutSummary[],
  page = 1,
  totalPages = 1,
  totalCount = items.length,
  pageSize = WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
): PagedResult<WorkoutSummary> {
  return {
    items: [...items],
    page,
    pageSize,
    totalCount,
    totalPages,
  };
}

/** Deja correr los `setTimeout(0)` de reobservación y foco. */
function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * `IntersectionObserver` controlado: no dispara solo, de modo que cada prueba
 * decide cuándo el centinela entra en pantalla.
 */
class IntersectionObserverStub {
  static instances: IntersectionObserverStub[] = [];

  readonly options?: IntersectionObserverInit;
  readonly observed: Element[] = [];

  constructor(
    private readonly callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.options = options;
    IntersectionObserverStub.instances.push(this);
  }

  observe(target: Element): void {
    if (!this.observed.includes(target)) {
      this.observed.push(target);
    }
  }

  unobserve(target: Element): void {
    const index = this.observed.indexOf(target);
    if (index >= 0) {
      this.observed.splice(index, 1);
    }
  }

  disconnect(): void {
    this.observed.length = 0;
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  trigger(isIntersecting = true): void {
    this.callback(
      [
        {
          isIntersecting,
          target: this.observed[0],
        } as unknown as IntersectionObserverEntry,
      ],
      this as unknown as IntersectionObserver,
    );
  }
}

describe('WorkoutHistoryComponent', () => {
  let fixture: ComponentFixture<WorkoutHistoryComponent>;
  let component: WorkoutHistoryComponent;
  let http: HttpTestingController;
  let router: Router;
  let location: Location;
  let queryParams$: BehaviorSubject<ParamMap>;
  let activeSubject: BehaviorSubject<ActiveWorkout | null>;
  let originalObserver: typeof IntersectionObserver;

  beforeEach(() => {
    originalObserver = window.IntersectionObserver;
    IntersectionObserverStub.instances = [];
    (
      window as unknown as { IntersectionObserver: typeof IntersectionObserver }
    ).IntersectionObserver =
      IntersectionObserverStub as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    http.verify();
    (
      window as unknown as { IntersectionObserver: typeof IntersectionObserver }
    ).IntersectionObserver = originalObserver;
  });

  async function setup(
    query: Record<string, string> = {},
    options: {
      /** Estado de navegación (`router.getCurrentNavigation()`). */
      readonly navState?: unknown;
      /** `history.state` de la entrada actual al crear el componente. */
      readonly historyState?: unknown;
    } = {},
  ): Promise<void> {
    queryParams$ = new BehaviorSubject<ParamMap>(convertToParamMap(query));
    activeSubject = new BehaviorSubject<ActiveWorkout | null>(null);

    const activeService = jasmine.createSpyObj<ActiveWorkoutService>(
      'ActiveWorkoutService',
      ['refresh', 'setActiveFromStart', 'clear', 'isCurrent'],
      { active$: activeSubject.asObservable() },
    );

    await TestBed.configureTestingModule({
      imports: [WorkoutHistoryComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([], withDisabledInitialNavigation()),
        provideLocationMocks(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: ActiveWorkoutService, useValue: activeService },
        {
          provide: RoutineMusclesService,
          useValue: { musclesForRoutineName: () => of(['pectoral']) },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: queryParams$.asObservable(),
          } as unknown as ActivatedRoute,
        },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);

    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    spyOn(location, 'replaceState');

    if (options.navState !== undefined) {
      spyOn(router, 'getCurrentNavigation').and.returnValue({
        extras: { state: options.navState },
      } as unknown as Navigation);
    }

    window.history.replaceState(
      options.historyState === undefined ? {} : options.historyState,
      '',
    );

    fixture = TestBed.createComponent(WorkoutHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function historyRequest(
    page = 1,
    pageSize = WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
    from?: string,
    to?: string,
  ): TestRequest {
    return http.expectOne((request) => {
      if (request.method !== 'GET' || request.url !== `${BASE_URL}/workouts`) {
        return false;
      }
      if (request.params.get('page') !== String(page)) {
        return false;
      }
      if (request.params.get('pageSize') !== String(pageSize)) {
        return false;
      }
      if (from === undefined) {
        if (request.params.has('from')) {
          return false;
        }
      } else if (request.params.get('from') !== from) {
        return false;
      }
      if (to === undefined) {
        if (request.params.has('to')) {
          return false;
        }
      } else if (request.params.get('to') !== to) {
        return false;
      }
      return true;
    });
  }

  function cards(): HTMLElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        'app-workout-history-card',
      ) as NodeListOf<HTMLElement>,
    );
  }

  function buttonByText(text: string): HTMLButtonElement | null {
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll(
        'button',
      ) as NodeListOf<HTMLButtonElement>,
    );
    return (
      buttons.find((button) =>
        (button.textContent ?? '').includes(text),
      ) ?? null
    );
  }

  function cardButton(
    card: HTMLElement,
    text: string,
  ): HTMLButtonElement | null {
    return (
      Array.from(card.querySelectorAll('button')).find((button) =>
        (button.textContent ?? '').includes(text),
      ) ?? null
    );
  }

  function filterActionButtons(): HTMLButtonElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '.workout-history__filter-actions button',
      ) as NodeListOf<HTMLButtonElement>,
    );
  }

  function resultsContainer(): HTMLElement {
    return fixture.nativeElement.querySelector(
      '.workout-history__results',
    ) as HTMLElement;
  }

  function sentinel(): HTMLElement | null {
    return fixture.nativeElement.querySelector(
      '.workout-history__sentinel',
    ) as HTMLElement | null;
  }

  function latestObserver(): IntersectionObserverStub {
    return IntersectionObserverStub.instances[
      IntersectionObserverStub.instances.length - 1
    ];
  }

  it('carga page=1 y pinta una tarjeta por entrenamiento', async () => {
    await setup();
    const request = historyRequest(1, WORKOUT_HISTORY_DEFAULT_PAGE_SIZE);

    expect(request.request.context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    expect(component.loadingInitial).toBeTrue();
    expect(fixture.nativeElement.querySelector('app-spinner')).not.toBeNull();

    request.flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();

    expect(component.loadingInitial).toBeFalse();
    expect(cards().length).toBe(5);
    expect(fixture.nativeElement.textContent).toContain(
      'Mostrando 5 de 15 entrenamientos',
    );

    const titles = Array.from(
      fixture.nativeElement.querySelectorAll(
        'app-workout-history-card h2',
      ) as NodeListOf<HTMLElement>,
    ).map((title) => title.textContent?.trim());
    expect(titles[0]).toBe('Rutina 1');
    expect(titles[4]).toBe('Rutina 5');
  });

  it('usa una región desplazable con centinela, como el listado de rutinas', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();
    await tick();

    const results = resultsContainer();
    const observer = latestObserver();

    expect(results.getAttribute('role')).toBe('region');
    expect(results.getAttribute('aria-label')).toBe(
      'Listado de entrenamientos',
    );
    expect(results.hasAttribute('appScrollableRegion')).toBeTrue();
    expect(results.querySelector('.workout-history__count')).not.toBeNull();
    expect(sentinel()).not.toBeNull();
    expect(observer.options?.root).toBe(results);
    expect(observer.options?.rootMargin).toBe('0px 0px 200px 0px');
    expect(observer.observed).toContain(sentinel() as Element);

    // El aviso de paginación por rueda ya no existe.
    expect(
      fixture.nativeElement.querySelector('#workout-history-page-hint'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.workout-history__page-status'),
    ).toBeNull();
  });

  it('muestra el vacío sin datos con CTA a rutinas', async () => {
    await setup();
    historyRequest().flush(paged([], 1, 0, 0));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Aún no tienes entrenamientos',
    );

    const cta = fixture.nativeElement.querySelector(
      'app-empty-state app-button',
    ) as HTMLElement | null;
    expect(cta?.textContent).toContain('Ir a rutinas');
    expect(
      fixture.nativeElement.querySelector('.workout-history__grid'),
    ).toBeNull();
    expect(sentinel()).toBeNull();
  });

  it('distingue el vacío por filtro del vacío sin datos', async () => {
    await setup({ from: '2026-11-01', to: '2026-11-17' });

    historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
      endOfLocalDay('2026-11-17').toISOString(),
    ).flush(paged([], 1, 0, 0));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'No hay entrenamientos en ese rango',
    );
    expect(fixture.nativeElement.textContent).toContain('Limpiar filtros');
  });

  it('aplica Desde/Hasta como instantes ISO inclusivos y hace push de la URL', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(2), 1, 1, 2));
    fixture.detectChanges();

    component.filterFrom = '2026-11-01';
    component.filterTo = '2026-11-17';
    component.onSubmit(new Event('submit'));

    historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
      endOfLocalDay('2026-11-17').toISOString(),
    ).flush(paged(makeItems(1), 1, 1, 1));
    fixture.detectChanges();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts'], {
      queryParams: {
        page: null,
        from: '2026-11-01',
        to: '2026-11-17',
      },
      queryParamsHandling: 'merge',
    });
    expect(component.applied).toEqual({
      fromDay: '2026-11-01',
      toDay: '2026-11-17',
    });
    expect(component.page).toBe(1);
  });

  it('envía solo el extremo informado', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(1), 1, 1, 1));
    fixture.detectChanges();

    component.filterFrom = '2026-11-01';
    component.filterTo = '';
    component.onSubmit(new Event('submit'));

    historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
    ).flush(paged(makeItems(1), 1, 1, 1));
    fixture.detectChanges();

    expect(component.applied).toEqual({
      fromDay: '2026-11-01',
      toDay: null,
    });
  });

  it('bloquea from > to con el mensaje exacto y sin petición', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(1), 1, 1, 1));
    fixture.detectChanges();

    component.filterFrom = '2026-11-17';
    component.filterTo = '2026-11-01';
    component.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(component.filterError).toBe(WORKOUT_HISTORY_RANGE_ERROR);
    expect(fixture.nativeElement.textContent).toContain(
      "La fecha 'Desde' no puede ser posterior a 'Hasta'",
    );
    expect(router.navigate).not.toHaveBeenCalledWith(
      ['/workouts'],
      jasmine.anything(),
    );
    http.expectNone((request) => request.url === `${BASE_URL}/workouts`);
  });

  it('no muestra presets de 7/30 días ni los expone en el componente', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(1), 1, 1, 1));
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const api = component as unknown as Record<string, unknown>;

    expect(page.querySelector('.workout-history__presets')).toBeNull();
    expect(page.textContent).not.toContain('Últimos 7 días');
    expect(page.textContent).not.toContain('Últimos 30 días');
    expect(api['activePreset']).toBeUndefined();
    expect(api['applyPreset']).toBeUndefined();
  });

  it('renderiza Buscar y Limpiar icon-only alineados con las fechas y sin pista', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(2), 1, 1, 2));
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector(
      '.workout-history__filter-form',
    ) as HTMLElement;
    const dates = form.querySelector(
      ':scope > .workout-history__dates',
    ) as HTMLElement | null;
    const actions = form.querySelector(
      ':scope > .workout-history__filter-actions',
    ) as HTMLElement | null;

    expect(dates).not.toBeNull();
    expect(actions).not.toBeNull();
    expect(dates?.querySelectorAll('app-input').length).toBe(2);
    // La etiqueta «Desde»/«Hasta» basta: sin pista que descuadre los botones.
    expect(dates?.querySelectorAll('.app-input__hint').length).toBe(0);

    const buttons = filterActionButtons();
    expect(buttons.length).toBe(2);

    const [apply, clear] = buttons;
    expect(apply.type).toBe('submit');
    expect(apply.classList).toContain('app-button--icon-only');
    expect(apply.textContent?.trim()).toBe('Buscar entrenamientos');
    expect(apply.querySelector('svg circle')).not.toBeNull();
    expect(apply.querySelector('svg path')?.getAttribute('d')).toBe(
      'm16 16 4 4',
    );
    expect(getComputedStyle(apply).width).toBe('44px');
    expect(getComputedStyle(apply).minHeight).toBe('44px');

    expect(clear.type).toBe('button');
    expect(clear.classList).toContain('app-button--icon-only');
    expect(clear.textContent?.trim()).toBe('Limpiar filtros');
    expect(clear.querySelector('svg path')?.getAttribute('d')).toBe(
      'M6 6l12 12M18 6 6 18',
    );
    expect(getComputedStyle(clear).width).toBe('44px');
    expect(clear.disabled).toBeTrue();

    // Ambos iconos comparten la línea inferior con las cajas de fecha.
    const fieldInputs = Array.from(
      dates?.querySelectorAll('input') ?? [],
    ) as HTMLInputElement[];
    const applyBottom = Math.round(apply.getBoundingClientRect().bottom);
    expect(Math.round(clear.getBoundingClientRect().bottom)).toBe(applyBottom);
    expect(Math.round(apply.getBoundingClientRect().height)).toBe(
      Math.round(clear.getBoundingClientRect().height),
    );
    for (const input of fieldInputs) {
      expect(Math.round(input.getBoundingClientRect().bottom)).toBe(applyBottom);
    }
  });

  it('mantiene alineados los iconos cuando «Hasta» muestra el error de rango', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(1), 1, 1, 1));
    fixture.detectChanges();

    component.filterFrom = '2026-11-17';
    component.filterTo = '2026-11-01';
    component.onSubmit(new Event('submit'));
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector(
      '.workout-history__filter-form',
    ) as HTMLElement;
    const dates = form.querySelector(
      ':scope > .workout-history__dates',
    ) as HTMLElement;
    const [apply, clear] = filterActionButtons();
    const toInput = Array.from(dates.querySelectorAll('input'))[1];

    expect(form.classList).toContain('workout-history__filter-form--error');
    expect(dates.textContent).toContain(WORKOUT_HISTORY_RANGE_ERROR);

    const applyBottom = Math.round(apply.getBoundingClientRect().bottom);
    expect(Math.round(clear.getBoundingClientRect().bottom)).toBe(applyBottom);
    expect(Math.round(toInput.getBoundingClientRect().bottom)).toBe(applyBottom);
  });

  it('maqueta una columna centrada con el ancho máximo de la lista de rutinas', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(3), 1, 1, 3));
    fixture.detectChanges();

    const page = fixture.nativeElement.querySelector(
      '.workout-history',
    ) as HTMLElement;
    const grid = fixture.nativeElement.querySelector(
      '.workout-history__grid',
    ) as HTMLElement;
    const items = Array.from(
      grid.querySelectorAll(
        '.workout-history__grid-item',
      ) as NodeListOf<HTMLElement>,
    );
    const pageStyle = getComputedStyle(page);
    const gridStyle = getComputedStyle(grid);
    const parentWidth = (page.parentElement as HTMLElement).getBoundingClientRect()
      .width;
    const pageWidth = page.getBoundingClientRect().width;

    expect(pageStyle.display).toBe('flex');
    expect(pageStyle.flexDirection).toBe('column');
    // Mismo ancho máximo y separación que `.list-routines`.
    expect(pageStyle.maxWidth).toBe('736px');
    expect(pageStyle.rowGap).toBe('20px');
    expect(pageWidth).toBeCloseTo(Math.min(parentWidth, 736), 0);
    // Centrada: el margen automático resuelto es igual en ambos lados.
    expect(Number.parseFloat(pageStyle.marginLeft)).toBeCloseTo(
      Number.parseFloat(pageStyle.marginRight),
      0,
    );
    expect(gridStyle.display).toBe('flex');
    expect(gridStyle.flexDirection).toBe('column');
    expect(gridStyle.rowGap).toBe('12px');

    // Contador y lista viven en la misma columna que las tarjetas.
    const count = page.querySelector('.workout-history__count') as HTMLElement;
    const results = page.querySelector(
      '.workout-history__results',
    ) as HTMLElement;
    for (const block of [count, results]) {
      expect(Math.round(block.getBoundingClientRect().width)).toBe(
        Math.round(pageWidth),
      );
    }

    expect(items.length).toBe(3);
    const gridWidth = Math.round(grid.getBoundingClientRect().width);
    for (const item of items) {
      expect(Math.round(item.getBoundingClientRect().width)).toBe(gridWidth);
    }

    // La tarjeta ocupa el ancho de la columna igual que el card del filtro:
    // el host es de bloque (no flex en fila) y el shell llena el 100 %.
    const filter = page.querySelector(
      '.workout-history__filter',
    ) as HTMLElement;
    const cardHost = items[0].querySelector(
      'app-workout-history-card',
    ) as HTMLElement;
    const shell = cardHost.querySelector(
      '.workout-history-card-shell',
    ) as HTMLElement;

    expect(getComputedStyle(cardHost).display).toBe('block');
    expect(Math.round(filter.getBoundingClientRect().width)).toBe(gridWidth);
    expect(Math.round(cardHost.getBoundingClientRect().width)).toBe(gridWidth);
    expect(Math.round(shell.getBoundingClientRect().width)).toBe(gridWidth);
  });

  it('carga la página siguiente al acercarse al centinela y acumula las tarjetas', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();
    await tick();

    latestObserver().trigger(true);

    const next = historyRequest(2);
    expect(component.loadingMore).toBeTrue();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Cargando más entrenamientos',
    );

    next.flush(paged(makeItems(5, 6), 2, 3, 15));
    fixture.detectChanges();

    expect(component.loadingMore).toBeFalse();
    expect(component.page).toBe(2);
    expect(component.items.length).toBe(10);
    expect(cards().length).toBe(10);
    expect(fixture.nativeElement.textContent).toContain(
      'Mostrando 10 de 15 entrenamientos',
    );
    expect(location.replaceState).toHaveBeenCalledWith(
      '/workouts',
      jasmine.stringContaining('page=2'),
      {},
    );

    // El centinela se rearma para la siguiente página.
    await tick();
    expect(latestObserver().observed).toContain(sentinel() as Element);
  });

  it('no duplica una tarjeta si la página siguiente repite su id', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(5), 1, 2, 6));
    fixture.detectChanges();

    component.loadNextPage();
    historyRequest(2).flush(
      paged([makeWorkout(5), makeWorkout(6)], 2, 2, 6),
    );
    fixture.detectChanges();

    expect(component.items.map((item) => item.id)).toEqual([
      'workout-1',
      'workout-2',
      'workout-3',
      'workout-4',
      'workout-5',
      'workout-6',
    ]);
  });

  it('se detiene en la última página sin pedir más', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(5), 1, 1, 5));
    fixture.detectChanges();

    component.loadNextPage();
    http.expectNone((request) => request.url === `${BASE_URL}/workouts`);
    expect(component.page).toBe(1);
  });

  it('si falla la carga incremental conserva la lista y no reintenta en bucle', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();

    component.loadNextPage();
    historyRequest(2).flush('error', {
      status: 500,
      statusText: 'Server Error',
    });
    fixture.detectChanges();

    expect(component.items.length).toBe(5);
    expect(component.page).toBe(1);
    expect(component.loadingMore).toBeFalse();
    expect(component.paginationFailed).toBeTrue();
    expect(location.replaceState).not.toHaveBeenCalled();

    component.loadNextPage();
    http.expectNone((request) => request.url === `${BASE_URL}/workouts`);
  });

  it('marca aria-busy en la región mientras carga más entrenamientos', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();

    component.loadNextPage();
    fixture.detectChanges();

    expect(resultsContainer().getAttribute('aria-busy')).toBe('true');
    expect(
      fixture.nativeElement
        .querySelector('.workout-history')
        ?.getAttribute('aria-busy'),
    ).toBeNull();

    historyRequest(2).flush(paged(makeItems(5, 6), 2, 3, 15));
    fixture.detectChanges();

    expect(resultsContainer().getAttribute('aria-busy')).toBeNull();
  });

  it('el filtro resetea a página 1 y reemplaza la lista acumulada', async () => {
    await setup({ page: '2' });
    historyRequest(1).flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();
    historyRequest(2).flush(paged(makeItems(5, 6), 2, 3, 15));
    fixture.detectChanges();

    expect(component.items.length).toBe(10);

    component.filterFrom = '2026-11-01';
    component.onSubmit(new Event('submit'));

    const filterRequest = historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
    );
    expect(component.loadingFilter).toBeTrue();
    filterRequest.flush(paged(makeItems(5), 1, 2, 10));
    fixture.detectChanges();

    expect(component.page).toBe(1);
    expect(component.items.length).toBe(5);
    expect(component.totalPages).toBe(2);
    expect(component.loadingFilter).toBeFalse();
  });

  it('conserva la lista previa mientras aplica un filtro con datos', async () => {
    await setup();
    historyRequest(1).flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();

    component.filterFrom = '2026-11-01';
    component.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(component.loadingFilter).toBeTrue();
    expect(cards().length).toBe(5);

    historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
    ).flush(paged(makeItems(3), 1, 1, 3));
    fixture.detectChanges();

    expect(component.loadingFilter).toBeFalse();
    expect(component.items.length).toBe(3);
  });

  it('reconstruye page=2 desde la URL cargando las páginas 1..2', async () => {
    await setup({ page: '2', from: '2026-11-01', to: '2026-11-17' });

    historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
      endOfLocalDay('2026-11-17').toISOString(),
    ).flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();

    // La carga inicial no termina hasta reconstruir la página pedida.
    expect(component.loadingInitial).toBeTrue();

    historyRequest(
      2,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
      endOfLocalDay('2026-11-17').toISOString(),
    ).flush(paged(makeItems(5, 6), 2, 3, 15));
    fixture.detectChanges();

    expect(component.loadingInitial).toBeFalse();
    expect(component.items.length).toBe(10);
    expect(component.page).toBe(2);
    expect(location.replaceState).not.toHaveBeenCalled();
  });

  it('corrige page fuera de rango con replaceState una sola vez', async () => {
    await setup({ page: '99' });

    historyRequest(1).flush(paged(makeItems(5), 1, 2, 10));
    fixture.detectChanges();
    historyRequest(2).flush(paged(makeItems(5, 6), 2, 2, 10));
    fixture.detectChanges();

    expect(component.page).toBe(2);
    expect(component.items.length).toBe(10);
    expect(location.replaceState).toHaveBeenCalledWith(
      '/workouts',
      jasmine.stringContaining('page=2'),
      {},
    );
  });

  it('normaliza valores inválidos de la URL con replaceState', async () => {
    await setup({ page: 'abc', from: '2026-02-30' });

    expect(location.replaceState).toHaveBeenCalledWith('/workouts', '', {});
    historyRequest().flush(paged([], 1, 0, 0));
    fixture.detectChanges();
  });

  it('omite page=1 de la URL canónica', async () => {
    await setup({ page: '1' });

    expect(location.replaceState).toHaveBeenCalledWith('/workouts', '', {});
    historyRequest().flush(paged([], 1, 0, 0));
    fixture.detectChanges();
  });

  it('muestra el error de rango de la URL y no hace peticiones', async () => {
    await setup({ from: '2026-11-17', to: '2026-11-01' });
    fixture.detectChanges();

    expect(component.filterError).toBe(WORKOUT_HISTORY_RANGE_ERROR);
    expect(fixture.nativeElement.textContent).toContain(
      "La fecha 'Desde' no puede ser posterior a 'Hasta'",
    );
    expect(fixture.nativeElement.querySelector('app-empty-state')).toBeNull();
    http.expectNone((request) => request.url === `${BASE_URL}/workouts`);

    filterActionButtons()[1]?.click();
    historyRequest().flush(paged([], 1, 0, 0));
    fixture.detectChanges();

    expect(component.filterError).toBe('');
  });

  it('muestra error inicial con Reintentar y reintenta la misma carga', async () => {
    await setup();
    historyRequest().flush('error', {
      status: 500,
      statusText: 'Server Error',
    });
    fixture.detectChanges();

    expect(component.phase).toBe('errorInitial');
    expect(fixture.nativeElement.querySelector('app-error-state')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain(
      'No pudimos cargar tu historial',
    );

    buttonByText('Reintentar')?.click();

    historyRequest().flush(paged(makeItems(1), 1, 1, 1));
    fixture.detectChanges();

    expect(component.phase).toBe('ready');
    expect(component.items.length).toBe(1);
  });

  it('conserva la lista previa si falla el filtro y el canal global informa', async () => {
    await setup();
    historyRequest(1).flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();

    component.filterFrom = '2026-11-01';
    component.onSubmit(new Event('submit'));

    historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay('2026-11-01').toISOString(),
    ).flush('error', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.phase).toBe('ready');
    expect(component.items.length).toBe(5);
    expect(component.loadingFilter).toBeFalse();
    expect(router.navigate).not.toHaveBeenCalledWith(
      ['/workouts'],
      jasmine.anything(),
    );
  });

  it('resuelve «Continuar» solo con el mismo workoutId y routineId', async () => {
    await setup();
    historyRequest().flush(
      paged(
        [
          makeWorkout(1, {
            id: 'active-1',
            status: 0,
            finishedAt: null,
            durationSeconds: null,
          }),
          makeWorkout(2),
        ],
        1,
        1,
        2,
      ),
    );
    fixture.detectChanges();

    activeSubject.next({
      workoutId: 'active-1',
      routineId: 'routine-1',
      routineName: 'Rutina 1',
      startedAt: new Date(2026, 10, 17, 12).toISOString(),
    });
    fixture.detectChanges();

    const firstCard = cards()[0];
    const continueButton = cardButton(firstCard, 'Continuar');
    expect(continueButton).not.toBeNull();
    expect(cardButton(cards()[1], 'Continuar')).toBeNull();

    continueButton?.click();

    expect(router.navigate).toHaveBeenCalledWith(['/workouts', 'active-1'], {
      queryParams: { routineId: 'routine-1' },
      state: { routineName: 'Rutina 1' },
    });
  });

  it('oculta «Continuar» cuando el activo no tiene routineId', async () => {
    await setup();
    historyRequest().flush(
      paged(
        [
          makeWorkout(1, {
            id: 'active-1',
            status: 0,
            finishedAt: null,
            durationSeconds: null,
          }),
        ],
        1,
        1,
        1,
      ),
    );
    fixture.detectChanges();

    activeSubject.next({
      workoutId: 'active-1',
      routineId: null,
      routineName: 'Rutina 1',
      startedAt: new Date(2026, 10, 17, 12).toISOString(),
    });
    fixture.detectChanges();

    expect(cardButton(cards()[0], 'Continuar')).toBeNull();
    expect(component.canContinue(component.items[0])).toBeFalse();
  });

  it('mantiene una sola acción «Detalles» abierta', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(2)));
    fixture.detectChanges();

    component.onOpenActionChange('workout-1', 'details');
    expect(component.openActionFor('workout-1')).toBe('details');
    expect(component.openActionFor('workout-2')).toBeNull();

    component.onOpenActionChange('workout-2', 'details');
    expect(component.openActionFor('workout-1')).toBeNull();
    expect(component.openActionFor('workout-2')).toBe('details');

    component.onOpenActionChange('workout-1', null);
    expect(component.openDetailsId).toBe('workout-2');

    component.onOpenActionChange('workout-2', null);
    expect(component.openDetailsId).toBeNull();
  });

  it('abre el detalle con el resumen, la query actual y la tarjeta de origen', async () => {
    const from = '2026-11-01';
    const to = '2026-11-30';
    await setup({ page: '2', from, to });
    historyRequest(
      1,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay(from).toISOString(),
      endOfLocalDay(to).toISOString(),
    ).flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();
    historyRequest(
      2,
      WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
      startOfLocalDay(from).toISOString(),
      endOfLocalDay(to).toISOString(),
    ).flush(paged(makeItems(5, 6), 2, 3, 15));
    fixture.detectChanges();

    const workout = component.items[0];
    component.openDetailsId = workout.id;
    component.onDetails(workout);

    expect(component.openDetailsId).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(
      ['/workouts', workout.id, 'details'],
      {
        state: {
          summary: workout,
          returnQuery: { page: '2', from, to },
          focusWorkoutId: workout.id,
        },
      },
    );
  });

  it('navega al detalle desde la acción oculta revelada por swipe', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(2)));
    fixture.detectChanges();

    const firstCard = cards()[0];
    const target = firstCard.querySelector(
      '.workout-history-card__surface',
    ) as HTMLElement;
    const action = firstCard.querySelector(
      '.workout-history-card__action-button',
    ) as HTMLButtonElement;

    const visibleDetails = Array.from(
      firstCard.querySelectorAll('button'),
    ).find(
      (button) =>
        button.closest('.workout-history-card__action') === null &&
        (button.textContent ?? '').includes('Detalles'),
    );

    expect(visibleDetails).toBeUndefined();

    const pointer = (type: string, clientX: number): PointerEvent =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: 1,
        pointerType: 'touch',
        isPrimary: true,
        clientX,
      });

    target.dispatchEvent(pointer('pointerdown', 100));
    target.dispatchEvent(pointer('pointermove', 160));
    target.dispatchEvent(pointer('pointerup', 160));
    fixture.detectChanges();

    expect(component.openDetailsId).toBe('workout-1');

    action.click();

    expect(router.navigate).toHaveBeenCalledWith(
      ['/workouts', 'workout-1', 'details'],
      {
        state: {
          summary: component.items[0],
          returnQuery: {},
          focusWorkoutId: 'workout-1',
        },
      },
    );
  });

  it('conserva el estado de la entrada al reescribir la URL (D-02)', async () => {
    await setup(
      { page: '1' },
      { historyState: { navigationId: 7, sentinel: 'conservar' } },
    );

    expect(location.replaceState).toHaveBeenCalledWith('/workouts', '', {
      navigationId: 7,
      sentinel: 'conservar',
    });

    historyRequest(1).flush(paged([], 1, 0, 0));
  });

  it('guarda el foco de origen en history.state al abrir el detalle', async () => {
    await setup(
      { page: '2' },
      { historyState: { navigationId: 3, sentinel: 'conservar' } },
    );
    historyRequest(1).flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();
    historyRequest(2).flush(paged(makeItems(5, 6), 2, 3, 15));
    fixture.detectChanges();

    const replaceState = spyOn(window.history, 'replaceState');
    component.onDetails(component.items[0]);

    expect(replaceState).toHaveBeenCalledWith(
      {
        navigationId: 3,
        sentinel: 'conservar',
        focusWorkoutId: 'workout-1',
      },
      '',
    );
  });

  it('restaura el foco del history.state al volver del detalle', async () => {
    await setup(
      { page: '2' },
      { historyState: { focusWorkoutId: 'workout-6' } },
    );

    expect(component.pendingFocusWorkoutId).toBe('workout-6');

    historyRequest(1).flush(paged(makeItems(5), 1, 2, 10));
    fixture.detectChanges();
    historyRequest(2).flush(paged(makeItems(5, 6), 2, 2, 10));
    fixture.detectChanges();

    component.focusReturnTarget();

    const target = fixture.nativeElement.querySelector(
      '[data-workout-id="workout-6"] .workout-history-card',
    ) as HTMLElement | null;

    expect(target).not.toBeNull();
    expect(document.activeElement).toBe(target);
  });

  it('cierra el swipe al cargar más entrenamientos', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(5), 1, 3, 15));
    fixture.detectChanges();

    component.openDetailsId = 'workout-1';
    component.loadNextPage();

    expect(component.openDetailsId).toBeNull();

    historyRequest(2).flush(paged(makeItems(5, 6), 2, 3, 15));
    fixture.detectChanges();
  });

  it('cierra el swipe al aplicar o limpiar filtros', async () => {
    const from = '2026-11-01';
    await setup();
    historyRequest(1).flush(paged(makeItems(2)));
    fixture.detectChanges();

    component.openDetailsId = 'workout-1';
    component.filterFrom = from;
    component.onSubmit(new Event('submit'));

    expect(component.openDetailsId).toBeNull();
    historyRequest(1, WORKOUT_HISTORY_DEFAULT_PAGE_SIZE, startOfLocalDay(from).toISOString()).flush(
      paged(makeItems(1)),
    );
    fixture.detectChanges();

    component.openDetailsId = 'workout-1';
    component.clearFilter();

    expect(component.openDetailsId).toBeNull();
    historyRequest(1).flush(paged(makeItems(2)));
    fixture.detectChanges();
  });

  it('enfoca la tarjeta de origen al volver del detalle', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(2)));
    fixture.detectChanges();

    component.pendingFocusWorkoutId = 'workout-2';
    component.focusReturnTarget();

    const target = fixture.nativeElement.querySelector(
      '[data-workout-id="workout-2"] .workout-history-card',
    ) as HTMLElement | null;

    expect(target).not.toBeNull();
    expect(document.activeElement).toBe(target);
  });

  it('enfoca la pantalla si la tarjeta de origen no está visible y no hay topbar', async () => {
    await setup();
    historyRequest().flush(paged(makeItems(2)));
    fixture.detectChanges();

    component.pendingFocusWorkoutId = 'workout-inexistente';
    component.focusReturnTarget();

    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('.workout-history'),
    );
  });

  it('enfoca el listado al volver cuando la página no tiene tarjetas', async () => {
    await setup();
    historyRequest().flush(paged([], 1, 0, 0));
    fixture.detectChanges();

    component.pendingFocusWorkoutId = 'workout-1';
    component.focusReturnTarget();

    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('.workout-history'),
    );
  });
});
