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

import { WorkoutSummary } from '../../../../core/models/workout.model';
import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { CardComponent } from '../../../../shared/components/card/card.component';
import { RoutineMascotComponent } from '../../../../shared/components/routine-mascot/routine-mascot.component';
import {
  formatDuration,
  formatStartedAt,
  isActiveSummary,
} from '../workout-history.helpers';

/** Acción revelada por el gesto de la tarjeta del historial — ANG-018. */
export type WorkoutHistoryCardAction = 'details';

/** Ancho de la capa de acción (5.5rem ≈ 88 px), igual que Rutinas. */
const ACTION_WIDTH = 88;

/** Desplazamiento mínimo para dejar la acción abierta (44 px). */
const OPEN_THRESHOLD = 44;

/** Movimiento mínimo para decidir el eje del gesto. */
const AXIS_THRESHOLD = 8;

let nextCardId = 0;

/**
 * Tarjeta presentacional de un entrenamiento del historial — ANG-017/ANG-018.
 *
 * Cada instancia compone `app-card` + `article`: no hay tabla ni fila de
 * lista. No inyecta servicios, no hace HTTP y no navega: la página calcula
 * `canContinue`, escucha `continue` y navega a `details`.
 *
 * ANG-018 (D3a revisada) añade el swipe **hacia la derecha** que revela a la
 * izquierda la acción «Detalles» (umbral 44 px, eje 8 px, capa de 88 px). La
 * acción es solo por gesto: la capa oculta usa `aria-hidden` y `tabindex="-1"`
 * y no hay un botón visible alternativo, igual que en Rutinas. Un swipe a la
 * izquierda no revela nada. La tarjeta no captura `wheel` y no convierte toda
 * la superficie en un enlace: solo la acción es interactiva.
 */
@Component({
  selector: 'app-workout-history-card',
  standalone: true,
  imports: [CardComponent, ButtonComponent, RoutineMascotComponent],
  templateUrl: './workout-history-card.component.html',
  styleUrl: './workout-history-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutHistoryCardComponent {
  /** Resumen real de `GET /api/workouts`; no se inventan campos. */
  @Input({ required: true }) workout!: WorkoutSummary;
  /** `slug` de los músculos de la rutina, para el glow de la mascota. */
  @Input() muscles: readonly string[] = [];

  /** `true` solo si `ActiveWorkoutService` resuelve el mismo `workoutId` con `routineId`. */
  @Input() canContinue = false;

  @Output() readonly openActionChange =
    new EventEmitter<WorkoutHistoryCardAction | null>();
  /** La página conoce el entrenamiento del `@for`; el evento no lleva payload. */
  @Output() readonly continue = new EventEmitter<void>();
  /** Intención de abrir el detalle; el historial navega. */
  @Output() readonly details = new EventEmitter<void>();

  offset = 0;
  dragging = false;

  private action: WorkoutHistoryCardAction | null = null;
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startOffset = 0;
  private axis: 'none' | 'horizontal' | 'vertical' = 'none';
  private moved = false;
  private suppressClick = false;

  private readonly cardId = nextCardId++;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Ids estables para `aria-labelledby`/`aria-describedby`. */
  readonly titleId = `workout-history-card-${this.cardId}-title`;
  readonly metaId = `workout-history-card-${this.cardId}-meta`;

  /** Acción abierta controlada por la página. */
  @Input()
  set openAction(value: WorkoutHistoryCardAction | null) {
    this.action = value;
    if (!this.dragging) {
      this.snapTo(value);
    }
  }

  get openAction(): WorkoutHistoryCardAction | null {
    return this.action;
  }

  get isActive(): boolean {
    return isActiveSummary(this.workout);
  }

  get statusLabel(): 'En curso' | 'Finalizado' {
    return this.isActive ? 'En curso' : 'Finalizado';
  }

  get startedAtLabel(): string {
    return formatStartedAt(this.workout.startedAt);
  }

  /** Solo en finalizadas; un activo nunca estima duración. */
  get durationLabel(): string {
    return this.isActive ? '' : formatDuration(this.workout.durationSeconds);
  }

  get descriptionId(): string | null {
    return this.durationLabel.length > 0 ? this.metaId : null;
  }

  onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) {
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
      // Los eventos sintéticos de las pruebas pueden no tener puntero activo.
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
      this.open('details');
    } else if (this.action !== null) {
      this.open(null);
    } else {
      this.snapTo(null);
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
   * Emite la intención de abrir el detalle sin propagar el clic a la tarjeta.
   * Cierra el swipe y emite una sola vez; la página navega.
   */
  requestDetails(event: Event): void {
    event.stopPropagation();
    this.closeAction();
    this.details.emit();
  }

  /**
   * Emite la intención de continuar la sesión activa. Cierra el swipe y no
   * dispara «Detalles».
   */
  requestContinue(event: Event): void {
    event.stopPropagation();
    this.closeAction();
    this.continue.emit();
  }

  /** Pulsar fuera de la tarjeta cierra la acción revelada y la recentra. */
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (this.isInsideHost(event.target)) {
      return;
    }

    this.closeAction();
  }

  /** Mover el foco fuera de la tarjeta también cierra la acción revelada. */
  @HostListener('document:focusin', ['$event'])
  onDocumentFocusIn(event: FocusEvent): void {
    if (this.isInsideHost(event.target)) {
      return;
    }

    this.closeAction();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeAction();
  }

  private open(action: WorkoutHistoryCardAction | null): void {
    this.action = action;
    this.snapTo(action);
    this.openActionChange.emit(action);
  }

  /** Cierra la acción y emite `null` solo si había una abierta. */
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

  private snapTo(action: WorkoutHistoryCardAction | null): void {
    this.offset = action === 'details' ? ACTION_WIDTH : 0;
  }

  /** Solo se abre hacia la derecha; el gesto izquierdo vuelve a 0. */
  private clamp(dx: number): number {
    return Math.max(0, Math.min(ACTION_WIDTH, dx));
  }

  private releasePointer(event: PointerEvent): void {
    const element = event.currentTarget as HTMLElement | null;
    if (element?.hasPointerCapture?.(event.pointerId)) {
      element.releasePointerCapture(event.pointerId);
    }
  }
}
