import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, withDisabledInitialNavigation } from '@angular/router';

import { RoutineStepperComponent, RoutineStep } from './routine-stepper.component';

/**
 * Spec del indicador de pasos del flujo de rutinas — ANG-030 / ANG-031.
 *
 * Cubre la estructura dinámica (2 pasos con el panel cerrado y 3 con el panel
 * abierto), los estados actuales posibles, el texto accesible y la navegación:
 * el paso 1 completado con destino, el paso 2 como avance cuando no es el actual
 * y el paso 3 nunca enlazado. La geometría se valida por CDP, no en Karma.
 */
describe('RoutineStepperComponent', () => {
  let fixture: ComponentFixture<RoutineStepperComponent>;
  let element: HTMLElement;

  const routineLink = '/routines/edit/routine-1';
  const exercisesLink = '/routines/edit/routine-1/exercises';

  function steps(): HTMLElement[] {
    return Array.from(element.querySelectorAll('.routine-stepper__step'));
  }

  function labels(): string[] {
    return Array.from(element.querySelectorAll('.routine-stepper__label')).map(
      (label) => label.textContent?.trim() ?? '',
    );
  }

  function render(
    current: RoutineStep,
    routine: string | null = null,
    exercises: string | null = null,
    showExerciseStep = false,
  ): void {
    fixture.componentInstance.current = current;
    fixture.componentInstance.routineLink = routine;
    fixture.componentInstance.exercisesLink = exercises;
    fixture.componentInstance.showExerciseStep = showExerciseStep;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RoutineStepperComponent],
      providers: [provideRouter([], withDisabledInitialNavigation())],
    }).compileComponents();

    fixture = TestBed.createComponent(RoutineStepperComponent);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('con el panel cerrado renderiza solo «Rutina» y «Ejercicios» en una lista con nombre accesible', () => {
    const list = element.querySelector('ol') as HTMLElement;

    expect(list).not.toBeNull();
    expect(list.getAttribute('aria-label')).toBe('Progreso del flujo de rutina');
    expect(steps().length).toBe(2);
    expect(element.querySelectorAll('.routine-stepper__label').length).toBe(2);
    expect(steps()[0].querySelector('.routine-stepper__label')?.textContent?.trim()).toBe('Rutina');
    expect(steps()[1].querySelector('.routine-stepper__label')?.textContent?.trim()).toBe(
      'Ejercicios',
    );
    expect(element.textContent).not.toContain('Datos');
    expect(element.textContent).not.toContain('Finalizar');
    expect(element.querySelector('h1, h2, h3')).toBeNull();
  });

  it('no renderiza el paso 3 aunque current sea 3 si showExerciseStep es false', () => {
    render(3);

    expect(steps().length).toBe(2);
    expect(labels()).toEqual(['Rutina', 'Ejercicios']);
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(0);
  });

  it('marca el paso 1 como actual y el 2 como pendiente con el panel cerrado', () => {
    render(1);

    const [first, second] = steps();

    expect(first.classList.contains('routine-stepper__step--current')).toBeTrue();
    expect(first.classList.contains('routine-stepper__step--completed')).toBeFalse();
    expect(first.getAttribute('aria-current')).toBe('step');
    expect(first.querySelector('.routine-stepper__marker')?.textContent?.trim()).toBe('1');

    expect(second.classList.contains('routine-stepper__step--upcoming')).toBeTrue();
    expect(second.hasAttribute('aria-current')).toBeFalse();
    expect(second.querySelector('.routine-stepper__marker')?.textContent?.trim()).toBe('2');
    expect(element.querySelector('.routine-stepper__step--completed')).toBeNull();
  });

  it('con el panel abierto añade «Ejercicio» como paso 3 pendiente desde el paso 2', () => {
    render(2, null, null, true);

    const [first, second, third] = steps();

    expect(steps().length).toBe(3);
    expect(first.classList.contains('routine-stepper__step--completed')).toBeTrue();
    expect(second.classList.contains('routine-stepper__step--current')).toBeTrue();
    expect(second.getAttribute('aria-current')).toBe('step');
    expect(third.classList.contains('routine-stepper__step--upcoming')).toBeTrue();
    expect(third.querySelector('.routine-stepper__label')?.textContent?.trim()).toBe('Ejercicio');
    expect(third.querySelector('.routine-stepper__marker')?.textContent?.trim()).toBe('3');
    expect(third.hasAttribute('aria-current')).toBeFalse();
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(1);
  });

  it('con el panel abierto marca el paso 3 como actual y los dos anteriores completados', () => {
    render(3, null, null, true);

    const [first, second, third] = steps();

    expect(steps().length).toBe(3);
    expect(first.classList.contains('routine-stepper__step--completed')).toBeTrue();
    expect(second.classList.contains('routine-stepper__step--completed')).toBeTrue();
    expect(third.classList.contains('routine-stepper__step--current')).toBeTrue();
    expect(third.getAttribute('aria-current')).toBe('step');
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(element.querySelectorAll('.routine-stepper__step--upcoming').length).toBe(0);
    expect(first.querySelector('.routine-stepper__marker')?.textContent?.trim()).toBe('✓');
    expect(second.querySelector('.routine-stepper__marker')?.textContent?.trim()).toBe('✓');
  });

  it('con el panel abierto y current 1 deja los pasos 2 y 3 pendientes', () => {
    render(1, null, null, true);

    const [first, second, third] = steps();

    expect(steps().length).toBe(3);
    expect(first.getAttribute('aria-current')).toBe('step');
    expect(second.classList.contains('routine-stepper__step--upcoming')).toBeTrue();
    expect(third.classList.contains('routine-stepper__step--upcoming')).toBeTrue();
    expect(second.hasAttribute('aria-current')).toBeFalse();
    expect(third.hasAttribute('aria-current')).toBeFalse();
  });

  it('expone el estado con texto accesible «de 2» y «de 3» según los pasos visibles', () => {
    render(1);
    expect(steps()[0].textContent).toContain('Paso 1 de 2, actual');
    expect(steps()[1].textContent).toContain('Paso 2 de 2, pendiente');
    expect(element.textContent).not.toContain('Paso 3 de');

    render(1, null, null, true);
    expect(steps()[0].textContent).toContain('Paso 1 de 3, actual');
    expect(steps()[1].textContent).toContain('Paso 2 de 3, pendiente');
    expect(steps()[2].textContent).toContain('Paso 3 de 3, pendiente');

    render(2, null, null, true);
    expect(steps()[0].textContent).toContain('Paso 1 de 3, completado');
    expect(steps()[1].textContent).toContain('Paso 2 de 3, actual');
    expect(steps()[2].textContent).toContain('Paso 3 de 3, pendiente');

    render(3, null, null, true);
    expect(steps()[0].textContent).toContain('Paso 1 de 3, completado');
    expect(steps()[1].textContent).toContain('Paso 2 de 3, completado');
    expect(steps()[2].textContent).toContain('Paso 3 de 3, actual');
  });

  it('mantiene exactamente un aria-current="step" en los estados válidos', () => {
    render(1);
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(element.querySelector('[aria-current="step"]')?.textContent).toContain('Rutina');

    render(2);
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(element.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicios');

    render(3, null, null, true);
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(element.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicio');
  });

  it('sin destinos no es interactivo y los conectores son decorativos', () => {
    render(2);

    const twoStepConnectors = Array.from(
      element.querySelectorAll('.routine-stepper__connector'),
    ) as HTMLElement[];
    expect(twoStepConnectors.length).toBe(1);

    render(2, null, null, true);
    const threeStepConnectors = Array.from(
      element.querySelectorAll('.routine-stepper__connector'),
    ) as HTMLElement[];
    expect(threeStepConnectors.length).toBe(2);

    for (const connector of [...twoStepConnectors, ...threeStepConnectors]) {
      expect(connector.getAttribute('aria-hidden')).toBe('true');
      expect(connector.getAttribute('role')).toBe('presentation');
      expect(connector.textContent?.trim()).toBe('');
    }

    expect(element.querySelectorAll('a, button, input, [tabindex], [role="link"]').length).toBe(0);
    expect(element.querySelectorAll('[role="button"]').length).toBe(0);
    expect(getComputedStyle(element).cursor).not.toBe('pointer');
    for (const step of steps()) {
      expect(getComputedStyle(step).cursor).not.toBe('pointer');
    }
  });

  it('enlaza el paso 1 completado cuando la pantalla pasa un destino', () => {
    render(2, routineLink, null, true);

    const links = Array.from(element.querySelectorAll('a')) as HTMLAnchorElement[];
    expect(links.length).toBe(1);

    const [link] = links;
    const [first, second, third] = steps();

    expect(first.contains(link)).toBeTrue();
    expect(link.getAttribute('href')).toBe('/routines/edit/routine-1');
    expect(link.getAttribute('aria-label')).toBe('Ir a Rutina. Paso 1 de 3, completado');
    expect(link.hasAttribute('aria-current')).toBeFalse();
    expect(link.querySelector('.routine-stepper__marker')?.textContent?.trim()).toBe('✓');
    expect(link.querySelector('.routine-stepper__label')?.textContent?.trim()).toBe('Rutina');

    expect(second.querySelector('a')).toBeNull();
    expect(second.getAttribute('aria-current')).toBe('step');
    expect(third.querySelector('a')).toBeNull();
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(1);
  });

  it('enlaza el paso 2 para avanzar desde el paso 1 en edición con el panel cerrado', () => {
    render(1, null, exercisesLink);

    expect(steps().length).toBe(2);
    const links = Array.from(element.querySelectorAll('a')) as HTMLAnchorElement[];
    expect(links.length).toBe(1);

    const [link] = links;
    const [, second] = steps();

    expect(second.contains(link)).toBeTrue();
    expect(link.getAttribute('href')).toBe('/routines/edit/routine-1/exercises');
    expect(link.getAttribute('aria-label')).toBe('Ir a Ejercicios. Paso 2 de 2, pendiente');
    expect(link.hasAttribute('aria-current')).toBeFalse();
    expect(link.querySelector('.routine-stepper__marker')?.textContent?.trim()).toBe('2');
    expect(link.querySelector('.routine-stepper__label')?.textContent?.trim()).toBe('Ejercicios');
    expect(steps()[0].querySelector('a')).toBeNull();
  });

  it('no enlaza el paso 2 cuando es el actual aunque reciba destino', () => {
    render(2, null, exercisesLink);

    expect(element.querySelectorAll('a').length).toBe(0);
    expect(steps()[1].getAttribute('aria-current')).toBe('step');
  });

  it('nunca enlaza el paso 3 aunque haya destinos para los otros pasos', () => {
    for (const current of [1, 2, 3] as const) {
      render(current, routineLink, exercisesLink, true);

      const third = steps()[2];
      expect(third.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(0);
      expect(third.hasAttribute('aria-current')).toBe(current === 3);
    }
  });

  it('no enlaza el paso actual ni el pendiente sin destino aunque haya routineLink', () => {
    render(1, routineLink);
    expect(element.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(0);

    render(2, routineLink);
    const [first, second] = steps();
    expect(first.querySelectorAll('a').length).toBe(1);
    expect(second.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(0);
  });

  it('con el panel abierto (3 pasos) y enlaces nulos no deja ningún paso interactivo', () => {
    render(3, null, null, true);

    expect(steps().length).toBe(3);
    expect(element.querySelectorAll('[aria-current="step"]').length).toBe(1);
    expect(element.querySelector('[aria-current="step"]')?.textContent).toContain('Ejercicio');
    expect(element.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(0);
  });

  it('convierte «Ejercicios» en botón de acción desde el paso 3 y emite una vez (ANG-035)', () => {
    fixture.componentInstance.exercisesAction = true;
    render(3, null, null, true);

    const [first, second] = steps();
    const button = second.querySelector('button') as HTMLButtonElement | null;

    expect(button).not.toBeNull();
    expect(button?.classList).toContain('routine-stepper__link--button');
    expect(button?.getAttribute('type')).toBe('button');
    expect(button?.getAttribute('aria-label')).toBe(
      'Ir a Ejercicios. Paso 2 de 3, completado',
    );
    expect(second.querySelector('a')).toBeNull();
    expect(first.querySelector('a')).toBeNull();

    let activations = 0;
    fixture.componentInstance.exercisesActivate.subscribe(() => (activations += 1));

    button?.click();

    expect(activations).toBe(1);
  });

  it('deshabilita la acción «Ejercicios» sin emitir mientras se guarda (ANG-035)', () => {
    fixture.componentInstance.exercisesAction = true;
    fixture.componentInstance.exercisesActionDisabled = true;
    render(3, null, null, true);

    const button = steps()[1].querySelector('button') as HTMLButtonElement;

    expect(button.disabled).toBeTrue();

    let activations = 0;
    fixture.componentInstance.exercisesActivate.subscribe(() => (activations += 1));

    button.click();

    expect(activations).toBe(0);
  });

  it('mantiene «Rutina» enlazada con el panel abierto y el paso 3 sin interacción (ANG-035)', () => {
    fixture.componentInstance.exercisesAction = true;
    render(3, routineLink, null, true);

    const [first, second, third] = steps();
    const links = Array.from(element.querySelectorAll('a')) as HTMLAnchorElement[];

    expect(links.length).toBe(1);
    expect(first.contains(links[0])).toBeTrue();
    expect(links[0].getAttribute('href')).toBe('/routines/edit/routine-1');
    expect(links[0].getAttribute('aria-label')).toBe('Ir a Rutina. Paso 1 de 3, completado');
    expect(second.querySelector('button')).not.toBeNull();
    expect(second.querySelector('a')).toBeNull();
    expect(third.querySelectorAll('a, button, [tabindex], [role="link"]').length).toBe(0);
    expect(third.getAttribute('aria-current')).toBe('step');
  });
});
