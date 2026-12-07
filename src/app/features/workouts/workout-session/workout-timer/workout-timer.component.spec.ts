import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WorkoutTimerComponent } from './workout-timer.component';

describe('WorkoutTimerComponent', () => {
  let fixture: ComponentFixture<WorkoutTimerComponent>;
  let component: WorkoutTimerComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkoutTimerComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkoutTimerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('phase', 'prep');
    fixture.componentRef.setInput('prepLabel', '00:30');
    fixture.componentRef.setInput('elapsedLabel', '00:12');
    fixture.componentRef.setInput('restLabel', '00:45');
    fixture.componentRef.setInput('currentSetNumber', 2);
    fixture.detectChanges();
  });

  function panel(): HTMLElement {
    return fixture.nativeElement.querySelector('.workout-session__timer') as HTMLElement;
  }

  function clock(): HTMLElement {
    return fixture.nativeElement.querySelector(
      '.workout-session__timer-clock',
    ) as HTMLElement;
  }

  function actions(): HTMLButtonElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '.workout-session__timer-action',
      ) as NodeListOf<HTMLButtonElement>,
    );
  }

  function setPhase(phase: WorkoutTimerComponent['phase']): void {
    fixture.componentRef.setInput('phase', phase);
    fixture.detectChanges();
  }

  it('renderiza la preparación con su etiqueta, reloj y acciones', () => {
    expect(panel().getAttribute('data-phase')).toBe('prep');
    expect(panel().getAttribute('role')).toBe('group');
    expect(panel().getAttribute('aria-label')).toBe('Temporizador del entrenamiento');
    expect(panel().textContent).toContain('Inicia entrenamiento');
    expect(panel().textContent).toContain('Prepárate');
    expect(clock().textContent?.trim()).toBe('00:30');
    expect(clock().getAttribute('role')).toBe('timer');
    expect(clock().getAttribute('aria-live')).toBe('off');

    const buttons = actions();
    expect(buttons.length).toBe(3);
    expect(buttons[0].textContent?.trim()).toBe('−10 s');
    expect(buttons[1].textContent?.trim()).toBe('+10 s');
    expect(buttons[2].textContent?.trim()).toBe('Saltar');
    expect(buttons[2].classList).toContain('workout-session__timer-action--primary');
  });

  it('renderiza la ejecución con el número de serie y el cronómetro', () => {
    setPhase('executing');

    expect(panel().getAttribute('data-phase')).toBe('executing');
    expect(panel().textContent).toContain('En ejecución · Serie 2');
    expect(clock().textContent?.trim()).toBe('00:12');
    expect(actions().length).toBe(0);
  });

  it('renderiza el descanso con su etiqueta y las acciones de ±15 s', () => {
    setPhase('rest');

    expect(panel().getAttribute('data-phase')).toBe('rest');
    expect(panel().textContent).toContain('Descanso');
    expect(clock().textContent?.trim()).toBe('00:45');

    const buttons = actions();
    expect(buttons.length).toBe(3);
    expect(buttons[0].textContent?.trim()).toBe('−15 s');
    expect(buttons[1].textContent?.trim()).toBe('+15 s');
    expect(buttons[2].textContent?.trim()).toBe('Saltar');
  });

  it('renderiza el ejercicio completado con su pista y sin acciones', () => {
    setPhase('exerciseComplete');

    expect(panel().getAttribute('data-phase')).toBe('exerciseComplete');
    expect(panel().textContent).toContain('Ejercicio completado');
    expect(panel().textContent).toContain('Desliza al siguiente ejercicio');
    expect(actions().length).toBe(0);
  });

  it('emite los ajustes y el salto de preparación con los valores correctos', () => {
    const adjustments: number[] = [];
    let skips = 0;
    component.adjustPrep.subscribe((value) => adjustments.push(value));
    component.skipPrep.subscribe(() => (skips += 1));

    const buttons = actions();
    buttons[0].click();
    buttons[1].click();
    buttons[2].click();

    expect(adjustments).toEqual([-10, 10]);
    expect(skips).toBe(1);
  });

  it('emite los ajustes y el salto de descanso con los valores correctos', () => {
    setPhase('rest');
    const adjustments: number[] = [];
    let skips = 0;
    component.adjustRest.subscribe((value) => adjustments.push(value));
    component.skipRest.subscribe(() => (skips += 1));

    const buttons = actions();
    buttons[0].click();
    buttons[1].click();
    buttons[2].click();

    expect(adjustments).toEqual([-15, 15]);
    expect(skips).toBe(1);
  });

  it('deshabilita las acciones mientras la sesión registra o finaliza', () => {
    const adjustments: number[] = [];
    component.adjustPrep.subscribe((value) => adjustments.push(value));

    fixture.componentRef.setInput('actionsDisabled', true);
    fixture.detectChanges();

    const buttons = actions();
    expect(buttons.length).toBe(3);
    for (const button of buttons) {
      expect(button.disabled).toBeTrue();
    }

    buttons[0].click();
    expect(adjustments).toEqual([]);

    fixture.componentRef.setInput('actionsDisabled', false);
    fixture.detectChanges();
    expect(actions()[0].disabled).toBeFalse();
  });

  it('deshabilita también las acciones de descanso con actionsDisabled', () => {
    setPhase('rest');

    fixture.componentRef.setInput('actionsDisabled', true);
    fixture.detectChanges();

    for (const button of actions()) {
      expect(button.disabled).toBeTrue();
    }
  });

  it('muestra el mensaje de fin de descanso como estado accesible', () => {
    expect(panel().querySelector('.workout-session__timer-message')).toBeNull();

    fixture.componentRef.setInput('restFinishedMessage', 'Se terminó el tiempo de descanso.');
    setPhase('rest');

    const message = panel().querySelector(
      '.workout-session__timer-message',
    ) as HTMLElement;
    expect(message).not.toBeNull();
    expect(message.getAttribute('role')).toBe('status');
    expect(message.textContent?.trim()).toBe('Se terminó el tiempo de descanso.');
  });
});
