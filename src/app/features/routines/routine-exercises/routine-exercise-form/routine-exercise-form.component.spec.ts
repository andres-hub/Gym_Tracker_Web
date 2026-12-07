import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { Exercise } from '../../../../core/models/exercise.model';
import { ExerciseAnimationService } from '../../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../../core/services/exercise.service';
import { RoutineExercise } from '../../../../core/models/routine.model';
import { RoutineExerciseFormComponent } from './routine-exercise-form.component';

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

const initial: RoutineExercise = {
  id: 're-1',
  routineId: 'routine-1',
  routine: 'Empuje',
  exerciseId: 'exercise-1',
  exercise: 'Press de banca',
  videoLink: null,
  animationLink: null,
  sets: 4,
  repetitions: 12,
  weight: 60,
  restTimeSeconds: 120,
  order: 1,
};

describe('RoutineExerciseFormComponent', () => {
  let fixture: ComponentFixture<RoutineExerciseFormComponent>;
  let component: RoutineExerciseFormComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RoutineExerciseFormComponent],
      providers: [
        {
          provide: ExerciseService,
          useValue: { getSlug: () => of('barbell-squat') },
        },
        {
          provide: ExerciseAnimationService,
          useValue: {
            entry: () => of(null),
            sheetUrl: () => null,
            posterUrl: () => '/poster.png',
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RoutineExerciseFormComponent);
    component = fixture.componentInstance;
    component.exercise = exercise;
    fixture.detectChanges();
  });

  function fill(
    series: string,
    repetitions: string,
    weight: string,
    restTimeSeconds: string,
  ): void {
    component.onChange('series', series);
    component.onChange('repetitions', repetitions);
    component.onChange('weight', weight);
    component.onChange('restTimeSeconds', restTimeSeconds);
  }

  it('muestra iconos decorativos a la derecha de los cuatro campos', () => {
    const icons = fixture.nativeElement.querySelectorAll(
      '[appInputAction]',
    ) as NodeListOf<HTMLElement>;

    expect(icons.length).toBe(4);
    icons.forEach((icon) => {
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.querySelector('svg')).not.toBeNull();
    });
  });

  it('muestra el ejercicio seleccionado y no envía un formulario vacío', () => {
    const emitted: unknown[] = [];
    component.save.subscribe((payload) => emitted.push(payload));

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Press de banca');

    component.onSubmit(new Event('submit'));
    fixture.detectChanges();

    expect(emitted.length).toBe(0);
    expect(component.showError('series')).toBeTrue();
    expect(component.message('series')).toContain('obligatorio');
  });

  it('envía el payload numérico con valores válidos', () => {
    let payload: unknown;
    component.save.subscribe((value) => (payload = value));

    fill('3', '10', '50', '90');
    component.onSubmit(new Event('submit'));

    expect(payload).toEqual({ sets: 3, repetitions: 10, weight: 50, restTimeSeconds: 90 });
  });

  it('rechaza series/reps no enteras o no positivas y peso/descanso negativos', () => {
    let payload: unknown;
    component.save.subscribe((value) => (payload = value));

    fill('0', '1.5', '-1', '-5');
    component.onSubmit(new Event('submit'));

    expect(payload).toBeUndefined();
    expect(component.showError('series')).toBeTrue();
    expect(component.showError('repetitions')).toBeTrue();
    expect(component.showError('weight')).toBeTrue();
    expect(component.showError('restTimeSeconds')).toBeTrue();
  });

  it('prefija los valores en modo edición y conserva el nombre', () => {
    const editFixture = TestBed.createComponent(RoutineExerciseFormComponent);
    const editComponent = editFixture.componentInstance;
    editComponent.initial = initial;

    editFixture.detectChanges();

    expect(editComponent.editing).toBeTrue();
    expect(editComponent.exerciseName).toBe('Press de banca');
    expect(editComponent.form.controls.series.value).toBe('4');
    expect(editComponent.form.controls.weight.value).toBe('60');
    expect(
      (editFixture.nativeElement.querySelector(
        'button[type="submit"]',
      ) as HTMLButtonElement).getAttribute('aria-label'),
    ).toBe('Guardar cambios');
  });

  it('declara los pasos nativos de los cuatro campos y conserva inputmode (ANG-035)', () => {
    const fields = ['series', 'repetitions', 'weight', 'restTimeSeconds'].map(
      (name) => fixture.nativeElement.querySelector(`input[name="${name}"]`) as HTMLInputElement,
    );

    expect(fields.map((field) => field.getAttribute('step'))).toEqual(['1', '1', '2.5', '15']);
    expect(fields.map((field) => field.getAttribute('inputmode'))).toEqual([
      'numeric',
      'numeric',
      'decimal',
      'numeric',
    ]);
    fields.forEach((field) => expect(field.type).toBe('number'));
  });

  it('acepta y envía el peso decimal como número (ANG-035)', () => {
    let payload: unknown;
    component.save.subscribe((value) => (payload = value));

    fill('3', '10', '52.5', '90');
    component.onSubmit(new Event('submit'));

    expect(payload).toEqual({ sets: 3, repetitions: 10, weight: 52.5, restTimeSeconds: 90 });
  });

  it('muestra acciones solo-icono circulares con nombre accesible y tooltip en edición (ANG-035)', () => {
    const editFixture = TestBed.createComponent(RoutineExerciseFormComponent);
    const editComponent = editFixture.componentInstance;
    editComponent.initial = initial;
    editFixture.detectChanges();

    const buttons = Array.from(
      (editFixture.nativeElement as HTMLElement).querySelectorAll(
        'button.app-button--icon-only.app-button--circular',
      ),
    ) as HTMLButtonElement[];

    expect(buttons.length).toBe(2);
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Cancelar',
      'Guardar cambios',
    ]);
    expect(buttons.map((button) => button.getAttribute('title'))).toEqual([
      'Cancelar',
      'Guardar cambios',
    ]);
    buttons.forEach((button) => {
      const style = getComputedStyle(button);
      expect(style.width).toBe('44px');
      expect(style.height).toBe('44px');
      expect(style.borderRadius).toBe('9999px');
      expect(button.textContent?.trim()).toBe('');
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    });

    // D5 (ANG-035): las acciones se anclan al fondo del formulario.
    const host = editFixture.nativeElement as HTMLElement;
    host.style.height = '600px';
    editFixture.detectChanges();
    const actions = host.querySelector('.routine-exercise-form__actions') as HTMLElement;
    const formElement = host.querySelector('.routine-exercise-form') as HTMLElement;
    expect(
      Math.abs(formElement.getBoundingClientRect().bottom - actions.getBoundingClientRect().bottom),
    ).toBeLessThan(1);
  });

  it('nombra la acción de creación «Agregar ejercicio» (ANG-035)', () => {
    const submit = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;

    expect(submit.getAttribute('aria-label')).toBe('Agregar ejercicio');
    expect(submit.getAttribute('title')).toBe('Agregar ejercicio');
    expect(submit.textContent?.trim()).toBe('');
  });

  it('durante el guardado deja solo el spinner, sin duplicar el check (ANG-035)', () => {
    component.saving = true;
    fixture.detectChanges();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'button.app-button--icon-only',
      ),
    ) as HTMLButtonElement[];
    const [cancel, submit] = buttons;

    expect(buttons.length).toBe(2);
    expect(cancel.disabled).toBeTrue();
    expect(submit.disabled).toBeTrue();
    expect(submit.querySelector('.app-button__spinner')).not.toBeNull();
    expect(submit.querySelector('svg')).toBeNull();
  });

  it('es el contenedor de scroll sin barra y con 8 px de reserva de foco en modo viewport (ANG-035)', () => {
    const host = fixture.nativeElement as HTMLElement;
    const style = getComputedStyle(host);

    // Nunca recorta el contenido ni usa `overflow: hidden`.
    expect(style.overflowY).not.toBe('hidden');

    if (window.matchMedia('(min-width: 768px) and (min-height: 640px)').matches) {
      expect(style.flexGrow).toBe('1');
      expect(style.minHeight).toBe('0px');
      expect(style.overflowY).toBe('auto');
      expect(style.overscrollBehaviorY).toBe('contain');
      // Excepción local D1(a): solo este host oculta la barra.
      expect(style.scrollbarWidth).toBe('none');
      expect(style.scrollbarGutter).toBe('auto');
      // 8 px reservan el halo (6 px) y el anillo (4 px) en los cuatro lados.
      expect(style.paddingTop).toBe('8px');
      expect(style.paddingLeft).toBe('8px');
      expect(style.scrollPaddingTop).toBe('8px');
    }
  });

  it('muestra errores del servidor y emite la cancelación', () => {
    component.fieldErrors = { series: 'Las series deben ser mayores a 0' };
    component.globalMessage = 'Error global de prueba';
    fixture.detectChanges();

    expect(component.showError('series')).toBeTrue();
    expect(component.message('series')).toBe('Las series deben ser mayores a 0');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Error global de prueba');
    // D7 (ANG-035): el mensaje global marca el formulario para reducir el
    // bloque de animación y mantener el no-scroll con 4 errores + global.
    expect(
      (fixture.nativeElement.querySelector('form.routine-exercise-form') as HTMLElement).classList,
    ).toContain('routine-exercise-form--global');

    let cancelled = false;
    component.cancelled.subscribe(() => (cancelled = true));
    (fixture.nativeElement.querySelector('.routine-exercise-form__close') as HTMLButtonElement).click();

    expect(cancelled).toBeTrue();
  });
});

describe('RoutineExerciseFormComponent (animacion)', () => {
  it('monta la animacion cuando el ejercicio tiene slug publicado', async () => {
    await TestBed.configureTestingModule({
      imports: [RoutineExerciseFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ExerciseService, useValue: { getSlug: () => of('barbell-squat') } },
      ],
    }).compileComponents();

    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(RoutineExerciseFormComponent);
    fixture.componentInstance.exercise = { ...exercise, slug: 'barbell-squat' };
    fixture.detectChanges();

    httpMock.expectOne('/assets/mascot/exercises/manifest.json').flush({
      version: 1,
      updated: '2026-11-23',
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
          hash: 'abc',
          bytes: 100,
        },
      },
    });

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-exercise-demo')).not.toBeNull();
    // D6 (ANG-035): el demo se limita al ancho que fija el CSS del formulario.
    const figure = fixture.nativeElement.querySelector(
      'app-exercise-demo .exercise-demo',
    ) as HTMLElement;
    expect(figure.style.maxWidth).toBe('100%');
    httpMock.verify();
  });
});
