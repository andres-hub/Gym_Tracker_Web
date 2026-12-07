import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WorkoutSummary } from '../../../../core/models/workout.model';
import { WorkoutHistoryCardComponent } from './workout-history-card.component';

function makeWorkout(overrides: Partial<WorkoutSummary> = {}): WorkoutSummary {
  return {
    id: 'workout-1',
    startedAt: '2026-11-06T18:00:00.000Z',
    finishedAt: '2026-11-06T19:05:00.000Z',
    routineName: 'Push A',
    status: 1,
    durationSeconds: 3900,
    ...overrides,
  };
}

function activeWorkout(overrides: Partial<WorkoutSummary> = {}): WorkoutSummary {
  return makeWorkout({
    status: 0,
    finishedAt: null,
    durationSeconds: null,
    ...overrides,
  });
}

function pointer(
  type: string,
  clientX: number,
  clientY = 0,
  pointerId = 1,
): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId,
    pointerType: 'touch',
    isPrimary: true,
    clientX,
    clientY,
  });
}

describe('WorkoutHistoryCardComponent', () => {
  let fixture: ComponentFixture<WorkoutHistoryCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkoutHistoryCardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkoutHistoryCardComponent);
  });

  function render(
    workout: WorkoutSummary,
    canContinue = false,
  ): void {
    fixture.componentInstance.workout = workout;
    fixture.componentInstance.canContinue = canContinue;
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('pinta la mascota con los músculos de la rutina', () => {
    render(makeWorkout());
    fixture.componentRef.setInput('muscles', ['back', 'rear-delts']);
    fixture.detectChanges();

    const mascot = element().querySelector('app-routine-mascot') as HTMLElement | null;

    expect(mascot).not.toBeNull();
    expect(mascot?.querySelector('.routine-mascot__base')?.getAttribute('src')).toBe(
      'assets/mascot/mascot-muscles-back.png',
    );
    expect(mascot?.querySelectorAll('.routine-mascot__glow').length).toBe(2);
  });

  function surface(): HTMLElement {
    return element().querySelector(
      '.workout-history-card__surface',
    ) as HTMLElement;
  }

  function actionButton(): HTMLButtonElement {
    return element().querySelector(
      '.workout-history-card__action-button',
    ) as HTMLButtonElement;
  }

  function visibleButtonWithText(text: string): HTMLButtonElement | null {
    return (
      Array.from(element().querySelectorAll('button')).find(
        (button) =>
          button.closest('.workout-history-card__action') === null &&
          (button.textContent ?? '').includes(text),
      ) ?? null
    );
  }

  function continueButton(): HTMLButtonElement | null {
    return visibleButtonWithText('Continuar');
  }

  function swipe(dx: number, dy = 0): void {
    const target = surface();
    target.dispatchEvent(pointer('pointerdown', 100, 100));
    target.dispatchEvent(pointer('pointermove', 100 + dx, 100 + dy));
    target.dispatchEvent(pointer('pointerup', 100 + dx, 100 + dy));
    fixture.detectChanges();
  }

  it('renderiza una tarjeta app-card con un artículo semántico y su título', () => {
    render(makeWorkout());

    const card = element().querySelector('app-card');
    const article = element().querySelector('.workout-history-card');
    const title = element().querySelector('h2');

    expect(card).not.toBeNull();
    expect(article).not.toBeNull();
    expect(title?.textContent).toContain('Push A');
    expect(article?.getAttribute('aria-labelledby')).toBe(title?.id ?? null);
    expect(title?.getAttribute('title')).toBe('Push A');
  });

  it('muestra fecha y hora de inicio con un elemento time', () => {
    render(makeWorkout());

    const time = element().querySelector('time');

    expect(time?.getAttribute('datetime')).toBe('2026-11-06T18:00:00.000Z');
    expect(time?.textContent ?? '').toContain('2026');
  });

  it('muestra «Finalizado» y la duración formateada', () => {
    render(makeWorkout({ durationSeconds: 3900 }));

    const status = element().querySelector('.workout-history-card__status');
    const meta = element().querySelector('.workout-history-card__meta');

    expect(status?.textContent).toContain('Finalizado');
    expect(meta?.textContent).toContain('1 h 5 min');
    expect(
      element().querySelector('.workout-history-card')?.getAttribute('aria-describedby'),
    ).toBe(meta?.id ?? null);
  });

  it('formatea duraciones cortas como «< 1 min»', () => {
    render(makeWorkout({ durationSeconds: 0 }));

    expect(
      element().querySelector('.workout-history-card__meta')?.textContent,
    ).toContain('< 1 min');
  });

  it('muestra «En curso» y no estima duración en un activo', () => {
    render(activeWorkout());

    const status = element().querySelector('.workout-history-card__status');

    expect(status?.textContent).toContain('En curso');
    expect(element().querySelector('.workout-history-card__meta')).toBeNull();
    expect(
      element().querySelector('.workout-history-card')?.getAttribute('aria-describedby'),
    ).toBeNull();
  });

  it('no repite un botón visible «Detalles» en el pie (swipe-only)', () => {
    render(makeWorkout());

    const article = element().querySelector('.workout-history-card');

    expect(visibleButtonWithText('Detalles')).toBeNull();
    expect(element().querySelector('.workout-history-card__actions')).toBeNull();
    expect(article?.getAttribute('role')).toBeNull();
    // Solo foco programático al volver del detalle; no es un control de teclado.
    expect(article?.getAttribute('tabindex')).toBe('-1');
  });

  it('usa una capa de acción decorativa fuera del orden de tabulación', () => {
    render(makeWorkout());

    const layer = element().querySelector('.workout-history-card__action');

    expect(layer?.getAttribute('aria-hidden')).toBe('true');
    expect(actionButton().getAttribute('tabindex')).toBe('-1');
    expect(actionButton().textContent).toContain('Detalles');
  });

  it('mantiene la acción oculta con objetivo mínimo de 44×44', () => {
    render(makeWorkout());

    const rect = actionButton().getBoundingClientRect();
    const style = getComputedStyle(actionButton());

    expect(Number.parseFloat(style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
  });

  it('usa una capa de acción de 88 px y no bloquea el scroll vertical', () => {
    render(makeWorkout());

    const layer = element().querySelector(
      '.workout-history-card__action',
    ) as HTMLElement;

    expect(getComputedStyle(layer).width).toBe('88px');
    expect(getComputedStyle(surface()).touchAction).toBe('pan-y');
  });

  it('conserva el área en reposo sin fondo, borde ni sombra propios', () => {
    render(makeWorkout());

    const shell = element().querySelector(
      '.workout-history-card-shell',
    ) as HTMLElement;
    const shellStyle = getComputedStyle(shell);
    const surfaceStyle = getComputedStyle(surface());

    // El shell ocupa todo el ancho del host; la superficie visible la aporta
    // `app-card`, que también llena el shell.
    expect(Math.round(shell.getBoundingClientRect().width)).toBe(
      Math.round(element().getBoundingClientRect().width),
    );
    expect(Math.round(surface().getBoundingClientRect().width)).toBe(
      Math.round(shell.getBoundingClientRect().width),
    );

    expect(shellStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(shellStyle.borderTopWidth).toBe('0px');
    expect(shellStyle.boxShadow).toBe('none');
    expect(shellStyle.borderTopLeftRadius).toBe('0px');

    expect(surfaceStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(surfaceStyle.borderTopLeftRadius).toBe('0px');
  });

  it('no añade altura con la capa oculta del swipe', () => {
    render(makeWorkout());

    const shellRect = (
      element().querySelector('.workout-history-card-shell') as HTMLElement
    ).getBoundingClientRect();
    const surfaceRect = surface().getBoundingClientRect();

    expect(Math.abs(shellRect.height - surfaceRect.height)).toBeLessThanOrEqual(1);
  });

  it('no ofrece «Continuar» en una tarjeta finalizada', () => {
    render(makeWorkout());

    expect(continueButton()).toBeNull();
    expect(element().querySelector('.workout-history-card__actions')).toBeNull();
  });

  it('ofrece «Continuar» en la activa con canContinue y emite continue', () => {
    render(activeWorkout(), true);

    const button = continueButton();
    let continued = 0;
    let opened = 0;

    fixture.componentInstance.continue.subscribe(() => (continued += 1));
    fixture.componentInstance.details.subscribe(() => (opened += 1));

    expect(button).not.toBeNull();
    expect(button?.textContent).toContain('Continuar');
    expect(button?.textContent).toContain('Push A');
    expect(visibleButtonWithText('Detalles')).toBeNull();

    button?.click();

    expect(continued).toBe(1);
    expect(opened).toBe(0);
  });

  it('emite «Detalles» una sola vez desde la acción oculta tras el swipe', () => {
    render(makeWorkout());

    let opened = 0;
    fixture.componentInstance.details.subscribe(() => (opened += 1));

    swipe(60);
    expect(fixture.componentInstance.openAction).toBe('details');

    actionButton().click();
    fixture.detectChanges();

    expect(opened).toBe(1);
    expect(fixture.componentInstance.openAction).toBeNull();
    expect(fixture.componentInstance.offset).toBe(0);
  });

  it('abre la acción con swipe derecho y la deja a 88 px', () => {
    render(makeWorkout());

    const changes: Array<'details' | null> = [];
    fixture.componentInstance.openActionChange.subscribe((value) =>
      changes.push(value),
    );

    swipe(60);

    expect(fixture.componentInstance.openAction).toBe('details');
    expect(fixture.componentInstance.offset).toBe(88);
    expect(changes).toEqual(['details']);
  });

  it('exige superar el umbral de 44 px y el eje de 8 px', () => {
    render(makeWorkout());

    swipe(20);
    expect(fixture.componentInstance.openAction).toBeNull();
    expect(fixture.componentInstance.offset).toBe(0);

    swipe(5, 60);
    expect(fixture.componentInstance.openAction).toBeNull();
    expect(fixture.componentInstance.offset).toBe(0);
  });

  it('no revela nada con swipe hacia la izquierda', () => {
    render(makeWorkout());

    swipe(-80);

    expect(fixture.componentInstance.openAction).toBeNull();
    expect(fixture.componentInstance.offset).toBe(0);
  });

  it('respeta openAction externo y lo refleja en el desplazamiento', () => {
    render(makeWorkout());

    fixture.componentInstance.openAction = 'details';
    fixture.detectChanges();
    expect(fixture.componentInstance.offset).toBe(88);

    fixture.componentInstance.openAction = null;
    fixture.detectChanges();
    expect(fixture.componentInstance.offset).toBe(0);
  });

  it('cierra al pulsar fuera, al mover el foco fuera y con Escape', () => {
    render(makeWorkout());
    const changes: Array<'details' | null> = [];
    fixture.componentInstance.openActionChange.subscribe((value) =>
      changes.push(value),
    );

    fixture.componentInstance.openAction = 'details';
    document.body.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.openAction).toBeNull();

    fixture.componentInstance.openAction = 'details';
    document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.openAction).toBeNull();

    fixture.componentInstance.openAction = 'details';
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.openAction).toBeNull();
    expect(changes).toEqual([null, null, null]);
  });

  it('no cierra la acción si el puntero o el foco nacen dentro de la tarjeta', () => {
    render(makeWorkout());
    fixture.componentInstance.openAction = 'details';
    fixture.detectChanges();

    surface().dispatchEvent(pointer('pointerdown', 100));
    surface().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    fixture.detectChanges();

    expect(fixture.componentInstance.openAction).toBe('details');
    surface().dispatchEvent(pointer('pointercancel', 100));
  });

  it('no inicia el swipe desde un botón de la tarjeta', () => {
    render(activeWorkout(), true);

    const button = continueButton();
    expect(button).not.toBeNull();

    button?.dispatchEvent(pointer('pointerdown', 100, 100));
    button?.dispatchEvent(pointer('pointermove', 200, 100));
    button?.dispatchEvent(pointer('pointerup', 200, 100));
    fixture.detectChanges();

    expect(fixture.componentInstance.dragging).toBeFalse();
    expect(fixture.componentInstance.offset).toBe(0);
    expect(fixture.componentInstance.openAction).toBeNull();
  });

  it('suprime el clic posterior al arrastre y cierra con el siguiente', () => {
    render(makeWorkout());
    swipe(60);

    const target = surface();
    const first = new MouseEvent('click', { bubbles: true, cancelable: true });
    target.dispatchEvent(first);
    fixture.detectChanges();

    expect(first.defaultPrevented).toBeTrue();
    expect(fixture.componentInstance.openAction).toBe('details');

    const second = new MouseEvent('click', { bubbles: true, cancelable: true });
    target.dispatchEvent(second);
    fixture.detectChanges();

    expect(fixture.componentInstance.openAction).toBeNull();
  });

  it('comunica el estado con texto además del color', () => {
    render(makeWorkout());

    const status = element().querySelector('.workout-history-card__status');

    expect(status?.textContent?.trim()).toBe('Finalizado');
    expect(status?.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});
