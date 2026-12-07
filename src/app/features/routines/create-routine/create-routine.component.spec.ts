import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
  withDisabledInitialNavigation,
} from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiError } from '../../../core/errors/api-error.model';
import { Routine } from '../../../core/models/routine.model';
import { RoutineService } from '../../../core/services/routine.service';
import { ThemeService } from '../../../core/services/theme.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { CreateRoutineComponent } from './create-routine.component';

/**
 * Estado de navegación simulado. No se usa la API real de `history` porque
 * Chrome ignora silenciosamente `replaceState` a partir de 200 llamadas en
 * pocos segundos, lo que hacía la suite no determinista.
 */
let navigationState: unknown = null;

/**
 * Spec de la creación de rutinas — ANG-008.
 *
 * Cubre validaciones, payloads de los tres tipos de programación, carga,
 * éxito, 400 inline, 409 de negocio y presencia del toggle de tema.
 */
describe('CreateRoutineComponent', () => {
  let fixture: ComponentFixture<CreateRoutineComponent>;
  let component: CreateRoutineComponent;
  let routineService: jasmine.SpyObj<RoutineService>;
  let alertService: jasmine.SpyObj<AlertService>;
  let router: Router;

  beforeEach(async () => {
    navigationState = null;
    spyOnProperty(window.history, 'state', 'get').and.callFake(() => navigationState);

    routineService = jasmine.createSpyObj<RoutineService>('RoutineService', [
      'createRoutine',
      'updateRoutine',
      'findMyRoutineById',
    ]);
    alertService = jasmine.createSpyObj<AlertService>('AlertService', [
      'showBusiness',
      'showSuccess',
    ]);
    alertService.showSuccess.and.returnValue(Promise.resolve());
    routineService.findMyRoutineById.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      imports: [CreateRoutineComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: RoutineService, useValue: routineService },
        { provide: AlertService, useValue: alertService },
        { provide: ThemeService, useValue: { theme$: of('light'), toggleTheme: () => undefined } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CreateRoutineComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  function fillName(name: string): void {
    component.onFieldChange('name', name);
    fixture.detectChanges();
  }

  function selectFrequency(value: 'none' | 1 | 2): void {
    component.form.controls.frequencyType.setValue(value);
    fixture.detectChanges();
  }

  it('renderiza el formulario sin cabecera interna (ANG-030)', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.create-routine__header')).toBeNull();
    expect(element.querySelector('.create-routine__back')).toBeNull();
    expect(element.querySelector('.create-routine__title')).toBeNull();
    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(element.querySelector('input[name="name"]')).toBeTruthy();
    expect(element.querySelector('textarea[name="description"]')).toBeNull();
    expect(element.querySelectorAll('input[type="radio"]').length).toBe(3);
  });

  it('publica el contexto de creación en la franja (ANG-030)', () => {
    expect(TestBed.inject(TopbarContextService).context()).toEqual({
      title: 'Crear rutina',
      backLink: '/routines',
      backLabel: 'Volver a rutinas',
    });
  });

  it('no renderiza el hero ni la mascota; el título vive en la franja (ANG-027/ANG-030)', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.create-routine__hero')).toBeNull();
    expect(element.querySelector('.create-routine__hero-kicker')).toBeNull();
    expect(element.querySelector('.create-routine__hero-text')).toBeNull();
    expect(element.querySelector('.create-routine__mascot')).toBeNull();
    expect(element.querySelector('img[src*="mascot-thumbs-up"]')).toBeNull();
    expect(element.textContent).not.toContain('Organiza tu entrenamiento');
    expect(element.querySelector('h1')).toBeNull();
    expect(TestBed.inject(TopbarContextService).context()?.title).toBe('Crear rutina');
  });

  it('no aplica el modificador de compactación de edición y conserva el formulario (ANG-028)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const section = element.querySelector('.create-routine') as HTMLElement;

    expect(section).not.toBeNull();
    expect(section.classList.contains('create-routine--edit')).toBeFalse();
    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(TestBed.inject(TopbarContextService).context()?.title).toBe('Crear rutina');
    expect(element.querySelector('input[name="name"]')).toBeTruthy();
    expect(element.querySelectorAll('input[type="radio"]').length).toBe(3);
    expect(element.querySelector('textarea[name="description"]')).toBeNull();
  });

  it('integra el stepper de 2 pasos con «Rutina» actual y «Ejercicios» pendiente, sin enlace en creación (ANG-031)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const section = element.querySelector('.create-routine') as HTMLElement;
    const stepper = element.querySelector(
      '.create-routine__stepper',
    ) as HTMLElement;

    expect(stepper).not.toBeNull();
    expect(section.firstElementChild).toBe(stepper);
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(2);
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Rutina');
    expect(stepper.textContent).not.toContain('Datos');
    expect(
      Array.from(stepper.querySelectorAll('.routine-stepper__label')).map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(['Rutina', 'Ejercicios']);
    expect(stepper.textContent).toContain('Paso 1 de 2, actual');
    expect(stepper.textContent).toContain('Paso 2 de 2, pendiente');
    expect(stepper.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(0);
    expect(component.exercisesStepLink).toBeNull();
    expect(element.querySelectorAll('h1').length).toBe(0);
  });

  it('expone el formulario como región desplazable accesible (ANG-024)', () => {
    const region = fixture.nativeElement.querySelector(
      '.create-routine__scroll',
    ) as HTMLElement;

    expect(region).not.toBeNull();
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe('Formulario de rutina');
    expect(region.hasAttribute('appScrollableRegion')).toBeTrue();
  });

  it('no envía con nombre vacío y muestra el error inline', () => {
    component.onSubmit();
    fixture.detectChanges();

    expect(routineService.createRoutine).not.toHaveBeenCalled();
    expect(component.showFieldError('name')).toBeTrue();
    expect(component.fieldMessage('name')).toBe('El nombre de la rutina es obligatorio');
  });

  it('rechaza nombre solo con espacios y nombre de más de 100', () => {
    fillName('   ');
    component.onSubmit();
    fixture.detectChanges();
    expect(component.fieldMessage('name')).toBe(
      'El nombre de la rutina no puede ser solo espacios',
    );

    fillName('a'.repeat(101));
    component.onSubmit();
    fixture.detectChanges();
    expect(component.fieldMessage('name')).toContain('máximo 100');
  });

  it('envía solo el nombre cuando no hay programación', async () => {
    routineService.createRoutine.and.returnValue(of('guid-1'));
    fillName('Rutina libre');

    component.onSubmit();
    await fixture.whenStable();

    expect(routineService.createRoutine).toHaveBeenCalledOnceWith({ name: 'Rutina libre' });
    expect(alertService.showSuccess).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(
      ['/routines', 'new', 'guid-1', 'exercises'],
      {
        state: {
          routineName: 'Rutina libre',
          frequencyType: null,
          daysOfWeek: null,
          intervalDays: null,
        },
      },
    );
  });

  it('envía días específicos en orden canónico', () => {
    routineService.createRoutine.and.returnValue(of('guid-2'));
    fillName('Pecho y tríceps');
    selectFrequency(1);
    component.form.controls.days.setValue(['Thursday', 'Monday']);

    component.onSubmit();

    expect(routineService.createRoutine).toHaveBeenCalledOnceWith({
      name: 'Pecho y tríceps',
      frequencyType: 1,
      daysOfWeek: 'Monday,Thursday',
    });
  });

  it('exige al menos un día cuando se elige días específicos', () => {
    fillName('Pecho');
    selectFrequency(1);

    component.onSubmit();
    fixture.detectChanges();

    expect(routineService.createRoutine).not.toHaveBeenCalled();
    expect(component.showFieldError('days')).toBeTrue();
    expect(component.fieldMessage('days')).toBe('Selecciona al menos un día de la semana');
  });

  it('envía intervalDays cuando se elige cada X días', () => {
    routineService.createRoutine.and.returnValue(of('guid-3'));
    fillName('Full body');
    selectFrequency(2);
    component.onFieldChange('intervalDays', '3');

    component.onSubmit();

    expect(routineService.createRoutine).toHaveBeenCalledOnceWith({
      name: 'Full body',
      frequencyType: 2,
      intervalDays: 3,
    });
  });

  it('rechaza intervalos menores que 2', () => {
    fillName('Full body');
    selectFrequency(2);
    component.onFieldChange('intervalDays', '1');

    component.onSubmit();
    fixture.detectChanges();

    expect(routineService.createRoutine).not.toHaveBeenCalled();
    expect(component.showFieldError('intervalDays')).toBeTrue();
    expect(component.fieldMessage('intervalDays')).toContain('mayor o igual a 2');
  });

  it('muestra el 400 de validación inline', () => {
    routineService.createRoutine.and.returnValue(
      throwError(
        () =>
          new ApiError('Errores de validación', 'validation', 400, [
            'El nombre de la rutina es obligatorio',
          ]),
      ),
    );
    fillName('Válido');

    component.onSubmit();
    fixture.detectChanges();

    expect(component.fieldMessage('name')).toBe('El nombre de la rutina es obligatorio');
    expect(alertService.showBusiness).not.toHaveBeenCalled();
  });

  it('muestra el 409 de nombre duplicado con el modal de negocio', () => {
    routineService.createRoutine.and.returnValue(
      throwError(() => new ApiError('Ya existe una rutina con ese nombre', 'business', 409)),
    );
    fillName('Pecho');

    component.onSubmit();
    fixture.detectChanges();

    expect(alertService.showBusiness).toHaveBeenCalled();
    expect(alertService.showSuccess).not.toHaveBeenCalled();
  });

  it('bloquea un segundo envío mientras hay una petición en curso', () => {
    routineService.createRoutine.and.returnValue(new Subject<string>());
    fillName('Pecho');

    component.onSubmit();
    component.onSubmit();

    expect(routineService.createRoutine).toHaveBeenCalledTimes(1);
    expect(component.loading).toBeTrue();
  });

  it('limpia el contexto de la franja al destruir la pantalla (ANG-030)', () => {
    const topbar = TestBed.inject(TopbarContextService);
    expect(topbar.context()).not.toBeNull();

    fixture.destroy();

    expect(topbar.context()).toBeNull();
  });
});

describe('CreateRoutineComponent (edición)', () => {
  let fixture: ComponentFixture<CreateRoutineComponent>;
  let component: CreateRoutineComponent;
  let routineService: jasmine.SpyObj<RoutineService>;
  let alertService: jasmine.SpyObj<AlertService>;
  let router: Router;

  const routine: Routine = {
    id: 'routine-1',
    name: 'Empuje',
    description: 'Bloque de fuerza',
    frequencyType: 1,
    daysOfWeek: 'Monday,Thursday',
    intervalDays: null,
  };

  beforeEach(async () => {
    navigationState = null;
    spyOnProperty(window.history, 'state', 'get').and.callFake(() => navigationState);

    routineService = jasmine.createSpyObj<RoutineService>('RoutineService', [
      'createRoutine',
      'updateRoutine',
      'findMyRoutineById',
    ]);
    alertService = jasmine.createSpyObj<AlertService>('AlertService', [
      'showBusiness',
      'showSuccess',
    ]);
    alertService.showSuccess.and.returnValue(Promise.resolve());
    routineService.updateRoutine.and.returnValue(of('routine-1'));
    routineService.findMyRoutineById.and.returnValue(of(routine));

    await TestBed.configureTestingModule({
      imports: [CreateRoutineComponent],
      providers: [
        provideRouter([], withDisabledInitialNavigation()),
        { provide: RoutineService, useValue: routineService },
        { provide: AlertService, useValue: alertService },
        { provide: ThemeService, useValue: { theme$: of('light'), toggleTheme: () => undefined } },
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

    // Se limpia el estado justo antes de crear el componente para que ninguna
    // navegación pendiente de otro spec lo contamine durante el `await`.
    navigationState = null;

    fixture = TestBed.createComponent(CreateRoutineComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  afterEach(() => {
    navigationState = null;
  });

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function selectFrequency(value: 'none' | 1 | 2 | 3): void {
    component.form.controls.frequencyType.setValue(value);
    fixture.detectChanges();
  }

  it('precarga desde el fallback del listado y muestra la UI de edición', () => {
    expect(text()).toContain('Guardar cambios');
    expect(text()).not.toContain('Actualiza tu entrenamiento');
    expect(component.isEditMode).toBeTrue();
    expect(component.preloading).toBeFalse();
    expect(component.loadError).toBeFalse();
    expect(routineService.findMyRoutineById).toHaveBeenCalledOnceWith('routine-1');

    const element = fixture.nativeElement as HTMLElement;
    const name = element.querySelector('input[name="name"]') as HTMLInputElement;
    const description = element.querySelector('textarea[name="description"]') as HTMLTextAreaElement;
    expect(name.value).toBe('Empuje');
    expect(description.value).toBe('Bloque de fuerza');
    expect(component.frequency).toBe(1);
    expect(component.form.controls.days.value).toEqual(['Monday', 'Thursday']);
    expect(element.querySelectorAll('input[type="radio"]').length).toBe(4);
  });

  it('publica el contexto de edición en la franja sin h1 en la página (ANG-030)', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(element.querySelector('.create-routine__header')).toBeNull();
    expect(TestBed.inject(TopbarContextService).context()).toEqual({
      title: 'Editar rutina',
      backLink: '/routines',
      backLabel: 'Volver a rutinas',
    });
  });

  it('no renderiza el hero ni la mascota; el título de edición vive en la franja (ANG-027/ANG-030)', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(TestBed.inject(TopbarContextService).context()?.title).toBe('Editar rutina');
    expect(element.querySelector('.create-routine__hero')).toBeNull();
    expect(element.querySelector('.create-routine__hero-kicker')).toBeNull();
    expect(element.querySelector('.create-routine__hero-text')).toBeNull();
    expect(element.querySelector('.create-routine__mascot')).toBeNull();
    expect(element.querySelector('img[src*="mascot-thumbs-up"]')).toBeNull();
    expect(element.textContent).not.toContain('Actualiza tu entrenamiento');
    expect(element.querySelector('textarea[name="description"]')).toBeTruthy();
  });

  it('aplica el modificador de compactación de edición sin alterar el contexto ni el formulario (ANG-028)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const section = element.querySelector('.create-routine') as HTMLElement;

    expect(section).not.toBeNull();
    expect(section.classList.contains('create-routine--edit')).toBeTrue();
    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(TestBed.inject(TopbarContextService).context()?.title).toBe('Editar rutina');
    expect(element.querySelector('input[name="name"]')).toBeTruthy();
    expect(element.querySelector('textarea[name="description"]')).toBeTruthy();
    expect(element.querySelectorAll('input[type="radio"]').length).toBe(4);
    expect(element.textContent).toContain('Guardar cambios');
  });

  it('integra el stepper de 2 pasos con «Rutina» actual y «Ejercicios» enlazado en edición (ANG-031/D7)', () => {
    const element = fixture.nativeElement as HTMLElement;
    const stepper = element.querySelector(
      '.create-routine__stepper',
    ) as HTMLElement;

    expect(stepper).not.toBeNull();
    expect(stepper.querySelectorAll('.routine-stepper__step').length).toBe(2);
    expect(stepper.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(stepper.querySelector('[aria-current="step"]')?.textContent).toContain('Rutina');
    expect(stepper.textContent).not.toContain('Datos');
    expect(
      Array.from(stepper.querySelectorAll('.routine-stepper__label')).map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(['Rutina', 'Ejercicios']);
    expect(stepper.textContent).toContain('Paso 1 de 2, actual');
    expect(stepper.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(1);

    const link = stepper.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/routines/edit/routine-1/exercises');
    expect(link.getAttribute('aria-label')).toBe('Ir a Ejercicios. Paso 2 de 2, pendiente');
    expect(component.exercisesStepLink).toBe('/routines/edit/routine-1/exercises');
    expect(stepper.querySelectorAll('.routine-stepper__step')[1].querySelector('a')).not.toBeNull();
    expect(element.querySelectorAll('h1').length).toBe(0);
    expect(TestBed.inject(TopbarContextService).context()?.title).toBe('Editar rutina');
  });

  it('precarga desde history.state sin petición adicional', () => {
    // El estado se fija inmediatamente antes de instanciar el componente que lo consume.
    navigationState = { routine };
    routineService.findMyRoutineById.calls.reset();

    const stateFixture = TestBed.createComponent(CreateRoutineComponent);
    stateFixture.detectChanges();
    const stateComponent = stateFixture.componentInstance;

    expect(routineService.findMyRoutineById).not.toHaveBeenCalled();
    expect(stateComponent.form.controls.name.value).toBe('Empuje');
    expect(stateComponent.form.controls.description.value).toBe('Bloque de fuerza');
    expect(stateComponent.frequency).toBe(1);
    expect(stateComponent.form.controls.days.value).toEqual(['Monday', 'Thursday']);
  });

  it('si no encuentra la rutina bloquea el guardado y muestra el error de carga', () => {
    routineService.findMyRoutineById.and.returnValue(of(null));
    const missingFixture = TestBed.createComponent(CreateRoutineComponent);
    missingFixture.detectChanges();
    const missing = missingFixture.componentInstance;

    expect(missing.loadError).toBeTrue();
    expect(missing.form.disabled).toBeTrue();
    expect((missingFixture.nativeElement as HTMLElement).textContent).toContain(
      'No se pudo cargar la rutina',
    );

    missing.onSubmit();

    expect(routineService.updateRoutine).not.toHaveBeenCalled();
  });

  it('muestra el error de carga si el fallback falla', () => {
    routineService.findMyRoutineById.and.returnValue(
      throwError(() => new ApiError('Error interno', 'server', 500)),
    );
    const errorFixture = TestBed.createComponent(CreateRoutineComponent);
    errorFixture.detectChanges();

    expect(errorFixture.componentInstance.loadError).toBeTrue();
    expect(errorFixture.componentInstance.form.disabled).toBeTrue();
  });

  it('envía null en días e intervalo cuando no hay programación', () => {
    selectFrequency('none');

    component.onSubmit();

    expect(routineService.updateRoutine).toHaveBeenCalledOnceWith('routine-1', {
      name: 'Empuje',
      description: 'Bloque de fuerza',
      frequencyType: null,
      daysOfWeek: null,
      intervalDays: null,
    });
  });

  it('envía días canónicos con frequencyType 1', () => {
    component.form.controls.days.setValue(['Thursday', 'Monday']);

    component.onSubmit();

    expect(routineService.updateRoutine).toHaveBeenCalledOnceWith('routine-1', {
      name: 'Empuje',
      description: 'Bloque de fuerza',
      frequencyType: 1,
      daysOfWeek: 'Monday,Thursday',
      intervalDays: null,
    });
  });

  it('envía el intervalo con frequencyType 2 y limpia días', () => {
    selectFrequency(2);
    component.onFieldChange('intervalDays', '3');

    component.onSubmit();

    expect(routineService.updateRoutine).toHaveBeenCalledOnceWith('routine-1', {
      name: 'Empuje',
      description: 'Bloque de fuerza',
      frequencyType: 2,
      daysOfWeek: null,
      intervalDays: 3,
    });
  });

  it('conserva frequencyType 3 (Ocasional) y limpia días e intervalo', () => {
    selectFrequency(3);

    expect(component.form.controls.days.value).toEqual([]);
    expect(component.form.controls.intervalDays.value).toBe('');

    component.onSubmit();

    expect(routineService.updateRoutine).toHaveBeenCalledOnceWith('routine-1', {
      name: 'Empuje',
      description: 'Bloque de fuerza',
      frequencyType: 3,
      daysOfWeek: null,
      intervalDays: null,
    });
  });

  it('envía description null cuando el campo queda vacío', () => {
    component.onDescriptionChange('');

    component.onSubmit();

    expect(routineService.updateRoutine).toHaveBeenCalledWith(
      'routine-1',
      jasmine.objectContaining({ description: null }),
    );
  });

  it('navega directamente al paso 2 con el resumen, sin modal de éxito', () => {
    component.onSubmit();

    expect(router.navigate).toHaveBeenCalledOnceWith(
      ['/routines', 'edit', 'routine-1', 'exercises'],
      {
        state: {
          routineName: 'Empuje',
          description: 'Bloque de fuerza',
          frequencyType: 1,
          daysOfWeek: 'Monday,Thursday',
          intervalDays: null,
        },
      },
    );
    expect(alertService.showSuccess).not.toHaveBeenCalled();
  });

  it('muestra el 400 de validación inline, incluida la descripción', () => {
    routineService.updateRoutine.and.returnValue(
      throwError(
        () =>
          new ApiError('Errores de validación', 'validation', 400, [
            'La descripción de la rutina debe tener como máximo 500 caracteres',
          ]),
      ),
    );

    component.onSubmit();
    fixture.detectChanges();

    expect(component.fieldMessage('description')).toBe(
      'La descripción de la rutina debe tener como máximo 500 caracteres',
    );
    expect(alertService.showBusiness).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('muestra el 400 de negocio con showBusiness y no navega', () => {
    routineService.updateRoutine.and.returnValue(
      throwError(
        () => new ApiError('Ya existe otra rutina con ese nombre', 'business', 400),
      ),
    );

    component.onSubmit();
    fixture.detectChanges();

    expect(alertService.showBusiness).toHaveBeenCalled();
    expect(component.globalErrorMessage).toBe('');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.form.enabled).toBeTrue();
  });

  it('bloquea un segundo envío mientras el PUT está en curso', () => {
    routineService.updateRoutine.and.returnValue(new Subject<string>());

    component.onSubmit();
    component.onSubmit();

    expect(routineService.updateRoutine).toHaveBeenCalledTimes(1);
    expect(component.loading).toBeTrue();
  });
});
