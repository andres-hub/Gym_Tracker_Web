import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { of } from 'rxjs';

import { RoutineExercise } from '../../../../core/models/routine.model';
import { ExerciseAnimationService } from '../../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../../core/services/exercise.service';
import {
  LONG_PRESS_MS,
  RoutineExerciseAction,
  RoutineExerciseCardComponent,
} from './routine-exercise-card.component';

const exercise: RoutineExercise = {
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

describe('RoutineExerciseCardComponent', () => {
  let fixture: ComponentFixture<RoutineExerciseCardComponent>;
  let component: RoutineExerciseCardComponent;
  let surface: HTMLElement;
  let emitted: (RoutineExerciseAction | null)[];

  beforeEach(async () => {
    const exerciseService = jasmine.createSpyObj<ExerciseService>('ExerciseService', ['getSlug']);
    exerciseService.getSlug.and.returnValue(of(null));

    const animationService = jasmine.createSpyObj<ExerciseAnimationService>(
      'ExerciseAnimationService',
      ['entry'],
    );
    animationService.entry.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      imports: [RoutineExerciseCardComponent],
      providers: [
        { provide: ExerciseService, useValue: exerciseService },
        { provide: ExerciseAnimationService, useValue: animationService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RoutineExerciseCardComponent);
    component = fixture.componentInstance;
    component.exercise = exercise;
    emitted = [];
    component.openActionChange.subscribe((action) => emitted.push(action));
    fixture.detectChanges();
    surface = fixture.nativeElement.querySelector(
      '.routine-exercise-card__surface',
    ) as HTMLElement;
  });

  afterEach(() => {
    fixture.destroy();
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

  function enableReorder(): void {
    fixture.componentRef.setInput('reorderable', true);
    fixture.componentRef.setInput('position', 2);
    fixture.componentRef.setInput('total', 3);
    fixture.detectChanges();
  }

  function preview(): HTMLElement | null {
    return document.body.querySelector('.routine-exercise-card__drag-preview');
  }

  function reorderPointer(
    element: HTMLElement,
    type: string,
    y: number,
    options: PointerEventInit = {},
  ): void {
    element.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: 40,
        clientY: y,
        pointerId: 7,
        pointerType: 'mouse',
        button: 0,
        ...options,
      }),
    );
  }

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

  it('un gesto por debajo del umbral o vertical no abre acciÃ³n', () => {
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 130, 100);
    pointer('pointerup', 130, 100);
    expect(component.openAction).toBeNull();

    pointer('pointerdown', 100, 100);
    pointer('pointermove', 100, 180);
    pointer('pointerup', 100, 180);
    expect(component.openAction).toBeNull();
  });

  it('aplica la acciÃ³n abierta recibida del padre', () => {
    component.openAction = 'edit';
    fixture.detectChanges();

    expect(component.offset).toBe(88);
  });

  it('no renderiza iconos visibles de Editar/Eliminar', () => {
    expect(
      fixture.nativeElement.querySelector('.routine-exercise-card__icon'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '.routine-exercise-card__actions-visible',
      ),
    ).toBeNull();
  });

  it('las acciones reveladas emiten Editar y Eliminar', () => {
    let edited = 0;
    let deleted = 0;
    component.edit.subscribe(() => edited++);
    component.delete.subscribe(() => deleted++);

    (fixture.nativeElement.querySelector(
      '.routine-exercise-card__action--edit',
    ) as HTMLButtonElement).click();
    (fixture.nativeElement.querySelector(
      '.routine-exercise-card__action--delete',
    ) as HTMLButtonElement).click();

    expect(edited).toBe(1);
    expect(deleted).toBe(1);
  });

  function pointerDownOutside(): void {
    document.body.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }),
    );
  }

  function focusOutside(): void {
    document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  }

  it('pulsar fuera de la tarjeta cierra la acciÃ³n y recentra', () => {
    component.openAction = 'edit';
    fixture.detectChanges();
    expect(component.offset).toBe(88);

    pointerDownOutside();
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
    expect(emitted).toEqual([null]);
  });

  it('mover el foco fuera de la tarjeta cierra la acciÃ³n y recentra', () => {
    component.openAction = 'delete';
    fixture.detectChanges();
    expect(component.offset).toBe(-88);

    focusOutside();
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(component.offset).toBe(0);
    expect(emitted).toEqual([null]);
  });

  it('pulsar dentro de la tarjeta (botÃ³n de acciÃ³n) no cierra la acciÃ³n', () => {
    component.openAction = 'edit';
    fixture.detectChanges();

    const editButton = fixture.nativeElement.querySelector(
      '.routine-exercise-card__action--edit',
    ) as HTMLButtonElement;
    editButton.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }),
    );
    fixture.detectChanges();

    expect(component.openAction).toBe('edit');
    expect(component.offset).toBe(88);
    expect(emitted).toEqual([]);
  });

  it('el foco dentro de la tarjeta no cierra la acciÃ³n', () => {
    component.openAction = 'delete';
    fixture.detectChanges();

    const name = fixture.nativeElement.querySelector(
      '.routine-exercise-card__name',
    ) as HTMLElement;
    name.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    fixture.detectChanges();

    expect(component.openAction).toBe('delete');
    expect(component.offset).toBe(-88);
    expect(emitted).toEqual([]);
  });

  it('pulsar fuera sin acciÃ³n abierta no emite ningÃºn cambio', () => {
    pointerDownOutside();
    focusOutside();
    fixture.detectChanges();

    expect(component.openAction).toBeNull();
    expect(emitted).toEqual([]);
  });

  describe('arrastre desde toda la tarjeta (ANG-013 Â· D1 revisada)', () => {
    function name(): HTMLElement {
      return fixture.nativeElement.querySelector('.routine-exercise-card__name') as HTMLElement;
    }

    it('no renderiza el cuadro ni el indicador de 6 puntos', () => {
      enableReorder();

      expect(fixture.nativeElement.querySelector('.routine-exercise-card__handle')).toBeNull();
      expect(fixture.nativeElement.querySelector('.routine-exercise-card__head button')).toBeNull();
      expect(
        fixture.nativeElement.querySelector('.routine-exercise-card__head svg circle'),
      ).toBeNull();
    });

    it('usa position y total para la etiqueta Â«Orden N de MÂ»', () => {
      enableReorder();
      fixture.componentRef.setInput('reordering', true);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('Orden 2 de 3');
    });

    it('no aÃ±ade botones Â«SubirÂ»/Â«BajarÂ»', () => {
      enableReorder();

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).not.toContain('Subir');
      expect(text).not.toContain('Bajar');
    });

    it('arrastra desde el nombre: emite reorderStart, reorderMove y reorderEnd', () => {
      enableReorder();
      const starts: unknown[] = [];
      const moves: number[] = [];
      let ends = 0;
      let cancels = 0;
      component.reorderStart.subscribe((event) => starts.push(event));
      component.reorderMove.subscribe((y) => moves.push(y));
      component.reorderEnd.subscribe(() => ends++);
      component.reorderCancel.subscribe(() => cancels++);

      reorderPointer(name(), 'pointerdown', 100);
      reorderPointer(name(), 'pointermove', 130);
      document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientY: 260 }));
      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));

      expect(starts).toEqual([{ id: 're-1', clientY: 130, pointerId: 7 }]);
      expect(moves[moves.length - 1]).toBe(260);
      expect(ends).toBe(1);
      expect(cancels).toBe(0);
      // La tarjeta solo emite intenciones: no abre Editar/Eliminar ni navega.
      expect(emitted).toEqual([]);
    });

    it('crea el preview al cruzar el umbral y lo mueve con el puntero', () => {
      enableReorder();
      spyOn(surface, 'getBoundingClientRect').and.returnValue({
        left: 100,
        top: 200,
        width: 320,
        height: 120,
        right: 420,
        bottom: 320,
        x: 100,
        y: 200,
        toJSON: () => ({}),
      } as DOMRect);

      reorderPointer(name(), 'pointerdown', 150);
      expect(preview()).toBeNull();

      reorderPointer(name(), 'pointermove', 220);
      const clone = preview();
      expect(clone).not.toBeNull();
      expect(clone?.getAttribute('aria-hidden')).toBe('true');
      expect(clone?.style.left).toBe('100px');
      expect(clone?.style.top).toBe('200px');
      expect(clone?.style.width).toBe('320px');
      expect(clone?.style.height).toBe('120px');

      document.dispatchEvent(
        new PointerEvent('pointermove', { pointerId: 7, clientX: 140, clientY: 300 }),
      );
      expect(clone?.style.left).toBe('200px');
      expect(clone?.style.top).toBe('280px');

      // La tarjeta original queda marcada/atenuada mientras dura el gesto.
      fixture.detectChanges();
      expect(
        (fixture.nativeElement as HTMLElement).classList.contains(
          'routine-exercise-card--reordering',
        ),
      ).toBeTrue();

      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
      fixture.detectChanges();
      expect(preview()).toBeNull();
      expect(
        (fixture.nativeElement as HTMLElement).classList.contains(
          'routine-exercise-card--reordering',
        ),
      ).toBeFalse();
    });

    it('el preview no duplica ids ni tabindex de la tarjeta', () => {
      enableReorder();
      surface.id = 'routine-card-original';
      const inner = surface.querySelector('.app-card') as HTMLElement;
      inner.id = 'routine-card-inner';
      inner.setAttribute('tabindex', '0');

      reorderPointer(name(), 'pointerdown', 100);
      reorderPointer(name(), 'pointermove', 160);
      const clone = preview();

      expect(clone).not.toBeNull();
      expect(clone?.hasAttribute('id')).toBeFalse();
      expect(clone?.querySelector('[id]')).toBeNull();
      expect(clone?.querySelector('[tabindex]')).toBeNull();

      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
    });

    it('elimina el preview al cancelar con Escape, pointercancel, blur o destruir', () => {
      enableReorder();

      const start = (): void => {
        reorderPointer(name(), 'pointerdown', 120);
        reorderPointer(name(), 'pointermove', 160);
        expect(preview()).not.toBeNull();
      };

      start();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(preview()).toBeNull();

      start();
      document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7 }));
      expect(preview()).toBeNull();

      start();
      window.dispatchEvent(new Event('blur'));
      expect(preview()).toBeNull();

      start();
      component.ngOnDestroy();
      expect(preview()).toBeNull();
    });

    it('arrastra desde los datos y el descanso de la tarjeta', () => {
      enableReorder();
      const config = fixture.nativeElement.querySelector(
        '.routine-exercise-card__config',
      ) as HTMLElement;
      const rest = fixture.nativeElement.querySelector(
        '.routine-exercise-card__rest',
      ) as HTMLElement;
      const starts: unknown[] = [];
      const moves: number[] = [];
      let ends = 0;
      component.reorderStart.subscribe((event) => starts.push(event));
      component.reorderMove.subscribe((y) => moves.push(y));
      component.reorderEnd.subscribe(() => ends++);

      for (const element of [config, rest]) {
        reorderPointer(element, 'pointerdown', 100);
        reorderPointer(element, 'pointermove', 140);
        document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientY: 210 }));
        document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
      }

      expect(starts.length).toBe(2);
      expect(moves.filter((y) => y === 210).length).toBe(2);
      expect(ends).toBe(2);
    });

    it('arrastra desde el fondo de la superficie de la tarjeta', () => {
      enableReorder();
      const starts: unknown[] = [];
      const moves: number[] = [];
      let ends = 0;
      component.reorderStart.subscribe((event) => starts.push(event));
      component.reorderMove.subscribe((y) => moves.push(y));
      component.reorderEnd.subscribe(() => ends++);

      reorderPointer(surface, 'pointerdown', 100);
      reorderPointer(surface, 'pointermove', 150);
      document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientY: 220 }));
      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));

      expect(starts.length).toBe(1);
      expect(moves).toContain(220);
      expect(ends).toBe(1);
    });

    it('clic sin movimiento no inicia la reordenaciÃ³n ni abre acciones', () => {
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      reorderPointer(name(), 'pointerdown', 100);
      reorderPointer(name(), 'pointerup', 100);

      expect(starts).toEqual([]);
      expect(preview()).toBeNull();
      expect(component.openAction).toBeNull();
      expect(emitted).toEqual([]);
    });

    it('el swipe horizontal sigue abriendo Editar y Eliminar', () => {
      enableReorder();

      pointer('pointerdown', 100, 100);
      pointer('pointermove', 170, 100);
      pointer('pointerup', 170, 100);
      expect(emitted).toEqual(['edit']);

      component.openAction = null;
      fixture.detectChanges();

      pointer('pointerdown', 100, 100);
      pointer('pointermove', 30, 100);
      pointer('pointerup', 30, 100);
      expect(emitted).toEqual(['edit', 'delete']);
    });

    it('sin reordenación posible el gesto táctil vertical no bloquea el scroll', () => {
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      const down = new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        clientX: 40,
        clientY: 100,
        pointerId: 9,
        pointerType: 'touch',
        button: 0,
      });
      name().dispatchEvent(down);

      const move = new PointerEvent('pointermove', {
        bubbles: true,
        cancelable: true,
        clientX: 40,
        clientY: 180,
        pointerId: 9,
        pointerType: 'touch',
        button: 0,
      });
      name().dispatchEvent(move);

      expect(starts).toEqual([]);
      expect(move.defaultPrevented).toBeFalse();
      expect(component.dragging).toBeFalse();
      expect(preview()).toBeNull();
    });

    it('no inicia arrastre con el botÃ³n secundario del ratÃ³n', () => {
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      reorderPointer(name(), 'pointerdown', 120, { button: 2 });
      reorderPointer(name(), 'pointermove', 180, { button: 2 });

      expect(starts).toEqual([]);
    });

    it('reorderable=false bloquea la reordenaciÃ³n vertical', () => {
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      reorderPointer(name(), 'pointerdown', 100);
      reorderPointer(name(), 'pointermove', 160);

      expect(starts).toEqual([]);
      expect(component.dragging).toBeFalse();
    });

    it('saving=true bloquea la reordenaciÃ³n desde la superficie', () => {
      fixture.componentRef.setInput('saving', true);
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      reorderPointer(name(), 'pointerdown', 100);
      reorderPointer(name(), 'pointermove', 160);

      expect(starts).toEqual([]);
    });

    it('reordering=true bloquea la reordenaciÃ³n', () => {
      fixture.componentRef.setInput('reordering', true);
      fixture.detectChanges();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      reorderPointer(name(), 'pointerdown', 100);
      reorderPointer(name(), 'pointermove', 160);

      expect(starts).toEqual([]);
    });

    it('las zonas de acciÃ³n no inician el arrastre', () => {
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      const fakeAction = document.createElement('button');
      fakeAction.type = 'button';
      fakeAction.className = 'routine-exercise-card__action';
      surface.appendChild(fakeAction);

      reorderPointer(fakeAction, 'pointerdown', 100);
      reorderPointer(fakeAction, 'pointermove', 170);

      expect(starts).toEqual([]);
      expect(component.dragging).toBeFalse();

      fakeAction.remove();
    });

    it('emite reorderMove y reorderEnd filtrando por pointerId', () => {
      enableReorder();
      const moves: number[] = [];
      let ends = 0;
      component.reorderMove.subscribe((y) => moves.push(y));
      component.reorderEnd.subscribe(() => ends++);

      reorderPointer(name(), 'pointerdown', 120);
      reorderPointer(name(), 'pointermove', 150);
      document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 99, clientY: 500 }));
      document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientY: 240 }));
      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));

      expect(moves[moves.length - 1]).toBe(240);
      expect(moves).not.toContain(500);
      expect(ends).toBe(1);
    });

    it('suprimir el clic posterior a un arrastre evita acciones', () => {
      enableReorder();
      component.openAction = 'edit';
      fixture.detectChanges();

      reorderPointer(name(), 'pointerdown', 100);
      reorderPointer(name(), 'pointermove', 150);
      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));

      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      name().dispatchEvent(click);

      expect(click.defaultPrevented).toBeTrue();
      expect(component.openAction).toBeNull();
      expect(emitted).toEqual([null]);
    });

    it('Escape cancela el arrastre sin emitir reorderEnd', () => {
      enableReorder();
      let ends = 0;
      let cancels = 0;
      component.reorderEnd.subscribe(() => ends++);
      component.reorderCancel.subscribe(() => cancels++);

      reorderPointer(name(), 'pointerdown', 120);
      reorderPointer(name(), 'pointermove', 160);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(ends).toBe(0);
      expect(cancels).toBe(1);

      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
      expect(ends).toBe(0);
    });

    it('pointercancel y blur cancelan el arrastre', () => {
      enableReorder();
      let cancels = 0;
      component.reorderCancel.subscribe(() => cancels++);

      reorderPointer(name(), 'pointerdown', 120);
      reorderPointer(name(), 'pointermove', 160);
      document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7 }));
      expect(cancels).toBe(1);

      reorderPointer(name(), 'pointerdown', 120);
      reorderPointer(name(), 'pointermove', 160);
      window.dispatchEvent(new Event('blur'));
      expect(cancels).toBe(2);
    });

    it('el estado reordering bloquea el swipe de la superficie', () => {
      fixture.componentRef.setInput('reordering', true);
      fixture.detectChanges();

      pointer('pointerdown', 100, 100);
      pointer('pointermove', 170, 100);
      pointer('pointerup', 170, 100);

      expect(component.openAction).toBeNull();
      expect(emitted).toEqual([]);
    });

    it('reordering no recentra la acciÃ³n abierta', () => {
      fixture.componentRef.setInput('reordering', true);
      fixture.detectChanges();

      component.openAction = 'edit';

      expect(component.openAction).toBe('edit');
      expect(component.offset).toBe(0);
    });
  });

  describe('arrastre táctil con pulsación larga', () => {
    function name(): HTMLElement {
      return fixture.nativeElement.querySelector('.routine-exercise-card__name') as HTMLElement;
    }

    function touchPointer(
      element: HTMLElement,
      type: string,
      y: number,
      x = 40,
      options: PointerEventInit = {},
    ): PointerEvent {
      const event = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        pointerId: 9,
        pointerType: 'touch',
        button: 0,
        ...options,
      });
      element.dispatchEvent(event);
      return event;
    }

    function touchMove(): Event {
      const event = new Event('touchmove', { bubbles: true, cancelable: true });
      document.dispatchEvent(event);
      return event;
    }

    it('mantener pulsada la tarjeta inicia la reordenación, muestra preview y emite al soltar', fakeAsync(() => {
      enableReorder();
      spyOn(surface, 'getBoundingClientRect').and.returnValue({
        left: 100,
        top: 200,
        width: 320,
        height: 120,
        right: 420,
        bottom: 320,
        x: 100,
        y: 200,
        toJSON: () => ({}),
      } as DOMRect);

      const starts: unknown[] = [];
      const moves: number[] = [];
      let ends = 0;
      let cancels = 0;
      component.reorderStart.subscribe((event) => starts.push(event));
      component.reorderMove.subscribe((y) => moves.push(y));
      component.reorderEnd.subscribe(() => ends++);
      component.reorderCancel.subscribe(() => cancels++);

      touchPointer(name(), 'pointerdown', 150);
      expect(starts).toEqual([]);
      expect(preview()).toBeNull();

      tick(LONG_PRESS_MS);

      expect(starts).toEqual([{ id: 're-1', clientY: 150, pointerId: 9 }]);
      expect(component.reorderActive).toBeTrue();
      expect(preview()).not.toBeNull();
      expect(touchMove().defaultPrevented).toBeTrue();

      document.dispatchEvent(
        new PointerEvent('pointermove', { pointerId: 9, clientX: 40, clientY: 220 }),
      );
      expect(moves[moves.length - 1]).toBe(220);

      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9 }));

      expect(ends).toBe(1);
      expect(cancels).toBe(0);
      expect(preview()).toBeNull();
      expect(touchMove().defaultPrevented).toBeFalse();
      // La tarjeta solo emite intenciones: no abre Editar/Eliminar ni navega.
      expect(emitted).toEqual([]);
      flush();
    }));

    it('deslizar antes de la pulsación larga no reordena y deja hacer scroll', fakeAsync(() => {
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      touchPointer(name(), 'pointerdown', 100);
      const move = touchPointer(name(), 'pointermove', 180);

      expect(starts).toEqual([]);
      expect(component.dragging).toBeFalse();
      expect(move.defaultPrevented).toBeFalse();
      expect(touchMove().defaultPrevented).toBeFalse();

      tick(LONG_PRESS_MS);

      expect(starts).toEqual([]);
      expect(preview()).toBeNull();
      flush();
    }));

    it('un toque sin movimiento no inicia la reordenación ni abre acciones', () => {
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      touchPointer(name(), 'pointerdown', 100);
      touchPointer(name(), 'pointerup', 100);

      expect(starts).toEqual([]);
      expect(preview()).toBeNull();
      expect(component.openAction).toBeNull();
      expect(emitted).toEqual([]);
      expect(touchMove().defaultPrevented).toBeFalse();
    });

    it('el swipe horizontal táctil sigue revelando Editar y no reordena', () => {
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      touchPointer(name(), 'pointerdown', 100, 100);
      touchPointer(name(), 'pointermove', 100, 170);
      touchPointer(name(), 'pointerup', 100, 170);

      expect(starts).toEqual([]);
      expect(preview()).toBeNull();
      expect(emitted).toEqual(['edit']);
      expect(component.offset).toBe(88);
    });

    it('la superficie usa pan-y siempre para no bloquear el scroll', () => {
      expect(getComputedStyle(surface).touchAction).toBe('pan-y');

      enableReorder();
      expect(getComputedStyle(surface).touchAction).toBe('pan-y');

      fixture.componentRef.setInput('reorderable', false);
      fixture.detectChanges();
      expect(getComputedStyle(surface).touchAction).toBe('pan-y');
    });

    it('saving, reordering y reorderable=false bloquean el arrastre táctil', () => {
      enableReorder();
      const starts: unknown[] = [];
      component.reorderStart.subscribe((event) => starts.push(event));

      fixture.componentRef.setInput('saving', true);
      fixture.detectChanges();
      touchPointer(name(), 'pointerdown', 100);
      touchPointer(name(), 'pointermove', 180);
      touchPointer(name(), 'pointerup', 180);

      fixture.componentRef.setInput('saving', false);
      fixture.componentRef.setInput('reordering', true);
      fixture.detectChanges();
      touchPointer(name(), 'pointerdown', 100);
      touchPointer(name(), 'pointermove', 180);
      touchPointer(name(), 'pointerup', 180);

      fixture.componentRef.setInput('reordering', false);
      fixture.componentRef.setInput('reorderable', false);
      fixture.detectChanges();
      touchPointer(name(), 'pointerdown', 100);
      touchPointer(name(), 'pointermove', 180);
      touchPointer(name(), 'pointerup', 180);

      expect(starts).toEqual([]);
      expect(preview()).toBeNull();
      expect(touchMove().defaultPrevented).toBeFalse();
    });

    it('Escape cancela el arrastre táctil ya iniciado sin emitir reorderEnd', fakeAsync(() => {
      enableReorder();
      let ends = 0;
      let cancels = 0;
      component.reorderEnd.subscribe(() => ends++);
      component.reorderCancel.subscribe(() => cancels++);

      touchPointer(name(), 'pointerdown', 100);
      tick(LONG_PRESS_MS);
      expect(component.reorderActive).toBeTrue();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(ends).toBe(0);
      expect(cancels).toBe(1);
      expect(preview()).toBeNull();
      expect(touchMove().defaultPrevented).toBeFalse();
      flush();
    }));
  });
});
