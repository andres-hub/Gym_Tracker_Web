import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpContext } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import { Subject, of, throwError } from 'rxjs';

import { SKIP_GLOBAL_LOADING } from '../../../../core/interceptors/loading-context';
import { Exercise } from '../../../../core/models/exercise.model';
import { Muscle } from '../../../../core/models/muscle.model';
import { PagedResult } from '../../../../core/models/paged-result.model';
import { ExerciseService } from '../../../../core/services/exercise.service';
import { MuscleService } from '../../../../core/services/muscle.service';
import { ScrollableRegionDirective } from '../../../../shared/directives/scrollable-region.directive';
import { ExercisePickerComponent } from './exercise-picker.component';

function makeExercise(id: string, name = 'Press de banca'): Exercise {
  return {
    id,
    slug: 'press-banca',
    name,
    description: '',
    primaryMuscleId: 'm1',
    primaryMuscleSlug: 'pecho',
    primaryMuscleName: 'Pecho',
    difficulty: 2,
    equipments: [
      {
        equipmentId: 'eq1',
        slug: 'barra',
        name: 'Barra',
        isOptional: false,
        note: null,
        isActive: true,
      },
    ],
    muscles: [],
  };
}

function paged(
  items: readonly Exercise[],
  page = 1,
  totalPages = 1,
): PagedResult<Exercise> {
  return { items: [...items], page, pageSize: 20, totalCount: items.length, totalPages };
}

function muscle(id: string, name: string, slug = name.toLowerCase()): Muscle {
  return { id, slug, name, isActive: true };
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

describe('ExercisePickerComponent', () => {
  let fixture: ComponentFixture<ExercisePickerComponent>;
  let component: ExercisePickerComponent;
  let exerciseService: jasmine.SpyObj<ExerciseService>;
  let muscleService: jasmine.SpyObj<MuscleService>;

  beforeEach(async () => {
    exerciseService = jasmine.createSpyObj<ExerciseService>('ExerciseService', ['getExercises']);
    exerciseService.getExercises.and.returnValue(of(paged([makeExercise('e1')])));

    muscleService = jasmine.createSpyObj<MuscleService>('MuscleService', [
      'getMuscles',
      'getAllActiveMuscles',
    ]);
    muscleService.getAllActiveMuscles.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [ExercisePickerComponent],
      providers: [
        { provide: ExerciseService, useValue: exerciseService },
        { provide: MuscleService, useValue: muscleService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ExercisePickerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function items(): NodeListOf<HTMLButtonElement> {
    return host().querySelectorAll('.exercise-picker__item');
  }

  function zones(): SVGGElement[] {
    return Array.from(host().querySelectorAll<SVGGElement>('.muscle-map__zone'));
  }

  function changeButton(): HTMLButtonElement | null {
    return host().querySelector<HTMLButtonElement>('.exercise-picker__change');
  }

  function closeButton(): HTMLButtonElement | null {
    return host().querySelector<HTMLButtonElement>('.exercise-picker__close');
  }

  function renderMuscles(muscles: readonly Muscle[]): void {
    muscleService.getAllActiveMuscles.and.returnValue(of([...muscles]));
    component.retryMuscles();
    fixture.detectChanges();
  }

  function selectZone(index = 0): void {
    zones()[index].dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
  }

  function openMuscles(): void {
    component.openMuscles();
    fixture.detectChanges();
  }

  it('abre siempre en «Elegir músculo», sin lista, buscador, chips ni Volver', () => {
    renderMuscles([muscle('m1', 'Pecho')]);

    expect(component.mode).toBe('muscles');
    expect(host().querySelector('.muscle-select__title')?.textContent).toContain(
      'Elegir músculo',
    );
    expect(host().querySelector('.exercise-picker__list')).toBeNull();
    expect(host().querySelector('.exercise-picker__search')).toBeNull();
    expect(host().querySelector('app-muscle-filter')).toBeNull();
    expect(host().querySelector('.muscle-filter__chip')).toBeNull();
    expect(host().querySelector('.exercise-picker__back')).toBeNull();
    expect(host().querySelector('app-muscle-map')).not.toBeNull();
    expect(exerciseService.getExercises).not.toHaveBeenCalled();
  });

  it('cada zona es un botón enfocable con nombre accesible', () => {
    renderMuscles([muscle('m1', 'Pecho')]);

    const zone = zones()[0];
    expect(zone.getAttribute('role')).toBe('button');
    expect(zone.getAttribute('tabindex')).toBe('0');
    expect(zone.getAttribute('aria-label')).toBe('Pecho');
    expect(zone.hasAttribute('aria-describedby')).toBeFalse();
  });

  it('muestra tooltip con el nombre al hover y al foco, y lo oculta al salir', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    const zone = zones()[0];

    zone.dispatchEvent(new MouseEvent('mouseenter', { clientX: 120, clientY: 120 }));
    fixture.detectChanges();

    let tooltip = host().querySelector('.muscle-map__tooltip');
    expect(tooltip?.getAttribute('role')).toBe('tooltip');
    expect(tooltip?.textContent).toContain('Pecho');
    expect(component.previewMuscleId).toBe('m1');

    zone.dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();
    expect(host().querySelector('.muscle-map__tooltip')).toBeNull();

    zone.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    tooltip = host().querySelector('.muscle-map__tooltip');
    expect(tooltip?.textContent).toContain('Pecho');
    expect(zone.getAttribute('aria-describedby')).toBe(tooltip?.getAttribute('id') ?? null);

    zone.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(host().querySelector('.muscle-map__tooltip')).toBeNull();
  });

  it('la selección por clic aplica muscleId y muestra la lista filtrada', () => {
    renderMuscles([muscle('m1', 'Pecho')]);

    selectZone();

    expect(component.mode).toBe('list');
    expect(component.pinnedMuscleId).toBe('m1');
    expect(exerciseService.getExercises).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, name: '', muscleId: 'm1' },
      jasmine.anything(),
    );
    expect(items().length).toBe(1);
  });

  it('la selección con Enter y con Espacio funciona sin ratón', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    zones()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(component.mode).toBe('list');

    openMuscles();
    zones()[0].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    fixture.detectChanges();
    expect(component.mode).toBe('list');
  });

  it('en táctil, el primer toque no filtra y el segundo selecciona', () => {
    setCoarsePointer(true);
    renderMuscles([muscle('m1', 'Pecho')]);

    zones()[0].dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 100 }));
    fixture.detectChanges();

    expect(component.mode).toBe('muscles');
    expect(component.pinnedMuscleId).toBeNull();
    expect(component.previewMuscleId).toBe('m1');
    expect(exerciseService.getExercises).not.toHaveBeenCalled();
    expect(host().querySelector('.muscle-map__tooltip-hint')?.textContent).toContain(
      'Toca de nuevo para elegir',
    );

    zones()[0].dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 100 }));
    fixture.detectChanges();

    expect(component.mode).toBe('list');
    expect(component.pinnedMuscleId).toBe('m1');
    expect(exerciseService.getExercises).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, name: '', muscleId: 'm1' },
      jasmine.anything(),
    );
  });

  it('al cambiar, el foco va a la X y ninguna zona queda enfocada', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    openMuscles();

    expect(document.activeElement).toBe(closeButton());
    expect(host().querySelector('.muscle-map__zone--focused')).toBeNull();
    expect(component.changing).toBeTrue();
  });

  it('la lista muestra el chip del músculo y «Cambiar músculo», sin chips ni mapa', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();

    expect(host().querySelector('.muscle-summary__chip')?.textContent).toContain('Pecho');
    expect(changeButton()?.textContent).toContain('Cambiar músculo');
    const changeIcon = changeButton()?.querySelector('svg');
    expect(changeIcon?.getAttribute('width')).toBe('18');
    expect(changeIcon?.getAttribute('height')).toBe('18');
    expect(changeIcon?.getAttribute('aria-hidden')).toBe('true');
    expect(changeIcon?.getAttribute('focusable')).toBe('false');
    expect(changeIcon?.hasAttribute('tabindex')).toBeFalse();
    const changeStyle = getComputedStyle(changeButton() as HTMLElement);
    expect(['inline-flex', 'flex']).toContain(changeStyle.display);
    expect(changeStyle.alignItems).toBe('center');
    expect(changeStyle.minHeight).toBe('44px');
    expect(host().querySelector('app-muscle-filter')).toBeNull();
    expect(host().querySelector('.muscle-filter__chip')).toBeNull();
    expect(host().querySelector('app-muscle-map')).toBeNull();
    expect(host().querySelector('.exercise-picker__search input')).not.toBeNull();
  });

  it('«Cambiar músculo» abre la selección y Esc con músculo vuelve a la lista sin peticiones', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    exerciseService.getExercises.calls.reset();

    changeButton()?.click();
    fixture.detectChanges();
    expect(component.mode).toBe('muscles');
    expect(component.changing).toBeTrue();
    expect(host().querySelector('.exercise-picker__back')).toBeNull();

    host().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(component.mode).toBe('list');
    expect(component.changing).toBeFalse();
    expect(component.pinnedMuscleId).toBe('m1');
    expect(exerciseService.getExercises).not.toHaveBeenCalled();
  });

  it('al cambiar de músculo no queda ninguna zona preseleccionada y se conserva el filtro', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    exerciseService.getExercises.calls.reset();

    changeButton()?.click();
    fixture.detectChanges();

    expect(component.pinnedMuscleId).toBe('m1');
    expect(component.changing).toBeTrue();
    expect(zones().length).toBeGreaterThan(0);
    expect(zones().every((zone) => zone.getAttribute('aria-pressed') === 'false')).toBeTrue();
    expect(host().querySelectorAll('.muscle-map__zone--pinned').length).toBe(0);

    host().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(component.mode).toBe('list');
    expect(component.pinnedMuscleId).toBe('m1');
    expect(exerciseService.getExercises).not.toHaveBeenCalled();
  });

  it('al elegir Espalda actualiza la lista y el resumen al nuevo muscleId', () => {
    renderMuscles([muscle('m1', 'Pecho', 'pecho'), muscle('m2', 'Espalda', 'espalda')]);
    selectZone(0);
    changeButton()?.click();
    fixture.detectChanges();

    // La vista de cambio arranca limpia; hace falta girar para ver Espalda.
    expect(component.pinnedMuscleId).toBe('m1');
    expect(host().querySelectorAll('.muscle-map__zone--pinned').length).toBe(0);
    const flip = host().querySelector<HTMLButtonElement>('app-muscle-map app-button button');
    flip?.click();
    fixture.detectChanges();

    expect(zones()[0].getAttribute('aria-pressed')).toBe('false');
    zones()[0].dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();

    expect(component.pinnedMuscleId).toBe('m2');
    expect(component.mode).toBe('list');
    expect(host().querySelector('.muscle-summary__chip')?.textContent).toContain('Espalda');
    expect(exerciseService.getExercises.calls.mostRecent().args[0]).toEqual({
      page: 1,
      pageSize: 20,
      name: '',
      muscleId: 'm2',
    });
  });

  it('la X cierra el panel en la apertura inicial', () => {
    let cancelled = false;
    component.cancelled.subscribe(() => (cancelled = true));
    renderMuscles([muscle('m1', 'Pecho')]);

    (host().querySelector('.exercise-picker__close') as HTMLButtonElement).click();

    expect(cancelled).toBeTrue();
  });

  it('Esc en la apertura inicial cierra el panel', () => {
    let cancelled = false;
    component.cancelled.subscribe(() => (cancelled = true));
    renderMuscles([muscle('m1', 'Pecho')]);

    host().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(cancelled).toBeTrue();
    expect(component.mode).toBe('muscles');
  });

  it('«Limpiar» quita el nombre y vuelve a la selección sin lista', fakeAsync(() => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    component.onName('press');
    tick(300);
    fixture.detectChanges();
    exerciseService.getExercises.calls.reset();

    host().querySelector<HTMLButtonElement>('.exercise-picker__clear')?.click();
    fixture.detectChanges();

    expect(component.mode).toBe('muscles');
    expect(component.nameValue).toBe('');
    expect(host().querySelector('.exercise-picker__list')).toBeNull();
    expect(host().querySelector('app-muscle-filter')).toBeNull();
    expect(exerciseService.getExercises).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, name: '', muscleId: 'm1' },
      jasmine.anything(),
    );

    host().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(component.mode).toBe('list');
    tick(300);
  }));

  it('carga el catálogo y emite el ejercicio seleccionado', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    const emitted: Exercise[] = [];
    component.selected.subscribe((exercise) => emitted.push(exercise));

    expect(items().length).toBe(1);
    expect(items()[0].textContent).toContain('Press de banca');
    items()[0].click();

    expect(emitted.length).toBe(1);
    expect(emitted[0].id).toBe('e1');
  });

  it('muestra el músculo principal y el equipamiento', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();

    const meta = host().querySelector('.exercise-picker__meta');
    expect(meta?.textContent).toContain('Pecho');
    expect(meta?.textContent).toContain('Barra');
  });

  it('aplica debounce a la búsqueda por nombre con el músculo fijado', fakeAsync(() => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    exerciseService.getExercises.calls.reset();

    component.onName(' press ');
    tick(299);
    expect(exerciseService.getExercises).not.toHaveBeenCalled();

    tick(1);
    expect(exerciseService.getExercises).toHaveBeenCalledOnceWith(
      { page: 1, pageSize: 20, name: 'press', muscleId: 'm1' },
      jasmine.anything(),
    );
  }));

  it('carga más páginas sin duplicar items y conserva el músculo', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    component.totalPages = 2;
    exerciseService.getExercises.calls.reset();
    exerciseService.getExercises.and.returnValue(
      of(paged([makeExercise('e2'), makeExercise('e3')], 2, 2)),
    );

    component.loadMore();

    expect(exerciseService.getExercises).toHaveBeenCalledWith(
      { page: 2, pageSize: 20, name: '', muscleId: 'm1' },
      jasmine.anything(),
    );
    expect(component.items.map((item) => item.id)).toEqual(['e1', 'e2', 'e3']);
    expect(component.page).toBe(2);
  });

  it('muestra el estado sin resultados y ofrece cambiar de músculo', () => {
    exerciseService.getExercises.and.returnValue(of(paged([])));
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();

    expect(host().textContent).toContain('No encontramos ejercicios');
    expect(
      Array.from(
        host().querySelectorAll<HTMLButtonElement>('.exercise-picker__results button'),
      ).some((button) => button.textContent?.trim() === 'Cambiar músculo'),
    ).toBeTrue();
  });

  it('mantiene el estado de error de ejercicios con el músculo fijado', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    exerciseService.getExercises.and.returnValue(
      throwError(() => new Error('exercises failed')),
    );
    selectZone();

    const retryButton = Array.from(
      host().querySelectorAll<HTMLButtonElement>('.exercise-picker__results button'),
    ).find((button) => button.textContent?.trim() === 'Reintentar');
    expect(retryButton).not.toBeUndefined();

    exerciseService.getExercises.and.returnValue(of(paged([makeExercise('e1')])));
    retryButton?.click();
    fixture.detectChanges();

    expect(items().length).toBe(1);
    expect(exerciseService.getExercises.calls.mostRecent().args[0]).toEqual({
      page: 1,
      pageSize: 20,
      name: '',
      muscleId: 'm1',
    });
  });

  it('expone la lista con nombre accesible, sin role de región y conservando items (ANG-033)', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    const list = host().querySelector('.exercise-picker__list') as HTMLElement;

    expect(list.tagName).toBe('UL');
    expect(list.getAttribute('aria-label')).toBe('Resultados del catálogo de ejercicios');
    expect(list.hasAttribute('role')).toBeFalse();
    expect(list.querySelectorAll('li').length).toBe(1);
  });

  it('añade `tabindex` a la lista solo cuando desborda de verdad (ANG-033)', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    const list = host().querySelector('.exercise-picker__list') as HTMLElement;
    const directive = fixture.debugElement
      .query(By.directive(ScrollableRegionDirective))
      .injector.get(ScrollableRegionDirective);

    directive.refresh();
    expect(list.hasAttribute('tabindex')).toBeFalse();

    list.style.overflowY = 'auto';
    list.style.height = '10px';
    directive.refresh();
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight + 1);
    expect(list.getAttribute('tabindex')).toBe('0');

    list.style.height = '';
    list.style.overflowY = '';
    directive.refresh();
    expect(list.hasAttribute('tabindex')).toBeFalse();
  });

  it('deja la lista sin barra, flexible y con scroll interno (ANG-033)', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    const list = host().querySelector('.exercise-picker__list') as HTMLElement;
    const style = getComputedStyle(list);

    expect(style.scrollbarWidth).toBe('none');
    expect(style.scrollbarGutter).toBe('auto');
    expect(style.overflowY).toBe('auto');
    expect(style.maxHeight).toBe('none');
    expect(style.flexGrow).toBe('1');
    expect(style.minHeight).toBe('0px');
    expect(style.paddingLeft).toBe('2px');
    expect(list.scrollHeight).toBeGreaterThan(0);
  });

  it('excluye las peticiones del catálogo del loading global', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    const muscleContext = muscleService.getAllActiveMuscles.calls.mostRecent()
      .args[0] as HttpContext;
    expect(muscleContext.get(SKIP_GLOBAL_LOADING)).toBeTrue();

    selectZone();
    const exerciseContext = exerciseService.getExercises.calls.mostRecent()
      .args[1] as HttpContext;
    expect(exerciseContext.get(SKIP_GLOBAL_LOADING)).toBeTrue();
  });

  it('el hover/foco en una zona ilumina pero no filtra en vivo', () => {
    renderMuscles([muscle('m1', 'Pecho')]);
    zones()[0].dispatchEvent(new MouseEvent('mouseenter', { clientX: 100, clientY: 100 }));
    fixture.detectChanges();

    expect(component.previewMuscleId).toBe('m1');
    expect(host().querySelector('.muscle-map__zone--preview')).not.toBeNull();
    expect(exerciseService.getExercises).not.toHaveBeenCalled();

    zones()[0].dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();
    expect(component.previewMuscleId).toBeNull();
  });

  it('el giro conserva el filtro y el foco sin lanzar peticiones', () => {
    renderMuscles([muscle('m1', 'Hombros', 'hombros'), muscle('m2', 'Glúteos', 'gluteos')]);
    selectZone();
    exerciseService.getExercises.calls.reset();
    openMuscles();
    const flip = host().querySelector<HTMLButtonElement>('app-muscle-map app-button button');
    flip?.focus();

    flip?.click();
    fixture.detectChanges();

    expect(exerciseService.getExercises).not.toHaveBeenCalled();
    expect(component.pinnedMuscleId).toBe('m1');
    expect(component.mode).toBe('muscles');
    expect(document.activeElement).toBe(flip);
    expect(flip?.getAttribute('aria-label')).toBe('Mostrar el frente de la mascota');
    expect(host().querySelector('.muscle-map__overlay')?.getAttribute('viewBox')).toBe(
      '0 0 843 1264',
    );
    // En «Cambiar músculo» no se resalta el músculo anterior.
    expect(host().querySelectorAll('.muscle-map__zone--pinned').length).toBe(0);
  });

  it('combina nombre y músculo y conserva ambos en «Cargar más»', fakeAsync(() => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    component.onName('press');
    tick(300);
    fixture.detectChanges();

    expect(exerciseService.getExercises).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, name: 'press', muscleId: 'm1' },
      jasmine.anything(),
    );

    component.totalPages = 2;
    exerciseService.getExercises.calls.reset();
    exerciseService.getExercises.and.returnValue(of(paged([makeExercise('e2')], 2, 2)));
    component.loadMore();

    expect(exerciseService.getExercises).toHaveBeenCalledWith(
      { page: 2, pageSize: 20, name: 'press', muscleId: 'm1' },
      jasmine.anything(),
    );
  }));

  it('ignora respuestas obsoletas al cambiar de filtro', fakeAsync(() => {
    renderMuscles([muscle('m1', 'Pecho')]);
    selectZone();
    const first = new Subject<PagedResult<Exercise>>();
    const second = new Subject<PagedResult<Exercise>>();
    exerciseService.getExercises.and.returnValues(first, second);

    component.onName('a');
    tick(300);
    component.onName('ab');
    tick(300);

    second.next(paged([makeExercise('e2')]));
    second.complete();
    first.next(paged([makeExercise('e1')]));
    first.complete();
    fixture.detectChanges();

    expect(component.items.map((item) => item.id)).toEqual(['e2']);
    expect(component.page).toBe(1);
  }));

  it('muestra error de músculos sin lista y permite reintentar', () => {
    muscleService.getAllActiveMuscles.and.returnValue(
      throwError(() => new Error('muscles failed')),
    );
    component.retryMuscles();
    fixture.detectChanges();

    expect(host().textContent).toContain('No pudimos cargar los músculos.');
    expect(host().querySelector('.exercise-picker__list')).toBeNull();
    expect(host().querySelector('app-muscle-filter')).toBeNull();

    muscleService.getAllActiveMuscles.and.returnValue(of([muscle('m1', 'Pecho')]));
    host().querySelector<HTMLButtonElement>('.muscle-select__state button')?.click();
    fixture.detectChanges();

    expect(zones().length).toBeGreaterThan(0);
  });

  it('muestra el estado vacío de músculos sin mapa ni lista', () => {
    renderMuscles([]);

    expect(host().textContent).toContain('No hay músculos disponibles.');
    expect(host().querySelector('app-muscle-map')).toBeNull();
    expect(host().querySelector('.exercise-picker__list')).toBeNull();
  });

  it('sin zonas muestra un aviso y ningún selector alternativo', () => {
    renderMuscles([muscle('m1', 'Músculo raro', 'raro')]);

    expect(host().textContent).toContain('No hay zonas de músculo disponibles.');
    expect(host().querySelector('app-muscle-map')).toBeNull();
    expect(host().querySelector('app-muscle-filter')).toBeNull();
  });

  it('oculta el giro si solo hay zonas en una vista', () => {
    renderMuscles([muscle('m1', 'Pecho', 'pecho')]);

    expect(host().querySelector('app-muscle-map')).not.toBeNull();
    expect(host().querySelector('app-muscle-map app-button')).toBeNull();
  });

  it('permite cambiar de músculo desde la lista y actualiza el resumen', () => {
    renderMuscles([muscle('m1', 'Pecho'), muscle('m2', 'Abdomen')]);
    selectZone(0);
    expect(host().querySelector('.muscle-summary__chip')?.textContent).toContain('Pecho');

    changeButton()?.click();
    fixture.detectChanges();
    expect(component.mode).toBe('muscles');
    selectZone(1);

    expect(component.pinnedMuscleId).toBe('m2');
    expect(host().querySelector('.muscle-summary__chip')?.textContent).toContain('Abdomen');
    expect(exerciseService.getExercises.calls.mostRecent().args[0]).toEqual({
      page: 1,
      pageSize: 20,
      name: '',
      muscleId: 'm2',
    });
  });
});

