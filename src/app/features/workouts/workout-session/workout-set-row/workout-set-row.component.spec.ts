import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  WorkoutExerciseSlide,
  WorkoutSetRow,
} from '../../../../core/models/workout.model';
import { WorkoutSetRowComponent } from './workout-set-row.component';

/**
 * Spec de la fila de serie — ANG-016 (corrección del feedback del usuario).
 *
 * Componente presentacional: el check de una fila completada está
 * **habilitado** y emite `toggle` para desmarcarla (el padre decide entre
 * `POST` y `DELETE`), `deleting` muestra spinner/`aria-busy` y bloquea, y el
 * botón oculto «Eliminar» del swipe elimina la fila. El rojo queda reservado
 * para el estado `error` y la acción «Eliminar» (AV1).
 */
describe('WorkoutSetRowComponent', () => {
  let fixture: ComponentFixture<WorkoutSetRowComponent>;
  let component: WorkoutSetRowComponent;

  const baseRow: WorkoutSetRow = {
    setNumber: 2,
    repetitions: 10,
    weight: 60,
    status: 'pending',
    setId: null,
    errorMessage: null,
  };

  const slide: WorkoutExerciseSlide = {
    routineExerciseId: 're-1',
    exerciseId: '11111111-1111-4111-8111-111111111111',
    name: 'Press de banca',
    series: 2,
    repetitions: 10,
    weight: 60,
    restTimeSeconds: 90,
    order: 1,
    continuesNumbering: false,
    sets: [baseRow],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkoutSetRowComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkoutSetRowComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('slide', slide);
    fixture.componentRef.setInput('row', baseRow);
  });

  function render(patch: Partial<WorkoutSetRow> = {}): void {
    fixture.componentRef.setInput('row', { ...baseRow, ...patch });
    fixture.detectChanges();
  }

  function check(): HTMLButtonElement {
    const element = fixture.nativeElement.querySelector(
      '.workout-session__check',
    ) as HTMLButtonElement | null;
    if (element === null) {
      throw new Error('No existe el check de la fila');
    }
    return element;
  }

  function inputs(): HTMLInputElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        'input',
      ) as NodeListOf<HTMLInputElement>,
    );
  }

  it('una fila pendiente emite toggle y mantiene el swipe disponible al abrirse', () => {
    const toggles: number[] = [];
    component.toggle.subscribe(() => toggles.push(1));

    fixture.componentRef.setInput('deletable', true);
    fixture.componentRef.setInput('open', true);
    render();
    check().click();

    expect(toggles.length).toBe(1);
    expect(fixture.nativeElement.querySelector('.workout-session__set-delete')).not.toBeNull();
  });

  it('el check de una fila completada está habilitado, indica desmarcar y emite toggle', () => {
    const toggles: number[] = [];
    component.toggle.subscribe(() => toggles.push(1));

    render({ status: 'completed', setId: '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c' });

    expect(check().disabled).toBeFalse();
    expect(check().getAttribute('aria-disabled')).toBeNull();
    expect(check().getAttribute('aria-checked')).toBe('true');
    expect(check().getAttribute('aria-label')).toBe(
      'Serie 2 de Press de banca, 10 repeticiones, 60 kilogramos. Completada. Pulsa para desmarcar la serie.',
    );

    check().click();
    fixture.detectChanges();

    expect(toggles.length).toBe(1);
    // La fila sigue en el DOM: el check no la elimina.
    expect(fixture.nativeElement.querySelector('.workout-session__set')).not.toBeNull();
  });

  it('el check completado se bloquea solo con checkDisabled o deleting', () => {
    render({ status: 'completed', setId: '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c' });
    fixture.componentRef.setInput('checkDisabled', true);
    fixture.detectChanges();
    expect(check().disabled).toBeTrue();

    fixture.componentRef.setInput('checkDisabled', false);
    fixture.componentRef.setInput('deleting', true);
    fixture.detectChanges();
    expect(check().disabled).toBeTrue();
  });

  it('muestra el descanso configurado en la rutina y lo omite si es 0', () => {
    render();
    expect(fixture.nativeElement.textContent).toContain('Descanso 90 s');

    fixture.componentRef.setInput('slide', { ...slide, restTimeSeconds: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Descanso');
  });

  it('muestra la última ejecución de la serie y la oculta sin referencia', () => {
    fixture.componentRef.setInput('lastSet', {
      id: 'last-2',
      setNumber: 2,
      weight: 65.5,
      repetitions: 12,
      restDuration: 90,
      startedAt: '2026-11-28T10:00:00+00:00',
      finishedAt: '2026-11-28T10:01:00+00:00',
    });
    render();
    expect(fixture.nativeElement.textContent).toContain('Última');
    expect(fixture.nativeElement.textContent).toContain('12 × 65,5 kg');

    fixture.componentRef.setInput('lastSet', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Última');
  });

  it('el check de una fila en error conserva toggle y el botón Eliminar', () => {
    const toggles: number[] = [];
    component.toggle.subscribe(() => toggles.push(1));

    fixture.componentRef.setInput('deletable', true);
    fixture.componentRef.setInput('open', true);
    render({ status: 'error', errorMessage: 'No registrada' });
    check().click();

    expect(toggles.length).toBe(1);
    expect(fixture.nativeElement.querySelector('.workout-session__set-delete')).not.toBeNull();
  });

  it('la capa «Eliminar» no existe en una fila pendiente cerrada', () => {
    fixture.componentRef.setInput('deletable', true);
    fixture.componentRef.setInput('open', false);
    fixture.componentRef.setInput('swiping', false);
    render();

    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).toBeNull();
    expect(fixture.nativeElement.querySelector('.workout-session__set-delete')).toBeNull();
  });

  it('la capa «Eliminar» existe al abrir o al arrastrar la fila', () => {
    fixture.componentRef.setInput('deletable', true);

    fixture.componentRef.setInput('open', true);
    render();
    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).not.toBeNull();

    fixture.componentRef.setInput('open', false);
    fixture.componentRef.setInput('swiping', true);
    render();
    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).not.toBeNull();

    fixture.componentRef.setInput('swiping', false);
    render();
    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).toBeNull();
  });

  it('una fila completada con `deletable` revela «Eliminar» al abrir o arrastrar', () => {
    fixture.componentRef.setInput('deletable', true);
    fixture.componentRef.setInput('open', true);
    render({ status: 'completed', setId: '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c' });

    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete'),
    ).not.toBeNull();

    fixture.componentRef.setInput('open', false);
    fixture.componentRef.setInput('swiping', true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).not.toBeNull();

    fixture.componentRef.setInput('swiping', false);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).toBeNull();
  });

  it('el botón «Eliminar» emite remove al pulsarlo', () => {
    const removals: Event[] = [];
    component.remove.subscribe((event) => removals.push(event));

    fixture.componentRef.setInput('deletable', true);
    fixture.componentRef.setInput('open', true);
    render({ status: 'completed', setId: '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c' });

    const action = fixture.nativeElement.querySelector(
      '.workout-session__set-delete',
    ) as HTMLButtonElement;
    action.click();

    expect(removals.length).toBe(1);
  });

  it('una fila en error cerrada tampoco muestra la capa «Eliminar»', () => {
    fixture.componentRef.setInput('deletable', true);
    render({ status: 'error', errorMessage: 'No registrada' });

    expect(
      fixture.nativeElement.querySelector('.workout-session__set-delete-layer'),
    ).toBeNull();
  });

  it('con deleting muestra spinner, aria-busy, aria-disabled y «Eliminando…»', () => {
    fixture.componentRef.setInput('deleting', true);
    render({ status: 'completed', setId: '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c' });

    expect(fixture.nativeElement.querySelector('.workout-session__check-spinner')).not.toBeNull();
    expect(check().getAttribute('aria-busy')).toBe('true');
    expect(check().getAttribute('aria-disabled')).toBe('true');
    expect(check().disabled).toBeTrue();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Eliminando…');
  });

  it('con deleting bloquea los inputs y retira la acción de swipe', () => {
    fixture.componentRef.setInput('deleting', true);
    fixture.componentRef.setInput('deletable', true);
    render({ status: 'pending' });

    for (const input of inputs()) {
      expect(input.disabled).toBeTrue();
    }
    expect(fixture.nativeElement.querySelector('.workout-session__set-delete')).toBeNull();
  });

  it('respeta inputsDisabled sin deleting', () => {
    fixture.componentRef.setInput('inputsDisabled', true);
    render();

    for (const input of inputs()) {
      expect(input.disabled).toBeTrue();
    }
  });

  it('AV1: el host no pinta rojo; el rojo vive en la capa y en el estado error', () => {
    fixture.componentRef.setInput('deletable', true);
    fixture.componentRef.setInput('open', true);
    render();

    const host = getComputedStyle(fixture.nativeElement as HTMLElement);
    expect(host.backgroundColor).toBe('rgba(0, 0, 0, 0)');

    const layer = fixture.nativeElement.querySelector(
      '.workout-session__set-delete-layer',
    ) as HTMLElement;
    expect(getComputedStyle(layer).backgroundColor).toBe('rgb(225, 29, 72)');

    const row = fixture.nativeElement.querySelector(
      '.workout-session__set',
    ) as HTMLElement;
    expect(getComputedStyle(row).borderTopColor).toBe('rgb(214, 225, 240)');

    render({ status: 'error' });
    expect(getComputedStyle(row).borderTopColor).toBe('rgb(225, 29, 72)');

    render({ status: 'completed', setId: '9c8f2b1a-7d4e-4f6a-9b3c-1e2d3f4a5b6c' });
    expect(getComputedStyle(row).borderTopColor).toBe('rgb(4, 120, 87)');
  });
});
