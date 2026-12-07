import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Routine } from '../../../../core/models/routine.model';
import {
  RoutineCardAction,
  RoutineCardComponent,
  routineFrequencyView,
  spanishDays,
} from './routine-card.component';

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

describe('RoutineCardComponent', () => {
  let fixture: ComponentFixture<RoutineCardComponent>;
  let component: RoutineCardComponent;
  let surface: HTMLElement;
  let emitted: (RoutineCardAction | null)[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RoutineCardComponent] }).compileComponents();
    fixture = TestBed.createComponent(RoutineCardComponent);
    component = fixture.componentInstance;
    component.routine = makeRoutine();
    emitted = [];
    component.openActionChange.subscribe((action) => emitted.push(action));
    fixture.detectChanges();
    surface = fixture.nativeElement.querySelector('.routine-card__surface') as HTMLElement;
  });

  function pointer(type: string, x: number, y: number): void {
    surface.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
      }),
    );
  }

  function play(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.routine-card__play') as HTMLButtonElement;
  }

  it('pinta la mascota con los músculos de la rutina', () => {
    fixture.componentRef.setInput('muscles', ['pectoral']);
    fixture.detectChanges();

    const mascot = fixture.nativeElement.querySelector(
      'app-routine-mascot',
    ) as HTMLElement | null;

    expect(mascot).not.toBeNull();
    expect(
      mascot?.querySelector('.routine-mascot__glow')?.getAttribute('src'),
    ).toBe('assets/mascot/muscle-glow/pectoral.png');
  });

  it('swipe derecha revela Editar', () => {
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 170, 100);
    pointer('pointerup', 170, 100);

    expect(emitted).toEqual(['edit']);
    expect(component.openAction).toBe('edit');
    expect(component.offset).toBe(88);
  });

  it('swipe izquierda revela Eliminar', () => {
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 30, 100);
    pointer('pointerup', 30, 100);

    expect(emitted).toEqual(['delete']);
    expect(component.openAction).toBe('delete');
    expect(component.offset).toBe(-88);
  });

  it('un desplazamiento por debajo del umbral no abre acción', () => {
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 130, 100);
    pointer('pointerup', 130, 100);

    expect(emitted).toEqual([null]);
    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
  });

  it('un gesto vertical no abre acción ni bloquea el scroll', () => {
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 100, 180);
    pointer('pointerup', 100, 180);

    expect(emitted).toEqual([]);
    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
  });

  it('aplica la acción abierta recibida del padre', () => {
    component.openAction = 'delete';
    fixture.detectChanges();

    expect(component.offset).toBe(-88);
  });

  it('arrastra desde la posición abierta sin saltar', () => {
    component.openAction = 'edit';
    fixture.detectChanges();

    pointer('pointerdown', 100, 100);
    pointer('pointermove', 80, 100);

    expect(component.offset).toBe(68);
  });

  it('no renderiza el kebab ni su panel (D1a)', () => {
    expect(fixture.nativeElement.querySelector('.routine-card__menu')).toBeNull();
    expect(fixture.nativeElement.querySelector('.routine-card__menu-panel')).toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label^="Acciones de"]')).toBeNull();
  });

  it('muestra el play a la derecha con aria-label y objetivo táctil', () => {
    const button = play();
    expect(button).not.toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Iniciar entrenamiento con Empuje');
    expect(button.disabled).toBeFalse();
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(button.querySelector('svg')).not.toBeNull();

    // El botón vive en la cabecera, en rejilla y a la derecha.
    const head = fixture.nativeElement.querySelector('.routine-card__head') as HTMLElement;
    const name = head.querySelector('.routine-card__name') as HTMLElement;
    expect(head.querySelector('.routine-card__play')).toBe(button);
    expect(head.firstElementChild).toBe(name);

    const headStyle = getComputedStyle(head);
    expect(headStyle.display).toBe('grid');
    expect(headStyle.gridTemplateColumns.split(' ').length).toBe(3);
    expect(headStyle.alignContent).toBe('space-between');
    expect(headStyle.alignItems).toBe('start');
    expect(getComputedStyle(button).position).toBe('static');
    expect(getComputedStyle(name).textAlign).toBe('left');

    // Objetivo ≥ 44×44 px declarado por la hoja de estilos del componente.
    expect(getComputedStyle(button).width).toBe('44px');
    expect(getComputedStyle(button).height).toBe('44px');
  });

  it('el play emite start una sola vez y no emite edit/delete', () => {
    const starts: number[] = [];
    const edits: number[] = [];
    const deletes: number[] = [];
    component.start.subscribe(() => starts.push(1));
    component.edit.subscribe(() => edits.push(1));
    component.delete.subscribe(() => deletes.push(1));

    play().click();
    fixture.detectChanges();

    expect(starts.length).toBe(1);
    expect(edits.length).toBe(0);
    expect(deletes.length).toBe(0);
    // El clic del play no abre el swipe ni el panel retirado.
    expect(emitted).toEqual([]);
    expect(component.openAction).toBeNull();
  });

  it('el play cierra un swipe abierto antes de iniciar', () => {
    component.openAction = 'delete';
    fixture.detectChanges();

    play().click();
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
    expect(emitted).toEqual([null]);
  });

  it('con starting muestra spinner, aria-busy y deshabilita el play', () => {
    fixture.componentRef.setInput('starting', true);
    fixture.detectChanges();

    const button = play();
    expect(button.disabled).toBeTrue();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelector('.routine-card__play-spinner')).not.toBeNull();
    expect(button.querySelector('svg')).toBeNull();
  });

  it('con startDisabled deshabilita el play sin spinner ni aria-busy', () => {
    fixture.componentRef.setInput('startDisabled', true);
    fixture.detectChanges();

    const button = play();
    expect(button.disabled).toBeTrue();
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(button.querySelector('.routine-card__play-spinner')).toBeNull();
    expect(button.getAttribute('title')).toBe('Ya hay un entrenamiento en curso');
  });

  it('requestStart ignora la pulsación cuando está deshabilitado', () => {
    const starts: number[] = [];
    component.start.subscribe(() => starts.push(1));
    component.startDisabled = true;

    const event = jasmine.createSpyObj<Event>('Event', ['stopPropagation']);
    component.requestStart(event);

    expect(starts.length).toBe(0);
  });

  it('el swipe derecho revela Editar y el botón emite la edición (no enfocable, D1a)', () => {
    const edits: number[] = [];
    component.edit.subscribe(() => edits.push(1));

    pointer('pointerdown', 100, 100);
    pointer('pointermove', 170, 100);
    pointer('pointerup', 170, 100);
    fixture.detectChanges();

    const editLayer = fixture.nativeElement.querySelector(
      '.routine-card__actions--edit',
    ) as HTMLElement;
    const editButton = fixture.nativeElement.querySelector(
      '.routine-card__action--edit',
    ) as HTMLButtonElement;
    expect(editLayer.getAttribute('aria-hidden')).toBe('true');
    expect(editButton.getAttribute('tabindex')).toBe('-1');

    editButton.click();
    fixture.detectChanges();

    expect(edits.length).toBe(1);
  });

  it('el swipe izquierdo expone Eliminar y emite delete una vez (no enfocable, D1a)', () => {
    const deletes: number[] = [];
    const edits: number[] = [];
    component.delete.subscribe(() => deletes.push(1));
    component.edit.subscribe(() => edits.push(1));

    const deleteLayer = fixture.nativeElement.querySelector(
      '.routine-card__actions--delete',
    ) as HTMLElement;
    const deleteButton = fixture.nativeElement.querySelector(
      '.routine-card__action--delete',
    ) as HTMLButtonElement;
    expect(deleteLayer.getAttribute('aria-hidden')).toBe('true');
    expect(deleteButton.getAttribute('tabindex')).toBe('-1');
    expect(deleteButton.getAttribute('aria-label')).toBe('Eliminar Empuje');

    pointer('pointerdown', 100, 100);
    pointer('pointermove', 30, 100);
    pointer('pointerup', 30, 100);
    fixture.detectChanges();

    // D1a: la capa revelada sigue fuera del árbol accesible y del tab order.
    expect(deleteLayer.getAttribute('aria-hidden')).toBe('true');
    expect(deleteButton.getAttribute('tabindex')).toBe('-1');

    deleteButton.click();
    fixture.detectChanges();

    expect(deletes.length).toBe(1);
    expect(edits.length).toBe(0);
    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
    expect(emitted).toEqual(['delete', null]);
  });

  function pointerDownOutside(): void {
    document.body.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }),
    );
  }

  function focusOutside(): void {
    document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  }

  it('pulsar fuera de la tarjeta cierra la acción y recentra', () => {
    component.openAction = 'edit';
    fixture.detectChanges();
    expect(component.offset).toBe(88);

    pointerDownOutside();
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
    expect(emitted).toEqual([null]);
  });

  it('mover el foco fuera de la tarjeta cierra la acción y recentra', () => {
    component.openAction = 'delete';
    fixture.detectChanges();
    expect(component.offset).toBe(-88);

    focusOutside();
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
    expect(emitted).toEqual([null]);
  });

  it('pulsar dentro de la tarjeta (botón de acción) no cierra la acción', () => {
    component.openAction = 'edit';
    fixture.detectChanges();

    const editButton = fixture.nativeElement.querySelector(
      '.routine-card__action--edit',
    ) as HTMLButtonElement;
    editButton.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }),
    );
    fixture.detectChanges();

    expect(component.openAction).toBe('edit');
    expect(component.offset).toBe(88);
    expect(emitted).toEqual([]);
  });

  it('el foco dentro de la tarjeta (play) no cierra la acción', () => {
    component.openAction = 'edit';
    fixture.detectChanges();

    play().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    fixture.detectChanges();

    expect(component.openAction).toBe('edit');
    expect(component.offset).toBe(88);
    expect(emitted).toEqual([]);
  });

  it('Escape cierra la acción revelada sin emitir cambios espurios', () => {
    component.openAction = 'delete';
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(emitted).toEqual([null]);
  });

  it('pulsar fuera sin acción abierta no emite ningún cambio', () => {
    pointerDownOutside();
    focusOutside();
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(emitted).toEqual([]);
  });

  it('sin active muestra el play y no el estado Continuar', () => {
    expect(fixture.nativeElement.querySelector('.routine-card__continue')).toBeNull();
    expect(fixture.nativeElement.querySelector('.routine-card__play--continue')).toBeNull();
    expect(play().getAttribute('aria-label')).toBe('Iniciar entrenamiento con Empuje');
  });

  it('con active convierte el mismo botón derecho en Continuar', () => {
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    const head = fixture.nativeElement.querySelector('.routine-card__head') as HTMLElement;
    const buttons = head.querySelectorAll('.routine-card__play');
    const continueButton = fixture.nativeElement.querySelector(
      '.routine-card__play--continue',
    ) as HTMLButtonElement;

    // Un único botón: no queda un play separado ni un icono Continuar extra.
    expect(buttons.length).toBe(1);
    expect(continueButton).not.toBeNull();
    expect(head.querySelector('.routine-card__play--continue')).toBe(continueButton);
    expect(continueButton.getAttribute('aria-label')).toBe(
      'Continuar entrenamiento con Empuje',
    );
    expect(continueButton.querySelector('svg')).not.toBeNull();
    expect(getComputedStyle(continueButton).width).toBe('44px');
    expect(getComputedStyle(continueButton).height).toBe('44px');

    expect(getComputedStyle(head).display).toBe('grid');
    expect(getComputedStyle(continueButton).position).toBe('static');
  });

  it('Continuar emite continue una vez, no emite start y cierra el swipe', () => {
    component.openAction = 'delete';
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    const continues: number[] = [];
    const starts: number[] = [];
    component.continue.subscribe(() => continues.push(1));
    component.start.subscribe(() => starts.push(1));

    const continueButton = fixture.nativeElement.querySelector(
      '.routine-card__play--continue',
    ) as HTMLButtonElement;
    continueButton.click();
    fixture.detectChanges();

    expect(continues.length).toBe(1);
    expect(starts.length).toBe(0);
    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
    expect(emitted).toEqual([null]);
  });

  it('requestContinue ignora la pulsación cuando la tarjeta no está activa', () => {
    const continues: number[] = [];
    component.continue.subscribe(() => continues.push(1));

    const event = jasmine.createSpyObj<Event>('Event', ['stopPropagation']);
    component.requestContinue(event);

    expect(continues.length).toBe(0);
    expect(event.stopPropagation).toHaveBeenCalled();
  });
});

describe('routineFrequencyView', () => {
  it('traduce los días al español en orden lunes→domingo', () => {
    expect(spanishDays('Tuesday,Friday')).toEqual(['Martes', 'Viernes']);
    expect(spanishDays('Sunday,Monday,Funday')).toEqual(['Lunes', 'Domingo']);
    expect(spanishDays(null)).toEqual([]);
  });

  it('presenta días específicos con icono de calendario', () => {
    const view = routineFrequencyView(
      makeRoutine({ frequencyType: 1, daysOfWeek: 'Tuesday,Friday' }),
    );

    expect(view).toEqual({
      icon: 'calendar',
      text: 'Martes, Viernes',
      days: ['Martes', 'Viernes'],
    });
  });

  it('presenta el intervalo en días', () => {
    expect(routineFrequencyView(makeRoutine({ frequencyType: 2, intervalDays: 3 }))).toEqual({
      icon: 'interval',
      text: 'Cada 3 días',
      days: [],
    });
    expect(routineFrequencyView(makeRoutine({ frequencyType: 2, intervalDays: 1 })).text).toBe(
      'Cada 1 día',
    );
  });

  it('presenta ocasional y sin programación', () => {
    expect(routineFrequencyView(makeRoutine({ frequencyType: 3 }))).toEqual({
      icon: 'occasional',
      text: 'Ocasional',
      days: [],
    });
    expect(routineFrequencyView(makeRoutine({ frequencyType: null }))).toEqual({
      icon: 'none',
      text: 'Sin programación',
      days: [],
    });
  });
});
