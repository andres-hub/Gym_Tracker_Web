import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter, Router, withDisabledInitialNavigation } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api-base-url.token';
import { AlertService } from '../../../core/errors/alert.service';
import { PagedResult } from '../../../core/models/paged-result.model';
import { Routine } from '../../../core/models/routine.model';
import { ActiveWorkout } from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';
import { RoutineMusclesService } from '../../../core/services/routine-muscles.service';
import { ListRoutinesComponent } from './list-routines.component';

const baseUrl = 'https://localhost:7203/api';

class IntersectionObserverStub {
  static instances: IntersectionObserverStub[] = [];
  options?: IntersectionObserverInit;

  constructor(
    _callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.options = options;
    IntersectionObserverStub.instances.push(this);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

function makeRoutine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: 'routine-1',
    name: 'Empuje',
    description: null,
    frequencyType: null,
    daysOfWeek: null,
    intervalDays: null,
    ...overrides,
  };
}

function paged(
  items: readonly Routine[],
  page = 1,
  totalPages = 1,
): PagedResult<Routine> {
  return {
    items: [...items],
    page,
    pageSize: 20,
    totalCount: items.length,
    totalPages,
  };
}

describe('ListRoutinesComponent', () => {
  let fixture: ComponentFixture<ListRoutinesComponent>;
  let component: ListRoutinesComponent;
  let http: HttpTestingController;
  let router: Router;
  let alertService: AlertService;
  let activeService: jasmine.SpyObj<ActiveWorkoutService>;
  let activeSubject: BehaviorSubject<ActiveWorkout | null>;
  let originalObserver: typeof IntersectionObserver;

  beforeEach(async () => {
    originalObserver = window.IntersectionObserver;
    IntersectionObserverStub.instances = [];
    (
      window as unknown as { IntersectionObserver: typeof IntersectionObserver }
    ).IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver;

    activeSubject = new BehaviorSubject<ActiveWorkout | null>(null);
    activeService = jasmine.createSpyObj<ActiveWorkoutService>(
      'ActiveWorkoutService',
      ['refresh', 'setActiveFromStart', 'clear', 'isCurrent'],
      { active$: activeSubject.asObservable() },
    );
    activeService.refresh.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      imports: [ListRoutinesComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([], withDisabledInitialNavigation()),
        { provide: API_BASE_URL, useValue: baseUrl },
        { provide: ActiveWorkoutService, useValue: activeService },
        {
          provide: RoutineMusclesService,
          useValue: { muscles: () => of(['pectoral', 'triceps']) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ListRoutinesComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    alertService = TestBed.inject(AlertService);
    spyOn(alertService, 'showSuccess').and.returnValue(Promise.resolve());
    spyOn(alertService, 'showBusiness');
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    (
      window as unknown as { IntersectionObserver: typeof IntersectionObserver }
    ).IntersectionObserver = originalObserver;
  });

  function expectRequest(name?: string, page = 1): TestRequest {
    return http.expectOne(
      (request) =>
        request.url === `${baseUrl}/routines` &&
        request.params.get('page') === String(page) &&
        request.params.get('pageSize') === '20' &&
        (name === undefined
          ? !request.params.has('name')
          : request.params.get('name') === name),
    );
  }

  it('observa el centinela dentro de la región desplazable (ANG-024)', () => {
    const results = fixture.nativeElement.querySelector(
      '.list-routines__results',
    ) as HTMLElement;
    const observer =
      IntersectionObserverStub.instances[
        IntersectionObserverStub.instances.length - 1
      ];

    expect(results).not.toBeNull();
    expect(results.getAttribute('role')).toBe('region');
    expect(results.getAttribute('aria-label')).toBe('Listado de rutinas');
    expect(observer.options?.root).toBe(results);

    expectRequest().flush(paged([]));
    fixture.detectChanges();
  });

  it('muestra la carga y luego el empty state con mascota y CTA', () => {
    expect(component.loadingInitial).toBeTrue();
    expect(fixture.nativeElement.querySelector('app-spinner')).not.toBeNull();

    expectRequest().flush(paged([]));
    fixture.detectChanges();

    expect(component.loadingInitial).toBeFalse();
    expect(component.showEmpty).toBeTrue();

    const hero = fixture.nativeElement.querySelector('.list-routines__hero') as HTMLElement;
    expect(hero).not.toBeNull();
    expect(hero.textContent).toContain('Crear');
    expect(hero.textContent).toContain('Organiza tu entrenamiento');
    expect(hero.textContent).toContain('Aún no tienes rutinas');
    expect(hero.textContent).toContain('Crea tu primera rutina y empieza a organizar tus entrenamientos.');
    expect(hero.textContent).toContain('Crea tu primera rutina');
    expect(hero.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/mascot/mascot-thumbs-up.png',
    );

    const cta = hero.querySelector('app-button') as HTMLElement;
    expect(cta).not.toBeNull();
    expect(cta.textContent).toContain('Crea tu primera rutina');

    expect(fixture.nativeElement.querySelector('app-empty-state')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-input')).toBeNull();
    expect(fixture.nativeElement.querySelector('.list-routines__fab')).toBeNull();
  });

  it('renderiza las tarjetas y el FAB cuando hay rutinas', () => {
    expectRequest().flush(
      paged([
        makeRoutine({
          id: 'r1',
          name: 'Empuje',
          frequencyType: 1,
          daysOfWeek: 'Tuesday,Friday',
        }),
      ]),
    );
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll(
      'app-routine-card',
    ) as NodeListOf<HTMLElement>;
    expect(cards.length).toBe(1);
    expect(cards[0].textContent).toContain('Empuje');
    expect(cards[0].textContent).toContain('Martes');
    expect(cards[0].textContent).toContain('Viernes');
    expect(fixture.nativeElement.querySelector('app-input')).not.toBeNull();

    const fab = fixture.nativeElement.querySelector('.list-routines__fab') as HTMLAnchorElement;
    expect(fab).not.toBeNull();
    expect(fab.getAttribute('href')).toBe('/routines/new');
    expect(fab.getAttribute('aria-label')).toBe('Crear rutina');
  });

  it('aplica debounce de búsqueda, reinicia a página 1 y muestra sin resultados', fakeAsync(() => {
    expectRequest().flush(paged([makeRoutine()]));
    fixture.detectChanges();

    component.onSearchInput('emp');
    tick(299);
    http.expectNone((request) => request.url === `${baseUrl}/routines`);
    tick(1);

    const request = expectRequest('emp', 1);
    request.flush(paged([]));
    fixture.detectChanges();

    expect(component.searchTerm).toBe('emp');
    expect(component.showEmpty).toBeFalse();
    expect(component.showNoResults).toBeTrue();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No encontramos rutinas');
    tick();
  }));

  it('limpia el filtro y vuelve a solicitar sin name', fakeAsync(() => {
    expectRequest().flush(paged([makeRoutine()]));
    fixture.detectChanges();

    component.onSearchInput('emp');
    tick(300);
    expectRequest('emp', 1).flush(paged([]));
    fixture.detectChanges();

    const clear = fixture.nativeElement.querySelector(
      'app-empty-state app-button button',
    ) as HTMLButtonElement;
    clear.click();

    expectRequest().flush(paged([makeRoutine()]));
    fixture.detectChanges();

    expect(component.searchTerm).toBe('');
    expect(component.items.length).toBe(1);
    tick(300);
    http.expectNone((request) => request.url === `${baseUrl}/routines`);
    tick();
  }));

  it('carga la siguiente página sin duplicar items y se detiene al final', () => {
    expectRequest().flush(paged([makeRoutine({ id: 'a' })], 1, 2));
    fixture.detectChanges();

    component.loadNextPage();
    expectRequest(undefined, 2).flush(
      paged([makeRoutine({ id: 'a' }), makeRoutine({ id: 'b' })], 2, 2),
    );
    fixture.detectChanges();

    expect(component.items.map((item) => item.id)).toEqual(['a', 'b']);
    expect(component.page).toBe(2);

    component.loadNextPage();
    http.expectNone((request) => request.url === `${baseUrl}/routines`);
  });

  it('un error de carga inicial no muestra empty state ni FAB', () => {
    expectRequest().flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.error).toBeTrue();
    expect(component.showEmpty).toBeFalse();
    expect(fixture.nativeElement.querySelector('app-empty-state')).toBeNull();
    expect(fixture.nativeElement.querySelector('.list-routines__fab')).toBeNull();
  });

  it('un fallo al paginar conserva los items y no reintenta automáticamente', () => {
    expectRequest().flush(paged([makeRoutine({ id: 'a' })], 1, 2));
    fixture.detectChanges();

    component.loadNextPage();
    expectRequest(undefined, 2).flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.items.map((item) => item.id)).toEqual(['a']);
    expect(component.loadingMore).toBeFalse();

    component.loadNextPage();
    http.expectNone((request) => request.url === `${baseUrl}/routines`);
  });

  it('solo mantiene una acción abierta a la vez', () => {
    expectRequest().flush(paged([]));
    fixture.detectChanges();

    component.onOpenActionChange('b', 'edit');
    expect(component.openActionFor('b')).toBe('edit');

    component.onOpenActionChange('a', 'delete');
    expect(component.openActionFor('b')).toBeNull();
    expect(component.openActionFor('a')).toBe('delete');

    component.onOpenActionChange('a', null);
    expect(component.openActionFor('a')).toBeNull();
  });

  it('navega al paso 1 de edición con la rutina en el estado', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje', description: 'Bloque de fuerza' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onOpenActionChange('r1', 'edit');
    component.onEdit(routine);

    expect(component.openState).toBeNull();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/routines', 'edit', 'r1'], {
      state: { routine },
    });
  });

  // ---------------------------------------------------------------------------
  // ANG-014 — Eliminar rutina
  // ---------------------------------------------------------------------------

  function deleteRequest(routineId: string): TestRequest {
    return http.expectOne(
      (request) => request.method === 'DELETE' && request.url === `${baseUrl}/routines/${routineId}`,
    );
  }

  function flushDelete(routineId: string): void {
    deleteRequest(routineId).flush({
      success: true,
      message: 'Rutina desactivada correctamente',
      data: routineId,
    });
  }

  function modalElement(): HTMLElement | null {
    return fixture.nativeElement.querySelector(
      '.app-modal__dialog[role="alertdialog"]',
    ) as HTMLElement | null;
  }

  function modalButton(label: string): HTMLButtonElement {
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('app-modal button'),
    ) as HTMLButtonElement[];
    const button = buttons.find((item) => item.textContent?.trim() === label);
    if (!button) {
      throw new Error(`No se encontró el botón «${label}» del modal`);
    }
    return button;
  }

  it('abre el modal con el nombre exacto, accesible y sin ejecutar DELETE', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    tick();

    http.expectNone((request) => request.method === 'DELETE');
    expect(component.deleting).toBeFalse();

    const modal = modalElement();
    expect(modal).not.toBeNull();
    expect(modal?.getAttribute('aria-modal')).toBe('true');
    expect(modal?.getAttribute('aria-describedby')).toBe(component.deleteDescriptionId);
    expect(modal?.textContent).toContain('Eliminar rutina');
    expect(modal?.textContent).toContain('«Empuje»');
    expect(modal?.textContent).toContain('no podrás volver a usar ese nombre');
    expect(modal?.textContent).toContain('no se puede deshacer');
    expect(document.activeElement).toBe(modal);
  }));

  it('Cancelar no llama al backend, no cambia la lista y devuelve el foco al play', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    tick();

    modalButton('Cancelar').click();
    fixture.detectChanges();
    tick();

    http.expectNone((request) => request.method === 'DELETE');
    expect(component.routineToDelete).toBeNull();
    expect(component.items.map((item) => item.id)).toEqual(['r1']);
    expect(component.totalCount).toBe(1);
    expect(modalElement()).toBeNull();

    const play = fixture.nativeElement.querySelector('.routine-card__play') as HTMLButtonElement;
    expect(document.activeElement).toBe(play);
  }));

  it('Escape/overlay cierran el modal sin petición ni cambios', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    tick();

    component.onDeleteModalClosed();
    fixture.detectChanges();
    tick();

    http.expectNone((request) => request.method === 'DELETE');
    expect(component.routineToDelete).toBeNull();
    expect(component.items.length).toBe(1);
    expect(component.totalCount).toBe(1);
    expect(modalElement()).toBeNull();
  }));

  it('confirma una sola vez, retira la tarjeta, ajusta contadores y muestra el éxito', fakeAsync(() => {
    const first = makeRoutine({ id: 'r1', name: 'Empuje' });
    const second = makeRoutine({ id: 'r2', name: 'Tirón' });
    expectRequest().flush(paged([first, second], 1, 1));
    fixture.detectChanges();

    component.onDelete(first);
    fixture.detectChanges();
    tick();

    component.confirmDelete();
    component.confirmDelete();
    fixture.detectChanges();

    expect(component.deleting).toBeTrue();
    const section = fixture.nativeElement.querySelector('.list-routines') as HTMLElement;
    expect(section.getAttribute('aria-busy')).toBe('true');
    expect(modalButton('Cancelar').disabled).toBeTrue();
    expect(modalButton('Eliminar').disabled).toBeTrue();
    expect(modalButton('Eliminar').getAttribute('aria-busy')).toBe('true');

    flushDelete('r1');
    fixture.detectChanges();

    http.expectNone((request) => request.method === 'DELETE');
    expect(component.deleting).toBeFalse();
    expect(component.routineToDelete).toBeNull();
    expect(component.items.map((item) => item.id)).toEqual(['r2']);
    expect(component.totalCount).toBe(1);
    expect(component.totalPages).toBe(1);
    expect(section.getAttribute('aria-busy')).toBeNull();
    expect(modalElement()).toBeNull();
    expect(alertService.showSuccess).toHaveBeenCalledOnceWith(
      '«Empuje» ya no aparece en tu listado.',
      'Rutina eliminada',
    );

    tick();

    const remainingPlay = fixture.nativeElement.querySelector(
      '.routine-card__play',
    ) as HTMLButtonElement;
    expect(document.activeElement).toBe(remainingPlay);
  }));

  it('al eliminar la última rutina sin búsqueda muestra el empty hero y oculta FAB/buscador', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    component.confirmDelete();
    flushDelete('r1');
    fixture.detectChanges();

    expect(component.totalCount).toBe(0);
    expect(component.showEmpty).toBeTrue();
    expect(component.showFab).toBeFalse();
    expect(component.showSearch).toBeFalse();
    expect(fixture.nativeElement.querySelector('.list-routines__hero')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-input')).toBeNull();
    expect(fixture.nativeElement.querySelector('.list-routines__fab')).toBeNull();
    http.expectNone((request) => request.method === 'GET');

    tick();
    const cta = fixture.nativeElement.querySelector(
      '.list-routines__hero app-button button',
    ) as HTMLButtonElement;
    expect(document.activeElement).toBe(cta);
  }));

  it('si la página visible queda vacía con totalCount > 0 recarga la primera página', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine], 1, 2));
    component.totalCount = 2;
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    component.confirmDelete();
    flushDelete('r1');
    fixture.detectChanges();

    expect(component.items.length).toBe(0);

    const reload = expectRequest(undefined, 1);
    reload.flush(paged([makeRoutine({ id: 'r2', name: 'Tirón' })], 1, 1));
    fixture.detectChanges();

    expect(component.items.map((item) => item.id)).toEqual(['r2']);
    expect(component.showEmpty).toBeFalse();
    expect(component.totalCount).toBe(1);
    tick();
  }));

  it('si la búsqueda queda sin resultados muestra el estado con limpiar, no el empty hero', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.searchValue = 'emp';
    component.searchTerm = 'emp';
    component.onDelete(routine);
    fixture.detectChanges();
    component.confirmDelete();
    flushDelete('r1');
    fixture.detectChanges();

    expect(component.showNoResults).toBeTrue();
    expect(component.showEmpty).toBeFalse();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No encontramos rutinas');
    http.expectNone((request) => request.method === 'GET');
    tick();
  }));

  it('un error 500 conserva la tarjeta, cierra el modal y no muestra éxito', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    component.confirmDelete();
    deleteRequest('r1').flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    tick();

    expect(component.deleting).toBeFalse();
    expect(component.routineToDelete).toBeNull();
    expect(component.items.map((item) => item.id)).toEqual(['r1']);
    expect(component.totalCount).toBe(1);
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(modalElement()).toBeNull();

    const play = fixture.nativeElement.querySelector('.routine-card__play') as HTMLButtonElement;
    expect(document.activeElement).toBe(play);
  }));

  it('un error 401 conserva la tarjeta y limpia deleting', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    component.confirmDelete();
    deleteRequest('r1').flush('', { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(component.deleting).toBeFalse();
    expect(component.items.map((item) => item.id)).toEqual(['r1']);
    expect(alertService.showSuccess).not.toHaveBeenCalled();
  });

  it('un error 404 no retira la tarjeta y refresca la primera página (D4c)', fakeAsync(() => {
    const first = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([first]));
    fixture.detectChanges();

    component.searchValue = 'emp';
    component.searchTerm = 'emp';
    component.onDelete(first);
    fixture.detectChanges();
    component.confirmDelete();

    deleteRequest('r1').flush(
      { success: false, message: 'Rutina no encontrada' },
      { status: 404, statusText: 'Not Found' },
    );
    fixture.detectChanges();

    expect(component.routineToDelete).toBeNull();
    expect(component.deleting).toBeFalse();

    // D4c: se solicita de nuevo la primera página con el filtro vigente.
    expectRequest('emp', 1).flush(
      paged([makeRoutine({ id: 'r1', name: 'Empuje' })]),
    );
    fixture.detectChanges();
    tick();

    expect(component.items.map((item) => item.id)).toEqual(['r1']);
    expect(component.deleting).toBeFalse();
  }));

  it('difiere la búsqueda mientras el modal está abierto y la aplica al cerrar', fakeAsync(() => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onDelete(routine);
    fixture.detectChanges();
    tick();

    component.onSearchInput('tir');
    tick(300);
    http.expectNone((request) => request.method === 'GET');

    component.cancelDelete();
    fixture.detectChanges();

    expectRequest('tir', 1).flush(paged([]));
    fixture.detectChanges();

    expect(component.searchTerm).toBe('tir');
    expect(component.showNoResults).toBeTrue();
    tick();
  }));

  it('cancela la carga incremental en vuelo al abrir la confirmación', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine], 1, 2));
    fixture.detectChanges();

    component.loadNextPage();
    expectRequest(undefined, 2);

    component.onDelete(routine);
    expect(component.loadingMore).toBeFalse();
    expect(component.routineToDelete?.id).toBe('r1');
    expect(component.items.map((item) => item.id)).toEqual(['r1']);
  });

  it('no abre la confirmación durante la carga inicial ni paginar mientras deleting', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });

    component.onDelete(routine);
    expect(component.routineToDelete).toBeNull();

    expectRequest().flush(paged([routine], 1, 2));
    fixture.detectChanges();

    component.deleting = true;
    component.loadNextPage();
    http.expectNone((request) => request.method === 'GET');
    component.deleting = false;
  });

  // ---------------------------------------------------------------------------
  // ANG-015 — Iniciar entrenamiento
  // ---------------------------------------------------------------------------

  const workoutId = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

  function startRequest(): TestRequest {
    return http.expectOne(
      (request) => request.method === 'POST' && request.url === `${baseUrl}/workouts`,
    );
  }

  function plays(): HTMLButtonElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '.routine-card__play:not(.routine-card__play--continue)',
      ),
    ) as HTMLButtonElement[];
  }

  function continueButtons(): HTMLButtonElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('.routine-card__play--continue'),
    ) as HTMLButtonElement[];
  }

  it('inicia con una sola POST, bloquea los play y navega solo tras el 200', () => {
    const first = makeRoutine({ id: 'r1', name: 'Empuje' });
    const second = makeRoutine({ id: 'r2', name: 'Tirón' });
    expectRequest().flush(paged([first, second]));
    fixture.detectChanges();

    plays()[0].click();
    fixture.detectChanges();

    expect(component.startingRoutineId).toBe('r1');
    expect(plays()[0].disabled).toBeTrue();
    expect(plays()[0].getAttribute('aria-busy')).toBe('true');
    expect(plays()[1].disabled).toBeTrue();
    expect(plays()[1].getAttribute('aria-busy')).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();

    const request = startRequest();
    expect(request.request.body).toEqual({ routineId: 'r1' });

    request.flush({
      success: true,
      message: 'Entrenamiento iniciado correctamente',
      data: workoutId,
    });
    fixture.detectChanges();

    expect(component.startingRoutineId).toBeNull();
    expect(activeService.setActiveFromStart).toHaveBeenCalledOnceWith(
      workoutId,
      'r1',
      'Empuje',
    );
    expect(router.navigate).toHaveBeenCalledOnceWith(['/workouts', workoutId], {
      queryParams: { routineId: 'r1' },
      state: { routineName: 'Empuje' },
    });
  });

  it('un doble clic en el play genera una sola petición', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onStart(routine);
    component.onStart(routine);

    const request = startRequest();
    expect(request.request.body).toEqual({ routineId: 'r1' });
    request.flush({ success: true, message: 'ok', data: workoutId });

    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('ignora el inicio mientras carga, con modal abierto o con otro inicio en vuelo', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });

    component.onStart(routine);
    http.expectNone((request) => request.method === 'POST');

    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.routineToDelete = routine;
    component.onStart(routine);
    http.expectNone((request) => request.method === 'POST');
    expect(component.startingRoutineId).toBeNull();

    component.routineToDelete = null;
    component.onStart(routine);
    component.onStart(routine);
    // Solo existe la petición del primer inicio; la segunda se ignora.
    startRequest().flush({ success: true, message: 'ok', data: workoutId });
  });

  it('un 400 de validación se muestra inline, sin navegar y sin modal', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onStart(routine);
    startRequest().flush(
      {
        success: false,
        message: 'Errores de validación',
        errors: ['El id de la rutina es obligatorio'],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    fixture.detectChanges();

    expect(component.startingRoutineId).toBeNull();
    expect(component.startError).toBe('El id de la rutina es obligatorio');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(alertService.showBusiness).not.toHaveBeenCalled();

    const alert = fixture.nativeElement.querySelector(
      '.list-routines__start-error',
    ) as HTMLElement;
    expect(alert).not.toBeNull();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(plays()[0].disabled).toBeFalse();
  });

  it('un 409 de negocio se muestra con showBusiness, refresca el activo y no navega', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onStart(routine);
    startRequest().flush(
      { success: false, message: 'Ya hay un entrenamiento en curso' },
      { status: 409, statusText: 'Conflict' },
    );

    expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
    expect(
      (alertService.showBusiness as jasmine.Spy).calls.mostRecent().args[0],
    ).toEqual(jasmine.objectContaining({ message: 'Ya hay un entrenamiento en curso' }));
    expect(activeService.refresh).toHaveBeenCalledTimes(1);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.startError).toBe('');
  });

  describe('con entrenamiento activo (D13/D16)', () => {
    const activeWorkout = (
      overrides: Partial<ActiveWorkout> = {},
    ): ActiveWorkout => ({
      workoutId: 'w-active',
      routineId: 'r1',
      routineName: 'Empuje',
      startedAt: '2026-11-12T10:00:00.000Z',
      ...overrides,
    });

    it('bloquea el play de las demás y convierte el botón activo en Continuar', () => {
      const first = makeRoutine({ id: 'r1', name: 'Empuje' });
      const second = makeRoutine({ id: 'r2', name: 'Tirón' });
      expectRequest().flush(paged([first, second]));
      activeSubject.next(activeWorkout());
      fixture.detectChanges();

      expect(plays().length).toBe(1);
      expect(plays()[0].disabled).toBeTrue();
      expect(continueButtons().length).toBe(1);
      expect(continueButtons()[0].getAttribute('aria-label')).toBe(
        'Continuar entrenamiento con Empuje',
      );

      const activeCard = fixture.nativeElement.querySelector(
        'app-routine-card .routine-card--active',
      ) as HTMLElement;
      expect(activeCard.textContent).toContain('Empuje');
      // La tarjeta activa usa un único botón: no hay play separado.
      expect(activeCard.querySelectorAll('.routine-card__play').length).toBe(1);
      expect(
        activeCard.querySelector(
          '.routine-card__head > .routine-card__play--continue',
        ),
      ).toBe(continueButtons()[0]);
    });

    it('el botón Continuar navega con el workoutId y routineId activos', () => {
      const first = makeRoutine({ id: 'r1', name: 'Empuje' });
      expectRequest().flush(paged([first]));
      activeSubject.next(activeWorkout());
      fixture.detectChanges();

      continueButtons()[0].click();

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workouts', 'w-active'], {
        queryParams: { routineId: 'r1' },
        state: { routineName: 'Empuje' },
      });
    });

    it('si falta routineId usa la tarjeta identificada por nombre exacto', () => {
      const first = makeRoutine({ id: 'r1', name: 'empuje' });
      expectRequest().flush(paged([first]));
      activeSubject.next(activeWorkout({ routineId: null, routineName: 'Empuje' }));
      fixture.detectChanges();

      expect(continueButtons().length).toBe(1);
      continueButtons()[0].click();

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workouts', 'w-active'], {
        queryParams: { routineId: 'r1' },
        state: { routineName: 'Empuje' },
      });
    });

    it('no envía POST al pulsar el play de otra rutina ni al reintentar', () => {
      const first = makeRoutine({ id: 'r1', name: 'Empuje' });
      const second = makeRoutine({ id: 'r2', name: 'Tirón' });
      expectRequest().flush(paged([first, second]));
      activeSubject.next(activeWorkout());
      fixture.detectChanges();

      plays()[0].click();
      component.onStart(second);
      http.expectNone((request) => request.method === 'POST');
      expect(component.startingRoutineId).toBeNull();
    });

    it('muestra un aviso discreto si la rutina activa no está en la página', () => {
      const second = makeRoutine({ id: 'r2', name: 'Tirón' });
      expectRequest().flush(paged([second]));
      activeSubject.next(activeWorkout());
      fixture.detectChanges();

      const notice = fixture.nativeElement.querySelector(
        '.list-routines__active-notice',
      ) as HTMLElement;
      expect(notice).not.toBeNull();
      expect(notice.getAttribute('role')).toBe('status');
      expect(notice.textContent).toContain('entrenamiento en curso');
    });

    it('no duplica el aviso si la rutina activa está visible', () => {
      const first = makeRoutine({ id: 'r1', name: 'Empuje' });
      expectRequest().flush(paged([first]));
      activeSubject.next(activeWorkout());
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.list-routines__active-notice')).toBeNull();
    });

    it('onContinue sin activo no navega', () => {
      expectRequest().flush(paged([]));
      fixture.detectChanges();

      component.onContinue(makeRoutine({ id: 'r1', name: 'Empuje' }));

      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  it('un 400 de negocio sobre Result se muestra con showBusiness', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onStart(routine);
    startRequest().flush(
      { success: false, message: 'No se pudo iniciar el entrenamiento' },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
    expect(component.startError).toBe('');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  const globalErrorCases: readonly { status: number; label: string }[] = [
    { status: 401, label: '401' },
    { status: 404, label: '404' },
    { status: 500, label: '500' },
  ];

  for (const { status, label } of globalErrorCases) {
    it(`un ${label} del inicio deja la tarjeta, no navega y limpia starting`, () => {
      const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
      expectRequest().flush(paged([routine]));
      fixture.detectChanges();

      component.onStart(routine);
      startRequest().flush(
        { success: false, message: `Error ${label}` },
        { status, statusText: `Status ${label}` },
      );
      fixture.detectChanges();

      expect(component.startingRoutineId).toBeNull();
      expect(component.startError).toBe('');
      expect(alertService.showBusiness).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(component.items.map((item) => item.id)).toEqual(['r1']);
    });
  }

  it('un fallo de red del inicio no navega y permite reintentar', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onStart(routine);
    startRequest().error(new ProgressEvent('error'), {
      status: 0,
      statusText: 'Unknown Error',
    });
    fixture.detectChanges();

    expect(component.startingRoutineId).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(plays()[0].disabled).toBeFalse();

    component.onStart(routine);
    startRequest().flush({ success: true, message: 'ok', data: workoutId });
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('limpia startError al reintentar el inicio', () => {
    const routine = makeRoutine({ id: 'r1', name: 'Empuje' });
    expectRequest().flush(paged([routine]));
    fixture.detectChanges();

    component.onStart(routine);
    startRequest().flush(
      { success: false, message: 'Errores de validación', errors: ['Inválido'] },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(component.startError).toBe('Inválido');

    component.onStart(routine);
    expect(component.startError).toBe('');
    startRequest().flush({ success: true, message: 'ok', data: workoutId });
  });
});
