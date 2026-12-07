import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  HostListener,
  Input,
  OnDestroy,
  Output,
  inject,
} from '@angular/core';

import { RoutineExercise } from '../../../../core/models/routine.model';
import { CardComponent } from '../../../../shared/components/card/card.component';

/** Acción revelada por el gesto de la tarjeta de ejercicio. */
export type RoutineExerciseAction = 'edit' | 'delete';

/** Inicio de un arrastre de reordenación emitido al componente padre. */
export interface ReorderStartEvent {
  readonly id: string;
  readonly clientY: number;
  readonly pointerId: number;
}

const ACTION_WIDTH = 88;
const OPEN_THRESHOLD = 44;
const AXIS_THRESHOLD = 8;

/** Pulsación larga para iniciar el reordenamiento táctil (ms). */
export const LONG_PRESS_MS = 600;

/**
 * Tarjeta de ejercicio de una rutina — ANG-011 / ANG-013.
 *
 * Replica el patrón de swipe de las tarjetas de rutina de ANG-009:
 * derecha revela Editar, izquierda revela Eliminar, una sola tarjeta abierta
 * (controlada por el padre) y las acciones solo se revelan al deslizar,
 * sin iconos visibles en la tarjeta.
 *
 * ANG-013 añade reordenación vertical con ratón y táctil (D5.2): no hay
 * alternativa por teclado ni botones «Subir»/«Bajar». **Toda la superficie de
 * la tarjeta** inicia el arrastre (D1 revisada) y no hay asa ni cuadro de puntos
 * (ajuste D1.2). El arrastre es **inmediato** en ambos tipos de puntero al
 * cruzar el umbral de eje: con táctil no hay pulsación larga. La superficie usa
 * `touch-action: none` cuando es reordenable y `pan-y` cuando no lo es, de modo
 * que el scroll de la pantalla se hace desde la cabecera, los huecos entre
 * tarjetas o el borde de la lista. El mismo umbral de eje que el swipe decide:
 * horizontal → Editar/Eliminar; vertical → reordenar. Al iniciar el gesto se
 * crea un clon visual flotante que sigue al puntero, la tarjeta original se
 * atenúa y se bloquea el scroll táctil con `touchmove` + `preventDefault` no
 * pasivo como protección adicional. La tarjeta no conoce el array completo:
 * emite las intenciones de arrastre y el padre calcula el destino, reordena y
 * persiste.
 */
@Component({
  selector: 'app-routine-exercise-card',
  standalone: true,
  imports: [CardComponent],
  templateUrl: './routine-exercise-card.component.html',
  styleUrl: './routine-exercise-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutineExerciseCardComponent implements OnDestroy {
  @Input({ required: true }) exercise!: RoutineExercise;
  @Output() readonly openActionChange = new EventEmitter<RoutineExerciseAction | null>();
  @Output() readonly edit = new EventEmitter<void>();
  @Output() readonly delete = new EventEmitter<void>();

  /** Posición visual (1-based) para la etiqueta «Orden N de M». */
  @Input() position = 1;
  /** Total de ejercicios de la rutina. */
  @Input() total = 1;
  /** Permite reordenar (≥2 ejercicios). */
  @Input() reorderable = false;
  /** La tarjeta se está arrastrando (estado del padre): bloquea el swipe. */
  @Input() reordering = false;
  /** Hay una petición de orden en vuelo: se bloquea el arrastre. */
  @Input() saving = false;

  @Output() readonly reorderStart = new EventEmitter<ReorderStartEvent>();
  @Output() readonly reorderMove = new EventEmitter<number>();
  @Output() readonly reorderEnd = new EventEmitter<void>();
  @Output() readonly reorderCancel = new EventEmitter<void>();

  /** El gesto de reordenación está activo: atenúa la tarjeta original. */
  @HostBinding('class.routine-exercise-card--reordering')
  reorderActive = false;

  offset = 0;
  dragging = false;

  private action: RoutineExerciseAction | null = null;
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startOffset = 0;
  private axis: 'none' | 'horizontal' | 'vertical' = 'none';
  private moved = false;
  private suppressClick = false;

  private reorderPointerId: number | null = null;
  private reorderSurface: HTMLElement | null = null;
  private cleanupReorder: (() => void) | null = null;
  /** Clon flotante de la tarjeta que sigue al puntero durante el gesto. */
  private dragPreview: HTMLElement | null = null;
  private previewOffsetX = 0;
  private previewOffsetY = 0;

  /** Pulsación larga pendiente para iniciar el reordenamiento táctil. */
  private longPressTimer?: ReturnType<typeof setTimeout>;
  private longPressRequired = false;
  private longPressPointerId: number | null = null;
  private longPressX = 0;
  private longPressY = 0;
  private longPressSurface: HTMLElement | null = null;
  private longPressType = 'touch';

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Bloquea el desplazamiento mientras hay una reordenación táctil activa.
   * Se registra con `{ passive: false }` para que `preventDefault` tenga efecto.
   * `touch-action: none` en la superficie ya impide el scroll; esto es una
   * protección adicional para navegadores que lo ignoren.
   */
  private readonly preventTouchMove = (event: TouchEvent): void => {
    if (this.reorderActive && event.cancelable) {
      event.preventDefault();
    }
  };

  @Input()
  set openAction(value: RoutineExerciseAction | null) {
    this.action = value;
    if (!this.dragging && !this.reordering) {
      this.snapTo(value);
    }
  }

  get openAction(): RoutineExerciseAction | null {
    return this.action;
  }

  ngOnDestroy(): void {
    this.clearLongPress();
    this.reorderActive = false;
    this.reorderPointerId = null;
    this.removeReorderListeners();
  }

  activate(action: RoutineExerciseAction, event: Event): void {
    event.stopPropagation();
    if (action === 'edit') {
      this.edit.emit();
    } else {
      this.delete.emit();
    }
  }

  /**
   * Inicia la reordenación vertical desde la superficie de la tarjeta.
   *
   * Se invoca en cuanto el gesto cruza el umbral de eje en vertical, tanto con
   * ratón como con táctil (D5.2: arrastre táctil inmediato, sin pulsación
   * larga). Recibe coordenadas y superficie explícitas. Registra listeners en
   * `document`/`window` para no depender de que el nodo siga en la misma
   * posición del DOM al reordenarse.
   */
  private startReorder(
    clientX: number,
    clientY: number,
    pointerId: number,
    surface: HTMLElement | null,
    pointerType: string,
  ): void {
    this.clearLongPress();
    this.reorderActive = true;
    this.reorderPointerId = pointerId;
    this.reorderSurface = surface;
    this.axis = 'vertical';
    this.dragging = false;
    this.pointerId = null;
    this.suppressClick = true;

    if (this.action !== null) {
      this.open(null);
    }

    this.createDragPreview(clientX, clientY, surface);

    try {
      surface?.setPointerCapture?.(pointerId);
    } catch {
      // La captura es best-effort; los listeners de `document` son la fuente de verdad.
    }

    const onMove = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== this.reorderPointerId) {
        return;
      }
      this.moveDragPreview(moveEvent.clientX, moveEvent.clientY);
      this.reorderMove.emit(moveEvent.clientY);
    };
    const onUp = (upEvent: PointerEvent): void => {
      if (upEvent.pointerId !== this.reorderPointerId) {
        return;
      }
      this.finishReorder(true);
    };
    const onCancel = (cancelEvent: PointerEvent): void => {
      if (cancelEvent.pointerId !== this.reorderPointerId) {
        return;
      }
      this.finishReorder(false);
    };
    const onEscape = (keyEvent: KeyboardEvent): void => {
      if (keyEvent.key === 'Escape') {
        this.finishReorder(false);
      }
    };
    const onBlur = (): void => this.finishReorder(false);

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    document.addEventListener('keydown', onEscape);
    window.addEventListener('blur', onBlur);

    if (pointerType !== 'mouse') {
      // No pasivo: imprescindible para que el gesto no desplace la página.
      document.addEventListener('touchmove', this.preventTouchMove, { passive: false });
    }

    this.cleanupReorder = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('keydown', onEscape);
      document.removeEventListener('touchmove', this.preventTouchMove);
      window.removeEventListener('blur', onBlur);
      this.releaseReorderCapture(pointerId);
    };

    this.reorderStart.emit({
      id: this.exercise.id,
      clientY,
      pointerId,
    });
  }

  onPointerDown(event: PointerEvent): void {
    if (this.reordering || this.reorderActive) {
      return;
    }

    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    // Solo los botones de acción quedan excluidos: el resto de la superficie
    // inicia el gesto (D1 revisada, sin asa).
    const target = event.target as HTMLElement | null;
    if (target?.closest('.routine-exercise-card__action')) {
      return;
    }

    this.clearLongPress();

    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.startOffset = this.offset;
    this.axis = 'none';
    this.moved = false;
    this.suppressClick = false;
    this.dragging = true;

    const element = event.currentTarget as HTMLElement | null;
    const needsLongPress =
      this.reorderable &&
      !this.saving &&
      !this.reordering &&
      event.pointerType !== 'mouse';

    this.longPressRequired = needsLongPress;
    this.longPressPointerId = event.pointerId;
    this.longPressX = event.clientX;
    this.longPressY = event.clientY;
    this.longPressSurface = element;
    this.longPressType = event.pointerType;

    if (needsLongPress) {
      // En táctil/lápiz la tarjeta se mantiene en espera: si el usuario desliza
      // antes de la pulsación larga, el navegador hace scroll y no se reordena.
      this.scheduleLongPress();
      return;
    }

    this.capturePointer(element, event.pointerId);
  }

  onPointerMove(event: PointerEvent): void {
    if (this.reorderActive) {
      // Los listeners de `document` gestionan el gesto de reordenación.
      return;
    }

    if (!this.dragging || event.pointerId !== this.pointerId) {
      return;
    }

    this.longPressX = event.clientX;
    this.longPressY = event.clientY;

    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;

    if (this.axis === 'none') {
      if (Math.abs(dx) < AXIS_THRESHOLD && Math.abs(dy) < AXIS_THRESHOLD) {
        return;
      }

      this.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';

      if (this.axis === 'vertical') {
        if (this.longPressRequired) {
          // Movimiento vertical antes de la pulsación larga: es scroll.
          this.cancelGesture();
          return;
        }

        // Ratón: el arrastre es inmediato al cruzar el eje vertical (D5.2).
        if (this.reorderable && !this.saving && !this.reordering) {
          this.startReorder(
            event.clientX,
            event.clientY,
            event.pointerId,
            event.currentTarget as HTMLElement | null,
            event.pointerType,
          );
        } else {
          this.cancelGesture();
        }
        return;
      }

      // Swipe horizontal: cancela la espera de pulsación larga y captura el
      // puntero para que el gesto no se mezcle con el scroll.
      this.clearLongPress();
      this.capturePointer(event.currentTarget as HTMLElement | null, event.pointerId);
    }

    if (this.axis !== 'horizontal') {
      return;
    }

    this.moved = true;
    this.offset = this.clamp(this.startOffset + dx);
  }

  onPointerUp(event: PointerEvent): void {
    this.clearLongPress();

    if (this.reorderActive) {
      // El listener de `document` cierra la reordenación; no se procesa swipe.
      return;
    }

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
    this.clearLongPress();

    if (this.reorderActive) {
      // `lostpointercapture` puede llegar al mover el nodo en el DOM; el gesto
      // sigue vivo gracias a los listeners de `document`.
      return;
    }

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
   * Pulsar fuera de la tarjeta cierra la acción revelada por el swipe y
   * recentra la tarjeta (ajuste UX).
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
   * revelada. Los botones de acción están dentro del host.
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
    if (this.reorderActive) {
      this.finishReorder(false);
    }

    if (this.action !== null) {
      this.open(null);
    }
  }

  private open(action: RoutineExerciseAction | null): void {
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
    this.clearLongPress();
    this.dragging = false;
    this.axis = 'none';
    this.pointerId = null;
    this.snapTo(this.action);
  }

  /** Programa el arrastre tras mantener pulsada la tarjeta (táctil/lápiz). */
  private scheduleLongPress(): void {
    this.clearLongPressTimer();
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = undefined;

      if (
        !this.dragging ||
        !this.longPressRequired ||
        this.reorderActive ||
        this.axis !== 'none' ||
        this.pointerId !== this.longPressPointerId ||
        this.longPressPointerId === null
      ) {
        return;
      }

      this.startReorder(
        this.longPressX,
        this.longPressY,
        this.longPressPointerId,
        this.longPressSurface,
        this.longPressType,
      );
    }, LONG_PRESS_MS);
  }

  private clearLongPressTimer(): void {
    if (this.longPressTimer !== undefined) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = undefined;
    }
  }

  private clearLongPress(): void {
    this.clearLongPressTimer();
    this.longPressRequired = false;
    this.longPressPointerId = null;
    this.longPressSurface = null;
  }

  private capturePointer(
    element: HTMLElement | null,
    pointerId: number,
  ): void {
    try {
      element?.setPointerCapture?.(pointerId);
    } catch {
      // Los eventos sintéticos de las pruebas pueden no tener un puntero activo.
    }
  }

  /** Evita el menú contextual del navegador durante la pulsación larga. */
  onContextMenu(event: Event): void {
    if (this.reorderable) {
      event.preventDefault();
    }
  }

  private snapTo(action: RoutineExerciseAction | null): void {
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

  /** Consolida o cancela el arrastre actual y retira listeners/captura una sola vez. */
  private finishReorder(completed: boolean): void {
    if (!this.reorderActive) {
      return;
    }

    this.reorderActive = false;
    this.axis = 'none';
    this.dragging = false;
    this.pointerId = null;
    this.removeReorderListeners();
    this.reorderPointerId = null;

    if (completed) {
      this.reorderEnd.emit();
    } else {
      this.reorderCancel.emit();
    }
  }

  private removeReorderListeners(): void {
    this.cleanupReorder?.();
    this.cleanupReorder = null;
    this.reorderSurface = null;
    this.removeDragPreview();
  }

  /**
   * Clona la superficie visible de la tarjeta en `document.body` y la coloca
   * bajo el puntero. El clon no es interactivo, no duplica ids y queda
   * `aria-hidden`; se elimina al soltar, cancelar o destruir el componente.
   */
  private createDragPreview(
    clientX: number,
    clientY: number,
    surface: HTMLElement | null,
  ): void {
    this.removeDragPreview();
    if (surface === null) {
      return;
    }

    const rect = surface.getBoundingClientRect();
    const preview = surface.cloneNode(true) as HTMLElement;

    preview.classList.remove(
      'routine-exercise-card__surface--dragging',
      'routine-exercise-card__surface--reordering',
    );
    preview.classList.add('routine-exercise-card__drag-preview');
    preview.style.removeProperty('transform');
    preview.style.width = `${rect.width}px`;
    preview.style.height = `${rect.height}px`;
    preview.setAttribute('aria-hidden', 'true');
    preview.removeAttribute('id');

    preview.querySelectorAll<HTMLElement>('[id]').forEach((node) => node.removeAttribute('id'));
    preview
      .querySelectorAll<HTMLElement>('[tabindex]')
      .forEach((node) => node.removeAttribute('tabindex'));

    this.previewOffsetX = clientX - rect.left;
    this.previewOffsetY = clientY - rect.top;

    document.body.appendChild(preview);
    this.dragPreview = preview;
    this.moveDragPreview(clientX, clientY);
  }

  private moveDragPreview(clientX: number, clientY: number): void {
    if (this.dragPreview === null) {
      return;
    }

    this.dragPreview.style.left = `${clientX - this.previewOffsetX}px`;
    this.dragPreview.style.top = `${clientY - this.previewOffsetY}px`;
  }

  private removeDragPreview(): void {
    this.dragPreview?.remove();
    this.dragPreview = null;
  }

  private releaseReorderCapture(pointerId: number): void {
    const surface = this.reorderSurface;
    if (surface === null) {
      return;
    }

    try {
      if (surface.hasPointerCapture?.(pointerId)) {
        surface.releasePointerCapture(pointerId);
      }
    } catch {
      // La captura puede haberse perdido al mover el nodo en el DOM.
    }
  }
}
