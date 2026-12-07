import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  inject,
} from '@angular/core';

import { ROUTINE_DAYS, Routine } from '../../../../core/models/routine.model';
import { CardComponent } from '../../../../shared/components/card/card.component';
import { RoutineMascotComponent } from '../../../../shared/components/routine-mascot/routine-mascot.component';

/** Acción revelada por el gesto de la tarjeta. */
export type RoutineCardAction = 'edit' | 'delete';

/** Icono del resumen de frecuencia. */
export type RoutineFrequencyIcon = 'calendar' | 'interval' | 'occasional' | 'none';

/** Resumen visual de la frecuencia de una rutina. */
export interface RoutineFrequencyView {
  readonly icon: RoutineFrequencyIcon;
  readonly text: string;
  readonly days: readonly string[];
}

/** Ancho de cada capa de acción (5.5rem ≈ 88 px). */
const ACTION_WIDTH = 88;

/** Desplazamiento mínimo para dejar una acción abierta (44 px). */
const OPEN_THRESHOLD = 44;

/** Movimiento mínimo para decidir el eje del gesto. */
const AXIS_THRESHOLD = 8;

/**
 * Días canónicos de `daysOfWeek` en español y orden lunes→domingo.
 * Ignora valores desconocidos y no inventa datos.
 */
export function spanishDays(daysOfWeek: string | null | undefined): readonly string[] {
  if (!daysOfWeek) {
    return [];
  }

  const values = new Set(
    daysOfWeek
      .split(',')
      .map((day) => day.trim())
      .filter((day) => day.length > 0),
  );

  return ROUTINE_DAYS.filter((day) => values.has(day.value)).map(
    (day) => day.name.charAt(0).toUpperCase() + day.name.slice(1),
  );
}

/**
 * Presentación de la frecuencia según `frequencyType` (D6):
 * días específicos, cada X días, ocasional o sin programación.
 */
export function routineFrequencyView(routine: Routine): RoutineFrequencyView {
  switch (routine.frequencyType) {
    case 1: {
      const days = spanishDays(routine.daysOfWeek);
      return { icon: 'calendar', text: days.join(', ') || 'Días específicos', days };
    }
    case 2:
      return {
        icon: 'interval',
        text:
          routine.intervalDays === null || routine.intervalDays === undefined
            ? 'Sin programación'
            : `Cada ${routine.intervalDays} ${routine.intervalDays === 1 ? 'día' : 'días'}`,
        days: [],
      };
    case 3:
      return { icon: 'occasional', text: 'Ocasional', days: [] };
    default:
      return { icon: 'none', text: 'Sin programación', days: [] };
  }
}

/**
 * Tarjeta de rutina — ANG-009 / ANG-012 / ANG-014 / ANG-015.
 *
 * Superficie desplazable con acciones reveladas por swipe (Pointer Events,
 * ratón y touch). El padre controla qué tarjeta está abierta mediante
 * `openAction` y `openActionChange`. Editar (ANG-012) emite `edit` y Eliminar
 * (ANG-014) emite `delete`; la tarjeta no conoce el modal ni ejecuta HTTP.
 *
 * ANG-015 (D1a) sustituye temporalmente el menú kebab por un botón de play que
 * emite `start`. **Excepción de accesibilidad aceptada:** con el kebab retirado,
 * Editar/Eliminar quedan solo por puntero (`tabindex="-1"` y capas
 * `aria-hidden`), sin vía de teclado en esta etapa. El botón de acción conserva
 * el foco visible y es la única parada de foco de la tarjeta.
 *
 * La ampliación ANG-015 usa un único botón a la derecha del nombre: play para
 * iniciar y el mismo botón convertido en Continuar cuando la rutina es la del
 * entrenamiento activo. La cabecera también aloja la mascota decorativa con los
 * músculos de la rutina; el botón sigue dentro de ella y no dispara el swipe.
 */
@Component({
  selector: 'app-routine-card',
  standalone: true,
  imports: [CardComponent, RoutineMascotComponent],
  templateUrl: './routine-card.component.html',
  styleUrl: './routine-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutineCardComponent {
  @Input({ required: true }) routine!: Routine;
  /** `slug` de los músculos que entrena la rutina, para el glow de la mascota. */
  @Input() muscles: readonly string[] = [];
  /** Inicio en vuelo en esta tarjeta: spinner y `aria-busy`. */
  @Input() starting = false;
  /** Hay otro inicio en vuelo (u otra operación bloqueante): play deshabilitado. */
  @Input() startDisabled = false;
  /** La rutina es la del entrenamiento activo: el botón cambia a Continuar. */
  @Input() active = false;
  @Output() readonly openActionChange = new EventEmitter<RoutineCardAction | null>();
  /** Intención de editar la rutina (swipe derecho) — ANG-012. */
  @Output() readonly edit = new EventEmitter<void>();
  /** Intención de eliminar la rutina (swipe izquierdo) — ANG-014. */
  @Output() readonly delete = new EventEmitter<void>();
  /** Intención de iniciar el entrenamiento (play) — ANG-015 (D1a). */
  @Output() readonly start = new EventEmitter<void>();
  /** Intención de continuar el entrenamiento activo (botón derecho) — D13. */
  @Output() readonly continue = new EventEmitter<void>();

  offset = 0;
  dragging = false;

  private action: RoutineCardAction | null = null;
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startOffset = 0;
  private axis: 'none' | 'horizontal' | 'vertical' = 'none';
  private moved = false;
  private suppressClick = false;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Acción abierta controlada por el padre. */
  @Input()
  set openAction(value: RoutineCardAction | null) {
    this.action = value;
    if (!this.dragging) {
      this.snapTo(value);
    }
  }

  get openAction(): RoutineCardAction | null {
    return this.action;
  }

  get frequency(): RoutineFrequencyView {
    return routineFrequencyView(this.routine);
  }

  onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) {
      return;
    }

    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.startOffset = this.offset;
    this.axis = 'none';
    this.moved = false;
    this.suppressClick = false;
    this.dragging = true;

    const element = event.currentTarget as HTMLElement | null;
    try {
      element?.setPointerCapture?.(event.pointerId);
    } catch {
      // Los eventos sintéticos de las pruebas pueden no tener un puntero activo.
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging || event.pointerId !== this.pointerId) {
      return;
    }

    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;

    if (this.axis === 'none') {
      if (Math.abs(dx) < AXIS_THRESHOLD && Math.abs(dy) < AXIS_THRESHOLD) {
        return;
      }

      this.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      if (this.axis === 'vertical') {
        this.cancelGesture();
        return;
      }
    }

    if (this.axis !== 'horizontal') {
      return;
    }

    this.moved = true;
    this.offset = this.clamp(this.startOffset + dx);
  }

  onPointerUp(event: PointerEvent): void {
    if (!this.dragging || event.pointerId !== this.pointerId) {
      return;
    }

    this.dragging = false;
    this.releasePointer(event);
    this.pointerId = null;

    if (this.axis !== 'horizontal') {
      this.snapTo(this.action);
      return;
    }

    this.suppressClick = this.moved;

    if (this.offset >= OPEN_THRESHOLD) {
      this.open('edit');
    } else if (this.offset <= -OPEN_THRESHOLD) {
      this.open('delete');
    } else {
      this.open(null);
    }
  }

  onPointerCancel(): void {
    this.cancelGesture();
  }

  onSurfaceClick(event: MouseEvent): void {
    if (this.suppressClick) {
      event.preventDefault();
      event.stopPropagation();
      this.suppressClick = false;
      return;
    }

    if (this.action !== null) {
      event.preventDefault();
      this.open(null);
    }
  }

  /**
   * Emite la intención de edición sin propagar el gesto/click a la tarjeta.
   * Deja que el listado navegue con el `routineId`.
   */
  requestEdit(event: Event): void {
    event.stopPropagation();
    this.edit.emit();
  }

  /**
   * Emite la intención de eliminar sin propagar el gesto/click a la tarjeta.
   * Cierra la acción revelada; el listado orquesta la confirmación.
   */
  requestDelete(event: Event): void {
    event.stopPropagation();
    this.open(null);
    this.delete.emit();
  }

  /**
   * Pide iniciar el entrenamiento. No ejecuta HTTP: el listado es el dueño del
   * `POST /api/workouts`. Cierra cualquier swipe abierto y emite una sola vez.
   */
  requestStart(event: Event): void {
    event.stopPropagation();

    if (this.starting || this.startDisabled) {
      return;
    }

    this.closeAction();
    this.start.emit();
  }

  /**
   * Pide continuar el entrenamiento activo desde el mismo botón derecho.
   *
   * No ejecuta HTTP: cierra el swipe y emite una sola vez. El listado decide la
   * navegación con `workoutId`/`routineId`.
   */
  requestContinue(event: Event): void {
    event.stopPropagation();

    if (!this.active) {
      return;
    }

    this.closeAction();
    this.continue.emit();
  }

  /**
   * Pulsar fuera de la tarjeta cierra, si hay una acción revelada por el swipe,
   * la acción y recentra la tarjeta (ajuste UX).
   */
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (this.isInsideHost(event.target)) {
      return;
    }

    this.closeAction();
  }

  /**
   * Mover el foco fuera de la tarjeta también recentra y cierra la acción
   * revelada. El play está dentro del host, por lo que no provoca el cierre.
   */
  @HostListener('document:focusin', ['$event'])
  onDocumentFocusIn(event: FocusEvent): void {
    if (this.isInsideHost(event.target)) {
      return;
    }

    this.closeAction();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.action !== null) {
      this.open(null);
    }
  }

  private open(action: RoutineCardAction | null): void {
    this.action = action;
    this.snapTo(action);
    this.openActionChange.emit(action);
  }

  /** Cierra la acción revelada y emite `null` solo si había una abierta. */
  private closeAction(): void {
    if (this.action === null) {
      return;
    }

    this.open(null);
  }

  private isInsideHost(target: EventTarget | null): boolean {
    return target instanceof Node && this.host.nativeElement.contains(target);
  }

  private cancelGesture(): void {
    this.dragging = false;
    this.axis = 'none';
    this.pointerId = null;
    this.snapTo(this.action);
  }

  private snapTo(action: RoutineCardAction | null): void {
    this.offset = action === 'edit' ? ACTION_WIDTH : action === 'delete' ? -ACTION_WIDTH : 0;
  }

  private clamp(dx: number): number {
    return Math.max(-ACTION_WIDTH, Math.min(ACTION_WIDTH, dx));
  }

  private releasePointer(event: PointerEvent): void {
    const element = event.currentTarget as HTMLElement | null;
    if (element?.hasPointerCapture?.(event.pointerId)) {
      element.releasePointerCapture(event.pointerId);
    }
  }
}
