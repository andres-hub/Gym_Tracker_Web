import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router, withDisabledInitialNavigation } from '@angular/router';
import { By } from '@angular/platform-browser';
import { of, Subject, throwError } from 'rxjs';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { ApiError } from '../../../core/errors/api-error.model';
import { BusinessError } from '../../../core/errors/api-error.model';
import { Exercise } from '../../../core/models/exercise.model';
import { PagedResult } from '../../../core/models/paged-result.model';
import { ReorderRoutineExercisesRequest, Routine, RoutineExercise } from '../../../core/models/routine.model';
import { ExerciseService } from '../../../core/services/exercise.service';
import { ExerciseAnimationService } from '../../../core/services/exercise-animation.service';
import { MuscleService } from '../../../core/services/muscle.service';
import { RoutineService } from '../../../core/services/routine.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import { RoutineExercisesComponent } from './routine-exercises.component';
import { ExercisePickerComponent } from './exercise-picker/exercise-picker.component';
import { RoutineExerciseFormComponent } from './routine-exercise-form/routine-exercise-form.component';

/**
 * Estado de navegación simulado. No se usa la API real de `history` porque
 * Chrome ignora silenciosamente `replaceState` a partir de 200 llamadas en
 * pocos segundos, lo que hacía la suite no determinista.
 */
let navigationState: unknown = null;

const exercise: Exercise = {
  id: 'exercise-1',
  slug: 'press-banca',
  name: 'Press de banca',
  description: '',
  primaryMuscleId: 'm1',
  primaryMuscleSlug: 'pecho',
  primaryMuscleName: 'Pecho',
  difficulty: 2,
  equipments: [],
  muscles: [],
};

const item1: RoutineExercise = {
  id: 're-1',
  routineId: 'routine-1',
  routine: 'Empuje',
  exerciseId: 'exercise-1',
  exercise: 'Press de banca',
  videoLink: null,
  animationLink: null,
  sets: 3,
  repetitions: 10,
  weight: 50,
  restTimeSeconds: 90,
  order: 1,
};

const item2: RoutineExercise = {
  ...item1,
  id: 're-2',
  exerciseId: 'exercise-2',
  exercise: 'Aperturas',
  order: 2,
};

const item3: RoutineExercise = {
  ...item1,
  id: 're-3',
  exerciseId: 'exercise-3',
  exercise: 'Fondos',
  order: 3,
};

function paged(items: readonly Exercise[]): PagedResult<Exercise> {
  return { items: [...items], page: 1, pageSize: 20, totalCount: items.length, totalPages: 1 };
}

describe('RoutineExercisesComponent', () => {
  let fixture: ComponentFixture<RoutineExercisesComponent>;
  let component: RoutineExercisesComponent;
  let routineService: jasmine.SpyObj<RoutineService>;
  let exerciseService: jasmine.SpyObj<ExerciseService>;
  let muscleService: jasmine.SpyObj<MuscleService>;
  let animationService: jasmine.SpyObj<ExerciseAnimationService>;
  let alertService: jasmine.SpyObj<AlertService>;
  let apiErrorService: jasmine.SpyObj<ApiErrorService>;

  beforeEach(async () => {
    navigationState = null;
    spyOnProperty(window.history, 'state', 'get').and.callFake(() => navigationState);

    routineService = jasmine.createSpyObj<RoutineService>('RoutineService', [
      'getRoutineExercises',
      'addRoutineExercise',
      'updateRoutineExercise',
      'deleteRoutineExercise',
      'findMyRoutineById',
      'reorderRoutineExercises',
    ]);
    exerciseService = jasmine.createSpyObj<ExerciseService>('ExerciseService', [
      'getExercises',
      'getSlug',
    ]);
    alertService = jasmine.createSpyObj<AlertService>('AlertService', [
      'showSuccess',
      'showBusiness',
    ]);
    apiErrorService = jasmine.createSpyObj<ApiErrorService>('ApiErrorService', ['normalize']);

    routineService.getRoutineExercises.and.returnValue(of([item1, item2]));
    routineService.addRoutineExercise.and.returnValue(of('re-3'));
    routineService.updateRoutineExercise.and.returnValue(of({ ...item1, sets: 5 }));
    routineService.deleteRoutineExercise.and.returnValue(of('re-1'));
    routineService.findMyRoutineById.and.returnValue(of(null));
    exerciseService.getExercises.and.returnValue(of(paged([exercise])));
    exerciseService.getSlug.and.returnValue(of(null));

    muscleService = jasmine.createSpyObj<MuscleService>('MuscleService', [
      'getMuscles',
      'getAllActiveMuscles',
    ]);
    muscleService.getAllActiveMuscles.and.returnValue(of([]));

    animationService = jasmine.createSpyObj<ExerciseAnimationService>(
      'ExerciseAnimationService',
      ['entry'],
    );
    animationService.entry.and.returnValue(of(null));
    alertService.showSuccess.and.returnValue(Promise.resolve());
    apiErrorService.normalize.and.callFake((error: unknown) => error as ApiError);

    await TestBed.configureTestingModule({
      imports: [RoutineExercisesComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: RoutineService, useValue: routineService },
        { provide: ExerciseService, useValue: exerciseService },
        { provide: MuscleService, useValue: muscleService },
        { provide: ExerciseAnimationService, useValue: animationService },
        { provide: AlertService, useValue: alertService },
        { provide: ApiErrorService, useValue: apiErrorService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ routineId: 'routine-1' }),
              data: {},
            },
          },
        },
      ],
    }).compileComponents();

    // El resumen de navegación se fija justo antes de crear el componente.
    navigationState = {
      routineName: 'Empuje',
      frequencyType: 2,
      daysOfWeek: null,
      intervalDays: 3,
    };

    fixture = TestBed.createComponent(RoutineExercisesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    navigationState = null;
  });

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function openAddForm(): RoutineExerciseFormComponent {
    component.openAddPanel();
    component.onExerciseSelected(exercise);
    fixture.detectChanges();
    return fixture.debugElement.query(By.directive(RoutineExerciseFormComponent))
      .componentInstance as RoutineExerciseFormComponent;
  }

  /** D11: el catálogo abre en «Elegir músculo»; la lista necesita un músculo. */
  function openCatalogWithMuscle(): void {
    muscleService.getAllActiveMuscles.and.returnValue(
      of([{ id: 'm1', slug: 'pecho', name: 'Pecho', isActive: true }]),
    );
    component.openAddPanel();
    fixture.detectChanges();
    const zone = fixture.nativeElement.querySelector(
      '.muscle-map__zone',
    ) as SVGElement | null;
    zone?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
  }

  it('carga la rutina y lista los ejercicios con su configuración', () => {
    expect(TestBed.inject(TopbarContextService).context()?.title).toBe(
      'Ejercicios de la rutina',
    );
    expect(text()).toContain('Empuje');
    expect(text()).toContain('Cada 3 días');
    expect(text()).toContain('Press de banca');
    expect(text()).toContain('Aperturas');
    expect(text()).toContain('3 series × 10 reps');
    expect(text()).toContain('Descanso: 90 s');
    expect(fixture.nativeElement.querySelectorAll('app-card').length).toBe(2);
  });

  it('expone la lista como región desplazable accesible (ANG-024)', () => {
    const region = fixture.nativeElement.querySelector(
      '.routine-exercises__main',
    ) as HTMLElement;

    expect(region).not.toBeNull();
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe(
      'Lista de ejercicios de la rutina',
    );
    expect(region.hasAttribute('appScrollableRegion')).toBeTrue();

    component.openAddPanel();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.routine-exercises__main'),
    ).toBeNull();
  });

  it('muestra el empty state con CTA cuando no hay ejercicios', () => {
    routineService.getRoutineExercises.and.returnValue(of([]));
    const emptyFixture = TestBed.createComponent(RoutineExercisesComponent);
    emptyFixture.detectChanges();

    const content = (emptyFixture.nativeElement as HTMLElement).textContent ?? '';
    expect(content).toContain('Aún no hay ejercicios');
    expect(content).toContain('Agregar ejercicio');
    expect(emptyFixture.nativeElement.querySelector('.routine-exercises__fab')).toBeNull();
    expect(
      emptyFixture.nativeElement.querySelector('.routine-exercises__empty app-button'),
    ).not.toBeNull();
  });

  it('muestra el FAB de 56 px en la lista y retira el botón inline de la cabecera (ANG-031)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const fab = element.querySelector('.routine-exercises__fab') as HTMLButtonElement;

    expect(fab).not.toBeNull();
    expect(fab.tagName).toBe('BUTTON');
    expect(fab.getAttribute('type')).toBe('button');
    expect(fab.getAttribute('aria-label')).toBe('Agregar ejercicio');
    expect(fab.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(fab.querySelector('svg')?.getAttribute('focusable')).toBe('false');
    expect(element.querySelectorAll('.routine-exercises__fab').length).toBe(1);
    expect(element.querySelector('.routine-exercises__list-head app-button')).toBeNull();
    expect(element.querySelectorAll('.routine-exercises__list-head button').length).toBe(0);

    component.openAddPanel();
    expect(component.panelMode).toBe('catalog');
  });

  it('oculta el FAB con el panel abierto (ANG-031) y también «Terminar» (ANG-032)', () => {
    component.openAddPanel();
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();
    expect(element.querySelector('.routine-exercises__fab-finish')).toBeNull();

    component.onExerciseSelected(exercise);
    fixture.detectChanges();
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();
    expect(element.querySelector('.routine-exercises__fab-finish')).toBeNull();

    component.onEdit(item1);
    fixture.detectChanges();
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();
    expect(element.querySelector('.routine-exercises__fab-finish')).toBeNull();

    component.closePanel();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.routine-exercises__fab')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.routine-exercises__fab-finish')).not.toBeNull();
  });

  it('oculta el FAB durante la carga y ante un error de carga, pero mantiene «Terminar» (ANG-032)', () => {
    const element = fixture.nativeElement as HTMLElement;
    component.exercises = [item1, item2];
    component.loadingInitial = true;
    fixture.detectChanges();
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();
    expect(element.querySelector('.routine-exercises__fab-finish')).not.toBeNull();

    component.loadingInitial = false;
    component.loadError = true;
    fixture.detectChanges();
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();
    expect(element.querySelector('.routine-exercises__fab-finish')).not.toBeNull();

    component.loadError = false;
    fixture.detectChanges();
    expect(element.querySelector('.routine-exercises__fab')).not.toBeNull();
    expect(element.querySelector('.routine-exercises__fab-finish')).not.toBeNull();
  });

  it('oculta la barra de scroll solo en la lista y conserva la región accesible (ANG-032)', () => {
    const region = fixture.nativeElement.querySelector(
      '.routine-exercises__main',
    ) as HTMLElement;
    const style = getComputedStyle(region);

    // Excepción local D1(a): la barra desaparece, el scroll y la semántica no.
    expect(style.scrollbarWidth).toBe('none');
    expect(style.scrollbarGutter).toBe('auto');
    expect(style.overflowY).not.toBe('hidden');
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe('Lista de ejercicios de la rutina');
    expect(region.hasAttribute('appScrollableRegion')).toBeTrue();

    // La directiva sigue añadiendo y retirando `tabindex` por desbordamiento real.
    const directive = fixture.debugElement
      .query(By.directive(ScrollableRegionDirective))
      .injector.get(ScrollableRegionDirective);
    region.style.overflowY = 'auto';
    region.style.height = '120px';
    directive.refresh();
    expect(region.scrollHeight).toBeGreaterThan(region.clientHeight + 1);
    expect(region.getAttribute('tabindex')).toBe('0');

    region.style.height = '';
    region.style.overflowY = '';
    directive.refresh();
    expect(region.hasAttribute('tabindex')).toBeFalse();
  });

  it('muestra dos FAB de 56×56 con nombres accesibles distintos (ANG-032)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const add = element.querySelector('.routine-exercises__fab') as HTMLButtonElement;
    const finish = element.querySelector('.routine-exercises__fab-finish') as HTMLButtonElement;

    expect(add).not.toBeNull();
    expect(finish).not.toBeNull();
    expect(element.querySelectorAll('.routine-exercises__fab').length).toBe(1);
    expect(finish.tagName).toBe('BUTTON');
    expect(finish.getAttribute('type')).toBe('button');
    expect(finish.getAttribute('aria-label')).toBe('Terminar');
    expect(finish.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(finish.querySelector('svg')?.getAttribute('focusable')).toBe('false');
    expect(finish.querySelector('svg')?.getAttribute('width')).toBe('24');
    expect(finish.querySelector('svg')?.getAttribute('height')).toBe('24');

    for (const fab of [add, finish]) {
      const style = getComputedStyle(fab);
      expect(style.width).toBe('56px');
      expect(style.height).toBe('56px');
      expect(parseFloat(style.borderTopLeftRadius)).toBeGreaterThanOrEqual(28);
      expect(style.position).toBe('fixed');
      expect(style.zIndex).toBe('20');
    }
  });

  it('muestra «Terminar» en la lista vacía y conserva el CTA inline (ANG-032)', () => {
    routineService.getRoutineExercises.and.returnValue(of([]));
    const emptyFixture = TestBed.createComponent(RoutineExercisesComponent);
    emptyFixture.detectChanges();

    const element = emptyFixture.nativeElement as HTMLElement;
    expect(element.querySelector('.routine-exercises__fab-finish')).not.toBeNull();
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();
    expect(element.querySelector('.routine-exercises__empty app-button')).not.toBeNull();
  });

  it('«Terminar» navega a /routines sin finalize ni llamadas de escritura (ANG-032)', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const finish = fixture.nativeElement.querySelector(
      '.routine-exercises__fab-finish',
    ) as HTMLButtonElement;

    finish.click();
    await fixture.whenStable();
    await Promise.resolve();

    expect(navigate).toHaveBeenCalledOnceWith(['/routines']);
    expect('finalize' in component).toBeFalse();
    expect(routineService.addRoutineExercise).not.toHaveBeenCalled();
    expect(routineService.updateRoutineExercise).not.toHaveBeenCalled();
    expect(routineService.deleteRoutineExercise).not.toHaveBeenCalled();
    expect(routineService.reorderRoutineExercises).not.toHaveBeenCalled();
  });

  it('tras «Terminar» enfoca el título de la topbar si está en el DOM (ANG-032)', async () => {
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const title = document.createElement('h1');
    title.id = 'home-shell-title';
    title.textContent = 'Rutinas';
    document.body.appendChild(title);

    try {
      component.goToRoutines();
      await Promise.resolve();
      await Promise.resolve();

      expect(title.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(title);
    } finally {
      title.remove();
    }
  });

  it('deshabilita «Terminar» mientras se guarda el orden y no navega (ANG-032)', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const finish = fixture.nativeElement.querySelector(
      '.routine-exercises__fab-finish',
    ) as HTMLButtonElement;

    component.savingOrder = true;
    fixture.detectChanges();
    expect(finish.disabled).toBeTrue();

    component.goToRoutines();
    finish.click();
    await fixture.whenStable();
    expect(navigate).not.toHaveBeenCalled();

    component.savingOrder = false;
    fixture.detectChanges();
    expect(finish.disabled).toBeFalse();
  });

  it('reserva bajo la lista y `scroll-padding` comparten el valor del viewport (ANG-032)', () => {
    const region = fixture.nativeElement.querySelector(
      '.routine-exercises__main',
    ) as HTMLElement;
    const list = fixture.nativeElement.querySelector(
      '.routine-exercises__list',
    ) as HTMLElement;

    // 8rem = 128 px + safe-area en móvil; desde `md` la variable sube a 9rem
    // (144 px). Karma puede correr por encima o por debajo de 768 px, así que
    // la expectativa sigue el mismo breakpoint que el SCSS.
    const reserve = window.matchMedia('(min-width: 768px)').matches ? '144px' : '128px';
    expect(getComputedStyle(region).scrollPaddingBottom).toBe(reserve);
    expect(getComputedStyle(list).paddingBottom).toBe(reserve);
  });

  it('coloca «Terminar» antes de «Agregar» en el DOM para el orden de Tab (ANG-032)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const add = element.querySelector('.routine-exercises__fab') as HTMLElement;
    const finish = element.querySelector('.routine-exercises__fab-finish') as HTMLElement;

    expect(finish.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hace que el panel ocupe todo el ancho del layout sin 40 rem ni centrado (ANG-033)', () => {
    component.openAddPanel();
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector(
      '.routine-exercises__panel',
    ) as HTMLElement;
    const layout = fixture.nativeElement.querySelector(
      '.routine-exercises__layout',
    ) as HTMLElement;
    const style = getComputedStyle(panel);

    expect(layout.clientWidth).toBeGreaterThan(0);
    expect(style.maxWidth).toBe('none');
    expect(style.marginLeft).toBe('0px');
    expect(style.marginRight).toBe('0px');
    expect(panel.offsetWidth).toBe(layout.clientWidth);
    // El ancho usado ya no es el tope de 40 rem (640 px).
    expect(panel.offsetWidth).not.toBe(640);
  });

  it('convierte el panel en columna flex que se estira con la cadena de alto (ANG-033)', () => {
    component.openAddPanel();
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector(
      '.routine-exercises__panel',
    ) as HTMLElement;
    const style = getComputedStyle(panel);

    expect(style.display).toBe('flex');
    expect(style.flexDirection).toBe('column');
    expect(style.flexGrow).toBe('1');
    expect(style.flexShrink).toBe('1');
    expect(style.flexBasis).toBe('auto');
    expect(style.minWidth).toBe('0px');
    expect(style.minHeight).toBe('0px');
  });

  it('hace flexible el catálogo y estira su lista sin el tope de 24 rem (ANG-033)', () => {
    openCatalogWithMuscle();

    const host = fixture.nativeElement.querySelector(
      'app-exercise-picker',
    ) as HTMLElement;
    const picker = host.querySelector('.exercise-picker') as HTMLElement;
    const list = host.querySelector('.exercise-picker__list') as HTMLElement;
    const hostStyle = getComputedStyle(host);
    const pickerStyle = getComputedStyle(picker);
    const listStyle = getComputedStyle(list);

    expect(hostStyle.display).toBe('flex');
    expect(hostStyle.flexDirection).toBe('column');
    expect(hostStyle.flexGrow).toBe('1');
    expect(hostStyle.minHeight).toBe('0px');
    expect(pickerStyle.flexGrow).toBe('1');
    expect(pickerStyle.minHeight).toBe('0px');
    expect(listStyle.flexGrow).toBe('1');
    expect(listStyle.minHeight).toBe('0px');
    expect(listStyle.maxHeight).toBe('none');
    expect(listStyle.overflowY).toBe('auto');
  });

  it('oculta la barra en el catálogo y en el formulario sin recortar (ANG-033/ANG-035)', () => {
    openCatalogWithMuscle();

    const list = fixture.nativeElement.querySelector(
      '.exercise-picker__list',
    ) as HTMLElement;
    const listStyle = getComputedStyle(list);

    // Excepción local D1(a): la lista del catálogo oculta la barra.
    expect(listStyle.scrollbarWidth).toBe('none');
    expect(listStyle.scrollbarGutter).toBe('auto');
    expect(listStyle.overflowY).toBe('auto');

    component.onExerciseSelected(exercise);
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector(
      'app-routine-exercise-form',
    ) as HTMLElement;
    const formStyle = getComputedStyle(form);

    // ANG-035/D1(a): el formulario también oculta la barra, pero conserva el
    // desplazamiento y nunca usa `overflow: hidden`. La regla vive en el modo
    // viewport, que Karma no siempre alcanza.
    expect(formStyle.overflowY).not.toBe('hidden');
    if (window.matchMedia('(min-width: 768px) and (min-height: 640px)').matches) {
      expect(formStyle.scrollbarWidth).toBe('none');
      expect(formStyle.scrollbarGutter).toBe('auto');
    }
  });

  it('cierra el panel desde «Ejercicios» y devuelve el foco al FAB sin navegar (ANG-035)', () => {
    openAddForm();
    fixture.detectChanges();

    const stepper = fixture.nativeElement.querySelector(
      '.routine-exercises__toolbar app-routine-stepper',
    ) as HTMLElement;
    const openSteps = Array.from(stepper.querySelectorAll('.routine-stepper__step'));
    const button = openSteps[1].querySelector('button') as HTMLButtonElement;

    // En creación «Rutina» no enlaza y «Ejercicios» es un botón.
    expect(openSteps.length).toBe(3);
    expect(openSteps[0].querySelector('a')).toBeNull();
    expect(button).not.toBeNull();
    expect(component.routineStepLink).toBeNull();

    const router = TestBed.inject(Router);
    const urlBefore = router.url;

    button.click();
    fixture.detectChanges();

    expect(component.panelMode).toBe('closed');
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(2);
    expect(router.url).toBe(urlBefore);

    const fab = fixture.nativeElement.querySelector(
      '.routine-exercises__fab',
    ) as HTMLButtonElement;
    expect(fab).not.toBeNull();
    expect(document.activeElement).toBe(fab);
    expect(document.activeElement).not.toBe(document.body);
    (document.activeElement as HTMLElement | null)?.blur();
  });

  it('con saving retira el enlace «Rutina» y deshabilita «Ejercicios» (ANG-035)', () => {
    openAddForm();
    component.saving = true;
    fixture.detectChanges();

    const stepper = fixture.nativeElement.querySelector(
      '.routine-exercises__toolbar app-routine-stepper',
    ) as HTMLElement;
    const button = stepper.querySelectorAll('.routine-stepper__step')[1].querySelector(
      'button',
    ) as HTMLButtonElement;

    expect(component.routineStepLink).toBeNull();
    expect(button.disabled).toBeTrue();

    button.click();
    fixture.detectChanges();

    expect(component.panelMode).toBe('create');
  });

  it('abre el catálogo inline y luego el formulario al seleccionar', () => {
    component.openAddPanel();
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(ExercisePickerComponent))).not.toBeNull();

    component.onExerciseSelected(exercise);
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(RoutineExerciseFormComponent))).not.toBeNull();
    expect(text()).toContain('Configurar ejercicio');
  });

  it('agrega un ejercicio sin modal, con anuncio oculto y foco en el FAB (ANG-034)', () => {
    const form = openAddForm();
    form.onChange('series', '3');
    form.onChange('repetitions', '10');
    form.onChange('weight', '50');
    form.onChange('restTimeSeconds', '90');
    form.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(routineService.addRoutineExercise).toHaveBeenCalledOnceWith('routine-1', {
      exerciseId: 'exercise-1',
      sets: 3,
      repetitions: 10,
      weight: 50,
      restTimeSeconds: 90,
    });
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(component.exercises.length).toBe(3);
    expect(component.panelMode).toBe('closed');
    expect(component.saveAnnouncement).toBe('Ejercicio agregado a la rutina.');

    const region = fixture.nativeElement.querySelector(
      '.routine-exercises__save-announcement',
    ) as HTMLElement;
    expect(region).not.toBeNull();
    expect(region.textContent?.trim()).toBe('Ejercicio agregado a la rutina.');
    expect(region.getAttribute('role')).toBe('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.getAttribute('aria-atomic')).toBe('true');
    expect(region.classList.contains('visually-hidden')).toBeTrue();

    const fab = fixture.nativeElement.querySelector(
      '.routine-exercises__fab',
    ) as HTMLButtonElement;
    expect(fab).not.toBeNull();
    expect(document.activeElement).toBe(fab);
    (document.activeElement as HTMLElement | null)?.blur();
  });

  it('edita un ejercicio sin modal, con anuncio oculto y foco en el FAB (ANG-034)', () => {
    component.onEdit(item1);
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(RoutineExerciseFormComponent))
      .componentInstance as RoutineExerciseFormComponent;

    form.onChange('series', '5');
    form.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(routineService.updateRoutineExercise).toHaveBeenCalledOnceWith('routine-1', 're-1', {
      sets: 5,
      repetitions: 10,
      weight: 50,
      restTimeSeconds: 90,
    });
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(component.exercises[0].sets).toBe(5);
    expect(component.panelMode).toBe('closed');
    expect(component.saveAnnouncement).toBe('Ejercicio actualizado.');
    expect(
      (
        fixture.nativeElement.querySelector(
          '.routine-exercises__save-announcement',
        ) as HTMLElement
      ).textContent?.trim(),
    ).toBe('Ejercicio actualizado.');

    const fab = fixture.nativeElement.querySelector(
      '.routine-exercises__fab',
    ) as HTMLButtonElement;
    expect(document.activeElement).toBe(fab);
    (document.activeElement as HTMLElement | null)?.blur();
  });

  it('elimina un ejercicio solo tras confirmar y muestra el modal de éxito', () => {
    component.requestDelete(item1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-modal')).not.toBeNull();

    component.confirmDelete();
    fixture.detectChanges();

    expect(routineService.deleteRoutineExercise).toHaveBeenCalledOnceWith('re-1');
    expect(component.exercises.map((item) => item.id)).toEqual(['re-2']);
    expect(alertService.showSuccess).toHaveBeenCalledWith(
      'Ejercicio eliminado.',
      'Ejercicio eliminado',
    );
  });

  it('no elimina si se cancela la confirmación', () => {
    component.requestDelete(item1);
    component.cancelDelete();
    fixture.detectChanges();

    expect(routineService.deleteRoutineExercise).not.toHaveBeenCalled();
    expect(component.exercises.length).toBe(2);
  });

  it('muestra los errores 400 inline sin modal de éxito', () => {
    routineService.addRoutineExercise.and.returnValue(
      throwError(
        () =>
          new ApiError('Errores de validación', 'validation', 400, [
            'Las series deben ser mayores a 0',
          ]),
      ),
    );
    const form = openAddForm();
    form.onChange('series', '3');
    form.onChange('repetitions', '10');
    form.onChange('weight', '50');
    form.onChange('restTimeSeconds', '90');
    form.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(component.fieldErrors.series).toBe('Las series deben ser mayores a 0');
    expect(alertService.showSuccess).not.toHaveBeenCalled();
  });

  it('muestra el modal de negocio ante un 409', () => {
    routineService.addRoutineExercise.and.returnValue(
      throwError(() => new BusinessError('El ejercicio ya existe en esta rutina')),
    );
    const form = openAddForm();
    form.onChange('series', '3');
    form.onChange('repetitions', '10');
    form.onChange('weight', '50');
    form.onChange('restTimeSeconds', '90');
    form.onSubmit(new Event('submit'));

    expect(alertService.showBusiness).toHaveBeenCalledTimes(1);
    expect(alertService.showSuccess).not.toHaveBeenCalled();
  });

  it('mantiene una región de guardado persistente, oculta y separada de la reordenación (ANG-034)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const saveRegion = element.querySelector(
      '.routine-exercises__save-announcement',
    ) as HTMLElement;
    const orderRegion = element.querySelector(
      '.routine-exercises__announcement',
    ) as HTMLElement;

    expect(saveRegion).not.toBeNull();
    expect(saveRegion.textContent?.trim()).toBe('');
    expect(saveRegion.getAttribute('role')).toBe('status');
    expect(saveRegion.getAttribute('aria-live')).toBe('polite');
    expect(saveRegion.getAttribute('aria-atomic')).toBe('true');
    expect(saveRegion.classList.contains('visually-hidden')).toBeTrue();
    expect(getComputedStyle(saveRegion).position).toBe('absolute');

    expect(orderRegion).not.toBeNull();
    expect(orderRegion.classList.contains('visually-hidden')).toBeFalse();
    expect(orderRegion.getAttribute('role')).toBe('status');

    // Con el panel abierto (catálogo) la región de reordenación desaparece,
    // pero la de guardado sigue presente y vacía.
    component.openAddPanel();
    fixture.detectChanges();
    expect(element.querySelector('.routine-exercises__announcement')).toBeNull();
    const saveInPanel = element.querySelector(
      '.routine-exercises__save-announcement',
    ) as HTMLElement;
    expect(saveInPanel).not.toBeNull();
    expect(saveInPanel.textContent?.trim()).toBe('');

    // También existe con la lista vacía (fuera de los `@if`).
    routineService.getRoutineExercises.and.returnValue(of([]));
    const emptyFixture = TestBed.createComponent(RoutineExercisesComponent);
    emptyFixture.detectChanges();
    const emptySave = emptyFixture.nativeElement.querySelector(
      '.routine-exercises__save-announcement',
    ) as HTMLElement;
    expect(emptySave).not.toBeNull();
    expect(emptySave.textContent?.trim()).toBe('');
    expect(
      emptyFixture.nativeElement.querySelector('.routine-exercises__announcement'),
    ).toBeNull();
  });

  it('limpia el anuncio al abrir/cerrar el panel y permite repetir el mismo texto (ANG-034)', () => {
    const form = openAddForm();
    form.onChange('series', '3');
    form.onChange('repetitions', '10');
    form.onChange('weight', '50');
    form.onChange('restTimeSeconds', '90');
    form.onSubmit(new Event('submit'));
    fixture.detectChanges();
    expect(component.saveAnnouncement).toBe('Ejercicio agregado a la rutina.');

    component.saveAnnouncement = 'Ejercicio agregado a la rutina.';
    component.openAddPanel();
    expect(component.saveAnnouncement).toBe('');
    component.saveAnnouncement = 'Ejercicio agregado a la rutina.';
    component.onExerciseSelected(exercise);
    expect(component.saveAnnouncement).toBe('');
    component.saveAnnouncement = 'Ejercicio actualizado.';
    component.onEdit(item1);
    expect(component.saveAnnouncement).toBe('');
    component.saveAnnouncement = 'Ejercicio actualizado.';
    component.closePanel();
    expect(component.saveAnnouncement).toBe('');

    // Un segundo alta del mismo tipo vuelve a publicar el mismo texto.
    const secondForm = openAddForm();
    secondForm.onChange('series', '3');
    secondForm.onChange('repetitions', '10');
    secondForm.onChange('weight', '50');
    secondForm.onChange('restTimeSeconds', '90');
    secondForm.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(component.saveAnnouncement).toBe('Ejercicio agregado a la rutina.');
    expect(
      (
        fixture.nativeElement.querySelector(
          '.routine-exercises__save-announcement',
        ) as HTMLElement
      ).textContent?.trim(),
    ).toBe('Ejercicio agregado a la rutina.');
    (document.activeElement as HTMLElement | null)?.blur();
  });

  it('con el FAB ausente devuelve el foco a la lista con tabindex -1 (ANG-034)', () => {
    spyOnProperty(component, 'showFab', 'get').and.returnValue(false);

    const form = openAddForm();
    form.onChange('series', '3');
    form.onChange('repetitions', '10');
    form.onChange('weight', '50');
    form.onChange('restTimeSeconds', '90');
    form.onSubmit(new Event('submit'));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const region = element.querySelector('.routine-exercises__main') as HTMLElement;
    expect(component.panelMode).toBe('closed');
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();
    expect(region).not.toBeNull();
    expect(region.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(region);
    expect(document.activeElement).not.toBe(document.body);
    expect(component.saveAnnouncement).toBe('Ejercicio agregado a la rutina.');
    (document.activeElement as HTMLElement | null)?.blur();
  });

  it('enfoca el FAB al agregar el primer ejercicio de una lista vacía (ANG-034)', () => {
    routineService.getRoutineExercises.and.returnValue(of([]));
    const emptyFixture = TestBed.createComponent(RoutineExercisesComponent);
    const emptyComponent = emptyFixture.componentInstance;
    emptyFixture.detectChanges();

    const element = emptyFixture.nativeElement as HTMLElement;
    expect(emptyComponent.exercises.length).toBe(0);
    expect(element.querySelector('.routine-exercises__fab')).toBeNull();

    emptyComponent.openAddPanel();
    emptyComponent.onExerciseSelected(exercise);
    emptyFixture.detectChanges();
    const form = emptyFixture.debugElement.query(By.directive(RoutineExerciseFormComponent))
      .componentInstance as RoutineExerciseFormComponent;
    form.onChange('series', '3');
    form.onChange('repetitions', '10');
    form.onChange('weight', '50');
    form.onChange('restTimeSeconds', '90');
    form.onSubmit(new Event('submit'));
    emptyFixture.detectChanges();

    expect(emptyComponent.exercises.length).toBe(1);
    expect(emptyComponent.panelMode).toBe('closed');
    expect(emptyComponent.saveAnnouncement).toBe('Ejercicio agregado a la rutina.');
    const fab = element.querySelector('.routine-exercises__fab') as HTMLButtonElement;
    expect(fab).not.toBeNull();
    expect(document.activeElement).toBe(fab);
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    (document.activeElement as HTMLElement | null)?.blur();
  });

  it('un 500 o un error de red no anuncian éxito ni mueven el foco (ANG-034)', () => {
    const scenarios: ApiError[] = [
      new ApiError('Error interno', 'server', 500),
      new ApiError('No se pudo conectar con el servidor', 'network', 0),
    ];

    for (const scenario of scenarios) {
      routineService.addRoutineExercise.and.returnValue(throwError(() => scenario));
      const form = openAddForm();
      form.onChange('series', '3');
      form.onChange('repetitions', '10');
      form.onChange('weight', '50');
      form.onChange('restTimeSeconds', '90');

      const input = fixture.nativeElement.querySelector(
        'input[name="series"]',
      ) as HTMLInputElement;
      input.focus();
      expect(document.activeElement).toBe(input);

      form.onSubmit(new Event('submit'));
      fixture.detectChanges();

      expect(component.panelMode).toBe('create');
      expect(component.saving).toBeFalse();
      expect(alertService.showSuccess).not.toHaveBeenCalled();
      expect(alertService.showBusiness).not.toHaveBeenCalled();
      expect(component.saveAnnouncement).toBe('');
      expect(
        (
          fixture.nativeElement.querySelector(
            '.routine-exercises__save-announcement',
          ) as HTMLElement
        ).textContent?.trim(),
      ).toBe('');
      expect(document.activeElement).toBe(input);
      expect(document.activeElement).not.toBe(document.body);
      (document.activeElement as HTMLElement | null)?.blur();
    }
  });

  it('eliminar conserva su confirmación y su éxito sin anuncio de guardado (ANG-034)', () => {
    component.requestDelete(item1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-modal')).not.toBeNull();

    component.confirmDelete();
    fixture.detectChanges();

    expect(routineService.deleteRoutineExercise).toHaveBeenCalledOnceWith('re-1');
    expect(alertService.showSuccess).toHaveBeenCalledOnceWith(
      'Ejercicio eliminado.',
      'Ejercicio eliminado',
    );
    expect(component.saveAnnouncement).toBe('');
    expect(
      (
        fixture.nativeElement.querySelector(
          '.routine-exercises__save-announcement',
        ) as HTMLElement
      ).textContent?.trim(),
    ).toBe('');
  });

  it('usa el nombre del DTO como fallback si no hay state', () => {
    navigationState = null;
    routineService.getRoutineExercises.and.returnValue(of([{ ...item1, routine: 'Full body' }]));

    const fallbackFixture = TestBed.createComponent(RoutineExercisesComponent);
    fallbackFixture.detectChanges();

    expect((fallbackFixture.nativeElement as HTMLElement).textContent).toContain('Full body');
  });

  it('integra el stepper de 2 pasos con «Rutina» completado y «Ejercicios» actual, sin «Ejercicio» ni enlace en creación (ANG-031)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const stepper = element.querySelector(
      '.routine-exercises__toolbar app-routine-stepper',
    ) as HTMLElement;

    expect(stepper).not.toBeNull();
    const steps = Array.from(stepper.querySelectorAll('.routine-stepper__step'));
    expect(steps.length).toBe(2);
    expect(steps[0].textContent).toContain('Rutina');
    expect(steps[0].textContent).not.toContain('Datos');
    expect(steps[0].textContent).toContain('Paso 1 de 2, completado');
    expect(steps[0].hasAttribute('aria-current')).toBeFalse();
    expect(steps[1].textContent).toContain('Ejercicios');
    expect(steps[1].textContent).toContain('Paso 2 de 2, actual');
    expect(steps[1].getAttribute('aria-current')).toBe('step');
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelectorAll('.routine-stepper__step--upcoming').length).toBe(0);
    expect(
      Array.from(stepper.querySelectorAll('.routine-stepper__label')).map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(['Rutina', 'Ejercicios']);
    expect(stepper.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(0);
    expect(component.routineStepLink).toBeNull();
    expect(component.exercisesStepLink).toBeNull();
    expect(component.currentStep).toBe(2);
    expect(component.panelMode).toBe('closed');
    expect(element.querySelectorAll('h1').length).toBe(0);
  });

  it('no conserva «Finalizar» ni el método finalize en la toolbar (ANG-031)', () => {
    const toolbar = fixture.nativeElement.querySelector(
      '.routine-exercises__toolbar',
    ) as HTMLElement;

    expect(toolbar.textContent).not.toContain('Finalizar');
    expect(toolbar.querySelectorAll('app-button, button, a').length).toBe(0);
    expect('finalize' in component).toBeFalse();
  });

  it('publica el contexto de creación con vuelta al listado (ANG-030)', () => {
    expect(TestBed.inject(TopbarContextService).context()).toEqual({
      title: 'Ejercicios de la rutina',
      backLink: '/routines',
      backLabel: 'Volver a rutinas',
    });
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.routine-exercises__header'),
    ).toBeNull();
  });

  it('limpia el contexto al destruir la pantalla (ANG-030)', () => {
    const topbar = TestBed.inject(TopbarContextService);
    expect(topbar.context()).not.toBeNull();

    fixture.destroy();

    expect(topbar.context()).toBeNull();
  });

  it('mantiene una sola tarjeta de ejercicio abierta', () => {
    component.onOpenExerciseActionChange('re-1', 'edit');
    expect(component.openExerciseActionFor('re-1')).toBe('edit');

    component.onOpenExerciseActionChange('re-2', 'delete');
    expect(component.openExerciseActionFor('re-1')).toBeNull();
    expect(component.openExerciseActionFor('re-2')).toBe('delete');

    component.onOpenExerciseActionChange('re-2', null);
    expect(component.openExerciseActionFor('re-2')).toBeNull();
  });
});

describe('RoutineExercisesComponent (edición)', () => {
  let routineService: jasmine.SpyObj<RoutineService>;
  let alertService: jasmine.SpyObj<AlertService>;
  let apiErrorService: jasmine.SpyObj<ApiErrorService>;
  let fixture: ComponentFixture<RoutineExercisesComponent>;
  let component: RoutineExercisesComponent;

  const routine: Routine = {
    id: 'routine-1',
    name: 'Empuje',
    description: 'Bloque de fuerza',
    frequencyType: 2,
    daysOfWeek: null,
    intervalDays: 3,
  };

  beforeEach(async () => {
    navigationState = null;
    spyOnProperty(window.history, 'state', 'get').and.callFake(() => navigationState);

    routineService = jasmine.createSpyObj<RoutineService>('RoutineService', [
      'getRoutineExercises',
      'addRoutineExercise',
      'updateRoutineExercise',
      'deleteRoutineExercise',
      'findMyRoutineById',
      'reorderRoutineExercises',
    ]);
    alertService = jasmine.createSpyObj<AlertService>('AlertService', ['showSuccess', 'showBusiness']);
    apiErrorService = jasmine.createSpyObj<ApiErrorService>('ApiErrorService', ['normalize']);

    routineService.getRoutineExercises.and.returnValue(of([item1]));
    routineService.findMyRoutineById.and.returnValue(of(routine));
    alertService.showSuccess.and.returnValue(Promise.resolve());
    apiErrorService.normalize.and.callFake((error: unknown) => error as ApiError);

    await TestBed.configureTestingModule({
      imports: [RoutineExercisesComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: RoutineService, useValue: routineService },
        {
          provide: ExerciseService,
          useValue: {
            getExercises: () => of({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }),
            getSlug: () => of(null),
          } as unknown as ExerciseService,
        },
        {
          provide: MuscleService,
          useValue: {
            getAllActiveMuscles: () => of([]),
            getMuscles: () => of({ items: [], page: 1, pageSize: 100, totalCount: 0, totalPages: 0 }),
          } as unknown as MuscleService,
        },
        {
          provide: ExerciseAnimationService,
          useValue: { entry: () => of(null) } as unknown as ExerciseAnimationService,
        },
        { provide: AlertService, useValue: alertService },
        { provide: ApiErrorService, useValue: apiErrorService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ routineId: 'routine-1' }),
              data: { routineMode: 'edit' },
            },
          },
        },
      ],
    }).compileComponents();

    navigationState = null;

    fixture = TestBed.createComponent(RoutineExercisesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    navigationState = null;
  });

  function text(element: HTMLElement): string {
    return (element.textContent ?? '').replace(/\s+/g, ' ');
  }

  it('muestra la barra de edición con nombre del DTO y frecuencia del fallback', () => {
    const content = text(fixture.nativeElement as HTMLElement);
    const context = TestBed.inject(TopbarContextService).context();

    expect(context?.title).toBe('Ejercicios de la rutina');
    expect(content).toContain('Edición');
    expect(content).toContain('Empuje');
    expect(content).toContain('Cada 3 días');
    expect(content).not.toContain('Finalizar edición');
    expect(content).not.toContain('Finalizar');
    expect(routineService.findMyRoutineById).toHaveBeenCalledOnceWith('routine-1');
  });

  it('publica el contexto de edición con vuelta al paso 1 (ANG-030)', () => {
    const context = TestBed.inject(TopbarContextService).context();
    const element = fixture.nativeElement as HTMLElement;

    expect(context).toEqual({
      title: 'Ejercicios de la rutina',
      backLink: '/routines/edit/routine-1',
      backLabel: 'Volver al paso 1 de la edición',
    });
    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(element.querySelector('.routine-exercises__toolbar')).not.toBeNull();
  });

  it('expone el enlace de vuelta al paso 1 de la edición (ANG-011)', () => {
    expect(component.backLink).toBe('/routines/edit/routine-1');
    expect(component.backLabel).toBe('Volver al paso 1 de la edición');
  });

  it('integra el stepper de 2 pasos con «Rutina» completado y enlazado y «Ejercicios» actual (ANG-031)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const stepper = element.querySelector(
      '.routine-exercises__toolbar app-routine-stepper',
    ) as HTMLElement;

    expect(stepper).not.toBeNull();
    const steps = Array.from(stepper.querySelectorAll('.routine-stepper__step'));
    expect(steps.length).toBe(2);
    expect(steps[0].textContent).toContain('Rutina');
    expect(steps[0].hasAttribute('aria-current')).toBeFalse();
    expect(steps[0].querySelector('a')?.getAttribute('aria-label')).toBe(
      'Ir a Rutina. Paso 1 de 2, completado',
    );
    expect(steps[1].textContent).toContain('Ejercicios');
    expect(steps[1].textContent).toContain('Paso 2 de 2, actual');
    expect(steps[1].getAttribute('aria-current')).toBe('step');
    expect(steps[1].querySelector('a')).toBeNull();
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelectorAll('.routine-stepper__step--upcoming').length).toBe(0);
    expect(
      Array.from(stepper.querySelectorAll('.routine-stepper__label')).map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(['Rutina', 'Ejercicios']);
    expect(stepper.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(1);

    const link = stepper.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/routines/edit/routine-1');
    expect(link.getAttribute('aria-label')).toBe('Ir a Rutina. Paso 1 de 2, completado');
    expect(steps[0].contains(link)).toBeTrue();
    expect(component.routineStepLink).toBe('/routines/edit/routine-1');
    expect(component.exercisesStepLink).toBeNull();
    expect(element.textContent).not.toContain('Finalizar');

    // Con el panel abierto aparece el paso 3; «Rutina» sigue enlazada y
    // «Ejercicios» pasa a ser un botón que cierra el panel (ANG-035/D4(a)).
    component.openAddPanel();
    fixture.detectChanges();
    expect(component.routineStepLink).toBe('/routines/edit/routine-1');
    expect(component.currentStep).toBe(3);
    const openSteps = Array.from(stepper.querySelectorAll('.routine-stepper__step'));
    expect(openSteps.length).toBe(3);
    expect(openSteps[2].textContent).toContain('Ejercicio');
    expect(openSteps[2].textContent).toContain('Paso 3 de 3, actual');
    expect(stepper.querySelectorAll('a').length).toBe(1);
    expect((stepper.querySelector('a') as HTMLAnchorElement).getAttribute('href')).toBe(
      '/routines/edit/routine-1',
    );
    expect(openSteps[1].querySelector('button')).not.toBeNull();
    expect(openSteps[1].querySelector('a')).toBeNull();
    expect(openSteps[2].querySelectorAll('a, button').length).toBe(0);
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicio');
  });

  it('muestra «Ejercicio» con el picker o el formulario abiertos y vuelve a 2 pasos al cerrar (ANG-031/D6)', () => {
    const stepper = fixture.nativeElement.querySelector(
      '.routine-exercises__toolbar app-routine-stepper',
    ) as HTMLElement;

    // Cerrado: 2 pasos, sin «Ejercicio» en el DOM.
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(2);
    expect(
      Array.from(stepper.querySelectorAll('.routine-stepper__label')).map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(['Rutina', 'Ejercicios']);
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicios');
    expect(stepper.querySelectorAll('a').length).toBe(1);

    component.openAddPanel();
    fixture.detectChanges();
    expect(component.panelMode).toBe('catalog');
    expect(component.currentStep).toBe(3);
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(3);
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicio');
    // «Rutina» enlaza en edición y «Ejercicios» es la acción que cierra el panel.
    expect(stepper.querySelectorAll('a').length).toBe(1);
    expect(stepper.querySelectorAll('button').length).toBe(1);

    component.onExerciseSelected(exercise);
    fixture.detectChanges();
    expect(component.panelMode).toBe('create');
    expect(component.currentStep).toBe(3);
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(3);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicio');
    expect(stepper.querySelectorAll('a').length).toBe(1);
    expect(stepper.querySelectorAll('button').length).toBe(1);

    component.onEdit(item1);
    fixture.detectChanges();
    expect(component.panelMode).toBe('edit');
    expect(component.currentStep).toBe(3);
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(3);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicio');
    expect(stepper.querySelectorAll('a').length).toBe(1);
    expect(stepper.querySelectorAll('button').length).toBe(1);

    component.closePanel();
    fixture.detectChanges();
    expect(component.panelMode).toBe('closed');
    expect(component.currentStep).toBe(2);
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(2);
    expect(
      Array.from(stepper.querySelectorAll('.routine-stepper__label')).map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(['Rutina', 'Ejercicios']);
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicios');
    expect(stepper.querySelectorAll('a').length).toBe(1);
    const [firstStep, secondStep] = Array.from(
      stepper.querySelectorAll('.routine-stepper__step'),
    ) as HTMLElement[];
    expect(secondStep.getAttribute('aria-current')).toBe('step');
    expect(firstStep.querySelector('a')).not.toBeNull();
  });

  it('desde el paso 3 en edición «Rutina» enlaza y «Ejercicios» cierra el panel con foco estable (ANG-035)', () => {
    component.onEdit(item1);
    fixture.detectChanges();
    expect(component.panelMode).toBe('edit');

    const stepper = fixture.nativeElement.querySelector(
      '.routine-exercises__toolbar app-routine-stepper',
    ) as HTMLElement;
    const [first, second, third] = Array.from(
      stepper.querySelectorAll('.routine-stepper__step'),
    ) as HTMLElement[];

    expect(component.routineStepLink).toBe('/routines/edit/routine-1');
    expect((first.querySelector('a') as HTMLAnchorElement).getAttribute('href')).toBe(
      '/routines/edit/routine-1',
    );
    expect(second.querySelector('button')).not.toBeNull();
    expect(third.querySelectorAll('a, button').length).toBe(0);

    const router = TestBed.inject(Router);
    const urlBefore = router.url;

    (second.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(component.panelMode).toBe('closed');
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(2);
    expect(router.url).toBe(urlBefore);

    const fab = fixture.nativeElement.querySelector(
      '.routine-exercises__fab',
    ) as HTMLButtonElement;
    expect(fab).not.toBeNull();
    expect(document.activeElement).toBe(fab);
    expect(document.activeElement).not.toBe(document.body);
    (document.activeElement as HTMLElement | null)?.blur();
  });

  it('con saving en edición no enlaza «Rutina» ni cierra el panel (ANG-035)', () => {
    component.onEdit(item1);
    component.saving = true;
    fixture.detectChanges();

    const stepper = fixture.nativeElement.querySelector(
      '.routine-exercises__toolbar app-routine-stepper',
    ) as HTMLElement;
    const second = stepper.querySelectorAll('.routine-stepper__step')[1] as HTMLElement;
    const button = second.querySelector('button') as HTMLButtonElement;

    expect(component.routineStepLink).toBeNull();
    expect(stepper.querySelectorAll('a').length).toBe(0);
    expect(button.disabled).toBeTrue();

    button.click();
    fixture.detectChanges();

    expect(component.panelMode).toBe('edit');
  });

  it('conserva frequencyType = 3 del estado de navegación', () => {
    navigationState = {
      routineName: 'Rutina libre',
      description: 'Sin patrón fijo',
      frequencyType: 3,
      daysOfWeek: null,
      intervalDays: null,
    };
    routineService.findMyRoutineById.calls.reset();

    const stateFixture = TestBed.createComponent(RoutineExercisesComponent);
    stateFixture.detectChanges();

    const content = text(stateFixture.nativeElement as HTMLElement);
    expect(content).toContain('Rutina libre');
    expect(content).toContain('Ocasional');
    expect(routineService.findMyRoutineById).not.toHaveBeenCalled();
  });

  it('si el fallback falla mantiene el nombre del DTO y no inventa frecuencia', () => {
    routineService.findMyRoutineById.and.returnValue(
      throwError(() => new ApiError('Error interno', 'server', 500)),
    );

    const fallbackFixture = TestBed.createComponent(RoutineExercisesComponent);
    fallbackFixture.detectChanges();

    const header = fallbackFixture.nativeElement.querySelector(
      '.routine-exercises__subtitle',
    ) as HTMLElement;
    expect(header.textContent).toContain('Empuje');
    expect(header.textContent).not.toContain('Cada');
    expect(header.textContent).not.toContain('Ocasional');
  });
});

describe('RoutineExercisesComponent (reordenación ANG-013)', () => {
  let fixture: ComponentFixture<RoutineExercisesComponent>;
  let component: RoutineExercisesComponent;
  let routineService: jasmine.SpyObj<RoutineService>;
  let alertService: jasmine.SpyObj<AlertService>;
  let apiErrorService: jasmine.SpyObj<ApiErrorService>;
  let reorderSubject: Subject<string>;

  beforeEach(async () => {
    navigationState = null;
    spyOnProperty(window.history, 'state', 'get').and.callFake(() => navigationState);

    reorderSubject = new Subject<string>();
    routineService = jasmine.createSpyObj<RoutineService>('RoutineService', [
      'getRoutineExercises',
      'addRoutineExercise',
      'updateRoutineExercise',
      'deleteRoutineExercise',
      'findMyRoutineById',
      'reorderRoutineExercises',
    ]);
    alertService = jasmine.createSpyObj<AlertService>('AlertService', [
      'showSuccess',
      'showBusiness',
    ]);
    apiErrorService = jasmine.createSpyObj<ApiErrorService>('ApiErrorService', ['normalize']);

    routineService.getRoutineExercises.and.returnValue(of([item1, item2, item3]));
    routineService.reorderRoutineExercises.and.returnValue(reorderSubject.asObservable());
    routineService.deleteRoutineExercise.and.returnValue(of('re-1'));
    routineService.addRoutineExercise.and.returnValue(of('re-4'));
    routineService.findMyRoutineById.and.returnValue(of(null));
    alertService.showSuccess.and.returnValue(Promise.resolve());
    apiErrorService.normalize.and.callFake((error: unknown) => error as ApiError);

    await TestBed.configureTestingModule({
      imports: [RoutineExercisesComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: RoutineService, useValue: routineService },
        {
          provide: ExerciseService,
          useValue: {
            getExercises: () => of({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }),
            getSlug: () => of(null),
          } as unknown as ExerciseService,
        },
        {
          provide: MuscleService,
          useValue: {
            getAllActiveMuscles: () => of([]),
            getMuscles: () => of({ items: [], page: 1, pageSize: 100, totalCount: 0, totalPages: 0 }),
          } as unknown as MuscleService,
        },
        {
          provide: ExerciseAnimationService,
          useValue: { entry: () => of(null) } as unknown as ExerciseAnimationService,
        },
        { provide: AlertService, useValue: alertService },
        { provide: ApiErrorService, useValue: apiErrorService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ routineId: 'routine-1' }),
              data: {},
            },
          },
        },
      ],
    }).compileComponents();

    // El resumen de navegación se fija justo antes de crear el componente.
    navigationState = {
      routineName: 'Empuje',
      frequencyType: 2,
      daysOfWeek: null,
      intervalDays: 3,
    };

    fixture = TestBed.createComponent(RoutineExercisesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    navigationState = null;
  });

  function announcement(): string {
    return (
      (fixture.nativeElement.querySelector('.routine-exercises__announcement') as HTMLElement)
        ?.textContent ?? ''
    ).trim();
  }

  function list(): HTMLElement {
    return fixture.nativeElement.querySelector('.routine-exercises__list') as HTMLElement;
  }

  function ids(): string[] {
    return component.exercises.map((item) => item.id);
  }

  function setItemMidpoints(tops: readonly number[]): void {
    const items = Array.from(
      fixture.nativeElement.querySelectorAll('.routine-exercises__item'),
    ) as HTMLElement[];
    items.forEach((item, index) => {
      const top = tops[index] ?? 0;
      const rect = {
        top: top - 10,
        bottom: top + 10,
        height: 20,
        left: 0,
        right: 0,
        width: 0,
        x: 0,
        y: top - 10,
        toJSON: () => ({}),
      } as DOMRect;
      const existing = item.getBoundingClientRect as jasmine.Spy;

      if (jasmine.isSpy(existing)) {
        existing.and.returnValue(rect);
      } else {
        spyOn(item, 'getBoundingClientRect').and.returnValue(rect);
      }
    });
  }

  function startDrag(id = 're-1', clientY = 120): void {
    component.onReorderStart({ id, clientY, pointerId: 1 });
  }

  function dropAfterMove(clientY = 250): void {
    startDrag();
    component.onReorderMove(clientY);
    component.onReorderEnd();
  }

  function sentPayload(): ReorderRoutineExercisesRequest {
    return routineService.reorderRoutineExercises.calls.mostRecent()
      .args[1] as ReorderRoutineExercisesRequest;
  }

  it('no muestra el cuadro de 6 puntos y sí la pista de arrastre con 2+ ejercicios', () => {
    const handles = fixture.nativeElement.querySelectorAll('.routine-exercise-card__handle');
    const hint = fixture.nativeElement.querySelector(
      '.routine-exercises__reorder-hint',
    ) as HTMLElement | null;
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(handles.length).toBe(0);
    expect(hint).not.toBeNull();
    expect(hint?.tagName).toBe('P');
    expect(hint?.textContent).toContain(
      'Mantén pulsada una tarjeta unos instantes para cambiar el orden; si deslizas, solo haces scroll',
    );
    expect(text).toContain('Orden 1 de 3');
    expect(text).toContain('Orden 2 de 3');
    expect(text).toContain('Orden 3 de 3');
  });

  it('las tarjetas usan touch-action pan-y y la lista/cabecera conservan el scroll', () => {
    const surfaces = Array.from(
      fixture.nativeElement.querySelectorAll('.routine-exercise-card__surface'),
    ) as HTMLElement[];
    expect(surfaces.length).toBe(3);
    for (const surface of surfaces) {
      expect(getComputedStyle(surface).touchAction).toBe('pan-y');
    }

    const listElement = fixture.nativeElement.querySelector(
      '.routine-exercises__list',
    ) as HTMLElement;
    const header = fixture.nativeElement.querySelector(
      '.routine-exercises__toolbar',
    ) as HTMLElement;

    expect(getComputedStyle(listElement).touchAction).not.toBe('none');
    expect(getComputedStyle(header).touchAction).not.toBe('none');
  });

  it('con un solo ejercicio la tarjeta no bloquea el scroll (touch-action pan-y)', () => {
    routineService.getRoutineExercises.and.returnValue(of([item1]));
    const oneFixture = TestBed.createComponent(RoutineExercisesComponent);
    oneFixture.detectChanges();

    const surface = oneFixture.nativeElement.querySelector(
      '.routine-exercise-card__surface',
    ) as HTMLElement | null;
    expect(surface).not.toBeNull();
    expect(getComputedStyle(surface as HTMLElement).touchAction).toBe('pan-y');
  });

  it('no muestra pista ni indicador con 0 o 1 ejercicios', () => {
    routineService.getRoutineExercises.and.returnValue(of([]));
    const emptyFixture = TestBed.createComponent(RoutineExercisesComponent);
    emptyFixture.detectChanges();

    expect(
      emptyFixture.nativeElement.querySelector('.routine-exercises__reorder-hint'),
    ).toBeNull();
    expect(
      emptyFixture.nativeElement.querySelectorAll('.routine-exercise-card__surface').length,
    ).toBe(0);

    routineService.getRoutineExercises.and.returnValue(of([item1]));
    const oneFixture = TestBed.createComponent(RoutineExercisesComponent);
    oneFixture.detectChanges();

    expect(
      oneFixture.nativeElement.querySelectorAll('.routine-exercise-card__handle').length,
    ).toBe(0);
    expect(
      oneFixture.nativeElement.querySelector('.routine-exercises__reorder-hint'),
    ).toBeNull();
    expect(oneFixture.nativeElement.textContent).toContain('Orden 1 de 1');
  });

  it('ordena defensivamente al cargar por order y desempata por id', () => {
    routineService.getRoutineExercises.and.returnValue(
      of([
        { ...item3, order: 2 },
        { ...item1, order: 2 },
        { ...item2, order: 1 },
      ]),
    );
    const orderedFixture = TestBed.createComponent(RoutineExercisesComponent);
    orderedFixture.detectChanges();

    const ordered = orderedFixture.componentInstance.exercises;
    expect(ordered.map((item) => item.id)).toEqual(['re-2', 're-1', 're-3']);
    expect(ordered.map((item) => item.order)).toEqual([1, 2, 3]);
  });

  it('reordena en vivo sin enviar la petición hasta soltar', () => {
    setItemMidpoints([100, 200, 300]);

    startDrag();
    component.onReorderMove(250);
    fixture.detectChanges();

    expect(ids()).toEqual(['re-2', 're-1', 're-3']);
    expect(routineService.reorderRoutineExercises).not.toHaveBeenCalled();
    expect(component.savingOrder).toBeFalse();
  });

  it('al soltar envía una sola petición con la lista completa 1..n', () => {
    setItemMidpoints([100, 200, 300]);

    dropAfterMove(250);
    fixture.detectChanges();

    expect(routineService.reorderRoutineExercises).toHaveBeenCalledTimes(1);
    expect(routineService.reorderRoutineExercises.calls.mostRecent().args[0]).toBe('routine-1');
    expect(sentPayload()).toEqual({
      items: [
        { routineExerciseId: 're-2', order: 1 },
        { routineExerciseId: 're-1', order: 2 },
        { routineExerciseId: 're-3', order: 3 },
      ],
    });
    expect(component.savingOrder).toBeTrue();
    expect(list().getAttribute('aria-busy')).toBe('true');
    expect(announcement()).toContain('Guardando orden…');
  });

  it('con 200 confirma el orden, anuncia y no abre modal', () => {
    setItemMidpoints([100, 200, 300]);
    dropAfterMove(250);

    reorderSubject.next('routine-1');
    reorderSubject.complete();
    fixture.detectChanges();

    expect(component.savingOrder).toBeFalse();
    expect(component.exercises.map((item) => item.id)).toEqual(['re-2', 're-1', 're-3']);
    expect(component.exercises.map((item) => item.order)).toEqual([1, 2, 3]);
    expect(announcement()).toBe('Orden guardado.');
    expect(list().getAttribute('aria-busy')).toBeNull();
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(alertService.showBusiness).not.toHaveBeenCalled();
  });

  it('la reordenación no escribe el anuncio de guardado (ANG-034)', () => {
    setItemMidpoints([100, 200, 300]);
    dropAfterMove(250);

    reorderSubject.next('routine-1');
    reorderSubject.complete();
    fixture.detectChanges();

    expect(announcement()).toBe('Orden guardado.');
    const saveRegion = fixture.nativeElement.querySelector(
      '.routine-exercises__save-announcement',
    ) as HTMLElement;
    expect(saveRegion).not.toBeNull();
    expect(saveRegion.textContent?.trim()).toBe('');
    expect(alertService.showSuccess).not.toHaveBeenCalled();
  });

  it('soltar en la misma posición no envía petición', () => {
    startDrag();
    component.onReorderEnd();
    fixture.detectChanges();

    expect(routineService.reorderRoutineExercises).not.toHaveBeenCalled();
    expect(component.savingOrder).toBeFalse();
    expect(announcement()).toBe('');
  });

  it('cancelar restaura la instantánea sin petición', () => {
    setItemMidpoints([100, 200, 300]);
    startDrag();
    component.onReorderMove(250);
    expect(ids()).toEqual(['re-2', 're-1', 're-3']);

    component.onReorderCancel();
    fixture.detectChanges();

    expect(ids()).toEqual(['re-1', 're-2', 're-3']);
    expect(routineService.reorderRoutineExercises).not.toHaveBeenCalled();
    expect(announcement()).toBe('Movimiento cancelado.');
  });

  it('cierra la acción de swipe e ignora un segundo arrastre mientras guarda', () => {
    setItemMidpoints([100, 200, 300]);
    component.onOpenExerciseActionChange('re-2', 'edit');

    startDrag();
    expect(component.openExerciseActionFor('re-2')).toBeNull();

    component.onReorderMove(250);
    component.onReorderEnd();
    expect(component.savingOrder).toBeTrue();

    startDrag('re-2', 200);
    expect(component.draggingId).toBeNull();
    expect(routineService.reorderRoutineExercises).toHaveBeenCalledTimes(1);
  });

  it('un 400 de validación hace rollback y muestra el detalle inline sin modal', () => {
    routineService.reorderRoutineExercises.and.returnValue(
      throwError(
        () =>
          new ApiError('Errores de validación', 'validation', 400, [
            'El orden debe ser mayor o igual a 1',
          ]),
      ),
    );
    setItemMidpoints([100, 200, 300]);

    dropAfterMove(250);
    fixture.detectChanges();

    expect(ids()).toEqual(['re-1', 're-2', 're-3']);
    expect(component.orderError).toBe('El orden debe ser mayor o igual a 1');
    expect(component.savingOrder).toBeFalse();
    expect(alertService.showBusiness).not.toHaveBeenCalled();
    expect(alertService.showSuccess).not.toHaveBeenCalled();
  });

  it('un 400 de validación sin errors[] usa un mensaje genérico', () => {
    routineService.reorderRoutineExercises.and.returnValue(
      throwError(() => new ApiError('Errores de validación', 'validation', 400, [])),
    );
    setItemMidpoints([100, 200, 300]);

    dropAfterMove(250);
    fixture.detectChanges();

    expect(component.orderError).toBe('No se pudo guardar el orden. Se restauró el orden anterior.');
    expect(ids()).toEqual(['re-1', 're-2', 're-3']);
  });

  it('un 400 de negocio hace rollback, muestra showBusiness y sugiere recargar', () => {
    const businessError = new ApiError(
      'La lista debe incluir todos los ejercicios de la rutina',
      'business',
      400,
    );
    routineService.reorderRoutineExercises.and.returnValue(throwError(() => businessError));
    setItemMidpoints([100, 200, 300]);

    dropAfterMove(250);
    fixture.detectChanges();

    expect(ids()).toEqual(['re-1', 're-2', 're-3']);
    expect(alertService.showBusiness).toHaveBeenCalledOnceWith(businessError);
    expect(component.orderReloadSuggested).toBeTrue();
    expect(component.orderError).not.toContain('La lista debe incluir');
    expect(component.canRetryOrder).toBeTrue();
  });

  it('401 hace rollback sin modal local', () => {
    routineService.reorderRoutineExercises.and.returnValue(
      throwError(() => new ApiError('No autorizado', 'unauthorized', 401)),
    );
    setItemMidpoints([100, 200, 300]);

    dropAfterMove(250);
    fixture.detectChanges();

    expect(ids()).toEqual(['re-1', 're-2', 're-3']);
    expect(component.orderError).toBe('');
    expect(component.orderAnnouncement).toContain('sesión no es válida');
    expect(alertService.showBusiness).not.toHaveBeenCalled();
  });

  it('403/404/500/red hacen rollback y dejan el canal global al interceptor', () => {
    const scenarios: ApiError[] = [
      new ApiError('Acceso denegado', 'forbidden', 403),
      new ApiError('Recurso no encontrado', 'notFound', 404),
      new ApiError('Error interno', 'server', 500),
      new ApiError('No se pudo conectar con el servidor', 'network', 0),
    ];

    for (const scenario of scenarios) {
      routineService.reorderRoutineExercises.and.returnValue(throwError(() => scenario));
      component.exercises = [item1, item2, item3];
      component.orderError = '';
      setItemMidpoints([100, 200, 300]);

      dropAfterMove(250);
      fixture.detectChanges();

      expect(ids()).toEqual(['re-1', 're-2', 're-3']);
      expect(component.orderError).toBe(
        'No se pudo guardar el orden. Se restauró el orden anterior.',
      );
      expect(component.savingOrder).toBeFalse();
      expect(alertService.showBusiness).not.toHaveBeenCalled();
    }
  });

  it('reintentar reenvía exactamente el mismo payload una vez y aplica el orden pendiente', () => {
    const failure = new ApiError('Error interno', 'server', 500);
    routineService.reorderRoutineExercises.and.returnValues(
      throwError(() => failure),
      of('routine-1'),
    );
    setItemMidpoints([100, 200, 300]);

    dropAfterMove(250);
    const firstPayload = sentPayload();
    expect(component.canRetryOrder).toBeTrue();

    component.retryOrder();
    fixture.detectChanges();

    expect(routineService.reorderRoutineExercises).toHaveBeenCalledTimes(2);
    expect(routineService.reorderRoutineExercises.calls.mostRecent().args[1]).toEqual(firstPayload);
    expect(component.exercises.map((item) => item.id)).toEqual(['re-2', 're-1', 're-3']);
    expect(component.savingOrder).toBeFalse();
    expect(component.orderError).toBe('');
    expect(announcement()).toBe('Orden guardado.');
  });

  it('un movimiento nuevo invalida el reintento pendiente', () => {
    routineService.reorderRoutineExercises.and.returnValue(
      throwError(() => new ApiError('Error interno', 'server', 500)),
    );
    setItemMidpoints([100, 200, 300]);
    dropAfterMove(250);
    expect(component.canRetryOrder).toBeTrue();

    // La lista se reconstruye para medir de nuevo antes del segundo gesto.
    component.orderError = '';
    startDrag();
    component.onReorderCancel();

    expect(component.canRetryOrder).toBeFalse();
  });

  it('recargar limpia pendiente/error y vuelve a pedir la lista', () => {
    routineService.reorderRoutineExercises.and.returnValue(
      throwError(() => new ApiError('Error interno', 'server', 500)),
    );
    setItemMidpoints([100, 200, 300]);
    dropAfterMove(250);
    expect(component.orderError).not.toBe('');

    routineService.getRoutineExercises.calls.reset();
    component.reloadOrderList();
    fixture.detectChanges();

    expect(routineService.getRoutineExercises).toHaveBeenCalledOnceWith('routine-1');
    expect(component.orderError).toBe('');
    expect(component.canRetryOrder).toBeFalse();
  });

  it('si la composición cambia durante la petición descarta el resultado y recarga', () => {
    setItemMidpoints([100, 200, 300]);
    dropAfterMove(250);

    component.requestDelete(item1);
    component.confirmDelete();
    fixture.detectChanges();
    expect(ids()).toEqual(['re-2', 're-3']);

    routineService.getRoutineExercises.calls.reset();
    reorderSubject.next('routine-1');
    reorderSubject.complete();
    fixture.detectChanges();

    expect(routineService.getRoutineExercises).toHaveBeenCalledOnceWith('routine-1');
    expect(component.savingOrder).toBeFalse();
    expect(component.canRetryOrder).toBeFalse();
    expect(component.orderAnnouncement).toContain('La lista cambió');
  });

  it('el alta reindexa en local e invalida el pendiente sin enviar orden', () => {
    component.openAddPanel();
    component.onExerciseSelected(exercise);
    component.onSave({ sets: 3, repetitions: 10, weight: 50, restTimeSeconds: 90 });
    fixture.detectChanges();

    expect(component.exercises.map((item) => item.order)).toEqual([1, 2, 3, 4]);
    expect(routineService.reorderRoutineExercises).not.toHaveBeenCalled();
    expect(component.canRetryOrder).toBeFalse();
  });
});


