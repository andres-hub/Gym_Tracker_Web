import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  QueryList,
  ViewChildren,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { first } from 'rxjs/operators';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { distributeValidationErrors } from '../../../core/errors/form-errors.helper';
import { Exercise } from '../../../core/models/exercise.model';
import {
  ReorderRoutineExercisesRequest,
  Routine,
  RoutineEditSummaryState,
  RoutineExercise,
  RoutineFrequencyType,
  UpdateRoutineExerciseRequest,
} from '../../../core/models/routine.model';
import { RoutineService } from '../../../core/services/routine.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import { routineFrequencyView } from '../list-routines/routine-card/routine-card.component';
import { RoutineStepperComponent } from '../routine-stepper/routine-stepper.component';
import { ExercisePickerComponent } from './exercise-picker/exercise-picker.component';
import {
  ReorderStartEvent,
  RoutineExerciseAction,
  RoutineExerciseCardComponent,
} from './routine-exercise-card/routine-exercise-card.component';
import {
  RoutineExerciseField,
  RoutineExerciseFormComponent,
} from './routine-exercise-form/routine-exercise-form.component';
import {
  applyPayloadOrder,
  buildReorderPayload,
  moveExercise,
  normalizeExerciseOrder,
  resolveDropIndex,
  sameOrder,
} from './reorder-routine-exercises.helper';

type PanelMode = 'closed' | 'catalog' | 'create' | 'edit';

/** Resumen de cabecera: creación (1/2/null) o edición (además 3 y descripción). */
interface RoutineHeaderSummary {
  readonly routineName: string;
  readonly description: string | null;
  readonly frequencyType: RoutineFrequencyType | null;
  readonly daysOfWeek: string | null;
  readonly intervalDays: number | null;
}

/** Payload del último movimiento fallido, conservado para reintentarlo tal cual. */
interface PendingReorder {
  readonly payload: ReorderRoutineExercisesRequest;
  readonly movedName: string;
  readonly targetPosition: number;
}

/**
 * Paso 2 del flujo de rutinas — ANG-011 / ANG-012.
 *
 * Recibe el `routineId` por ruta y el resumen de la rutina por `history.state`.
 * La salida explícita del paso 2 es el FAB «Terminar» (ANG-032/D2(a)), que
 * navega siempre a `/routines` en creación y edición; se mantienen además el
 * volver de la franja contextual y la navegación lateral (D1(b), ANG-031). En
 * edición, el stepper enlaza de vuelta al paso 1; el alta de ejercicios se
 * ofrece con un FAB cuando la lista tiene tarjetas y el panel está cerrado. El
 * stepper parte de dos pasos y añade «Ejercicio» (D6(a)) mientras el panel está
 * abierto: entonces ese paso pasa a ser el actual y se habilitan las vueltas a
 * «Rutina» (solo edición) y «Ejercicios» (cierra el panel), ANG-035/D4(a).
 * Lista, agrega, edita y elimina ejercicios; el alta/edición se hace
 * en un panel inline (D3) y la eliminación se confirma en un modal (D4).
 *
 * ANG-013 añade la reordenación vertical de las tarjetas con ratón y táctil
 * (D5.2): no hay asa ni botones «Subir»/«Bajar» ni alternativa por teclado. El
 * arrastre es inmediato en ambos tipos de puntero; la tarjeta reordenable usa
 * `touch-action: none`, así que el scroll general se hace desde la cabecera, los
 * huecos entre tarjetas o el borde de la lista. Al agarrar la tarjeta, un
 * preview flotante sigue al puntero y la original se atenúa mientras la lista se
 * reordena en vivo. El orden visual es la fuente de verdad; al soltar se envía
 * una única petición con la lista completa `1..n`, con rollback si falla.
 */
@Component({
  selector: 'app-routine-exercises',
  standalone: true,
  imports: [
    ButtonComponent,
    CardComponent,
    ModalComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    ExercisePickerComponent,
    RoutineExerciseCardComponent,
    RoutineExerciseFormComponent,
    RoutineStepperComponent,
  ],
  templateUrl: './routine-exercises.component.html',
  styleUrls: ['./routine-exercises.component.scss', './routine-exercises-fab.scss'],
})
export class RoutineExercisesComponent implements OnInit {
  @ViewChildren('reorderItem', { read: ElementRef })
  private reorderItems?: QueryList<ElementRef<HTMLElement>>;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly routineId = this.route.snapshot.paramMap.get('routineId') ?? '';
  readonly isEditMode = this.route.snapshot.data['routineMode'] === 'edit';

  exercises: RoutineExercise[] = [];
  loadingInitial = false;
  loadError = false;
  panelMode: PanelMode = 'closed';
  selectedExercise: Exercise | null = null;
  editingExercise: RoutineExercise | null = null;
  saving = false;
  fieldErrors: Partial<Record<RoutineExerciseField, string>> = {};
  globalMessage = '';
  exerciseToDelete: RoutineExercise | null = null;
  deleting = false;
  openExerciseState: { readonly id: string; readonly action: RoutineExerciseAction } | null = null;

  /** Petición de orden en vuelo: bloquea nuevos arrastres y activa `aria-busy`. */
  savingOrder = false;
  /** Tarjeta que se está arrastrando (elevación visual). */
  draggingId: string | null = null;
  /** Texto anunciado por la región `role="status"`/`aria-live="polite"`. */
  orderAnnouncement = '';
  /** Anuncio de éxito del guardado (región oculta dedicada, ANG-034). */
  saveAnnouncement = '';
  /** Error inline del guardado del orden (nunca se duplica con el modal). */
  orderError = '';
  /** El 400 de negocio sugiere que la lista está desactualizada. */
  orderReloadSuggested = false;

  private summary: RoutineHeaderSummary | null = null;
  private fallbackRoutineName = '';
  private editFallback: Routine | null = null;
  private loadSubscription?: Subscription;
  private orderSubscription?: Subscription;

  private orderSnapshot: RoutineExercise[] | null = null;
  private pendingOrder: PendingReorder | null = null;
  /** Versión de composición al enviar: detecta altas/bajas durante la petición. */
  private orderRequestVersion = 0;
  /** Se incrementa al cargar, agregar o eliminar ejercicios. */
  private compositionVersion = 0;

  private readonly routineService = inject(RoutineService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly alertService = inject(AlertService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit(): void {
    // ANG-030 (T-ANG030-04): título y volver viven en la franja global.
    const token = this.topbarContext.setContext({
      title: 'Ejercicios de la rutina',
      backLink: this.backLink,
      backLabel: this.backLabel,
    });
    this.destroyRef.onDestroy(() => this.topbarContext.clear(token));

    this.summary = this.readSummary();
    this.loadExercises();

    if (this.isEditMode && !this.summary) {
      this.loadRoutineFallback();
    }
  }

  get routineName(): string {
    return (
      this.summary?.routineName || this.fallbackRoutineName || this.editFallback?.name || 'Rutina'
    );
  }

  /** Enlace de vuelta: paso 1 de edición o listado (D9a). */
  get backLink(): string {
    return this.isEditMode ? `/routines/edit/${this.routineId}` : '/routines';
  }

  get backLabel(): string {
    return this.isEditMode ? 'Volver al paso 1 de la edición' : 'Volver a rutinas';
  }

  /**
   * Destino del paso 1 del stepper: en edición, también con el panel abierto
   * (ANG-035/D4(a)); se retira mientras se guarda para no abandonar la
   * petición en vuelo.
   */
  get routineStepLink(): string | null {
    return this.isEditMode && !this.saving ? this.backLink : null;
  }

  /**
   * El paso 2 nunca enlaza desde esta pantalla: ya es el actual con el panel
   * cerrado o el completado con el panel abierto, donde se resuelve como
   * acción que cierra el panel (`exercisesAction`).
   */
  readonly exercisesStepLink: string | null = null;

  /**
   * Paso actual del stepper (D6(a)): 2 con el panel cerrado y 3 cuando el
   * picker o el formulario inline están abiertos.
   */
  get currentStep(): 2 | 3 {
    return this.panelMode === 'closed' ? 2 : 3;
  }

  /** FAB solo con tarjetas, sin carga/error y con el panel cerrado (D2(a)). */
  get showFab(): boolean {
    return (
      this.panelMode === 'closed' &&
      !this.loadingInitial &&
      !this.loadError &&
      this.exercises.length > 0
    );
  }

  /**
   * «Terminar» es la salida de la pantalla (ANG-032/D2(a)): depende solo del
   * panel, por lo que sigue disponible en vacío, carga y error. Con el panel
   * abierto se retira del DOM igual que «Agregar ejercicio».
   */
  get showFinishFab(): boolean {
    return this.panelMode === 'closed';
  }

  /**
   * Salida explícita del paso 2: navega siempre a `/routines`, también en
   * edición, sin usar el historial ni el backend. Durante el guardado del orden
   * (`savingOrder`) no navega para no abandonar la petición en vuelo (R9).
   */
  goToRoutines(): void {
    if (this.savingOrder) {
      return;
    }

    void this.router
      .navigate(['/routines'])
      .then((navigated) => {
        if (!navigated) {
          return;
        }

        // Foco predecible en el destino (WAI-ARIA): título de la topbar. No se
        // modifica `/routines`; el `tabindex="-1"` se aplica en tiempo de
        // ejecución y no añade una parada de Tab (R10).
        const title =
          document.querySelector<HTMLElement>('#home-shell-title') ??
          document.querySelector<HTMLElement>('.home-shell__content h1');

        if (title === null) {
          return;
        }

        title.setAttribute('tabindex', '-1');
        title.focus();
      })
      .catch(() => {
        // La navegación la informa el canal global; no se deja una promesa
        // rechazada sin gestionar.
      });
  }

  get frequencyText(): string {
    if (this.summary) {
      const routine: Routine = {
        id: this.routineId,
        name: this.routineName,
        description: this.summary.description,
        frequencyType: this.summary.frequencyType,
        daysOfWeek: this.summary.daysOfWeek,
        intervalDays: this.summary.intervalDays,
      };

      return routineFrequencyView(routine).text;
    }

    if (this.editFallback) {
      return routineFrequencyView(this.editFallback).text;
    }

    return '';
  }

  openExerciseActionFor(id: string): RoutineExerciseAction | null {
    return this.openExerciseState?.id === id ? this.openExerciseState.action : null;
  }

  /** Se puede reintentar el mismo payload fallido si no hay otra petición en vuelo. */
  get canRetryOrder(): boolean {
    return this.pendingOrder !== null && !this.savingOrder;
  }

  onOpenExerciseActionChange(id: string, action: RoutineExerciseAction | null): void {
    if (action === null) {
      if (this.openExerciseState?.id === id) {
        this.openExerciseState = null;
      }
      return;
    }

    this.openExerciseState = { id, action };
  }

  openAddPanel(): void {
    this.openExerciseState = null;
    this.panelMode = 'catalog';
    this.selectedExercise = null;
    this.editingExercise = null;
    this.saveAnnouncement = '';
    this.clearErrors();
  }

  onExerciseSelected(exercise: Exercise): void {
    this.selectedExercise = exercise;
    this.editingExercise = null;
    this.panelMode = 'create';
    this.saveAnnouncement = '';
    this.clearErrors();
  }

  onEdit(exercise: RoutineExercise): void {
    this.openExerciseState = null;
    this.editingExercise = exercise;
    this.selectedExercise = null;
    this.panelMode = 'edit';
    this.saveAnnouncement = '';
    this.clearErrors();
  }

  closePanel(): void {
    if (this.saving) {
      return;
    }

    this.panelMode = 'closed';
    this.selectedExercise = null;
    this.editingExercise = null;
    this.clearErrors();
    this.saveAnnouncement = '';
  }

  /**
   * «Ejercicios» desde el paso 3 (ANG-035/D4(a)): cierra el panel sin pedir
   * confirmación y devuelve el foco a un punto estable. No navega: el paso 2
   * ya es la pantalla actual y un `routerLink` a la misma URL no cerraría el
   * panel. Durante `saving` no hace nada (la acción también está deshabilitada).
   */
  onExercisesStepActivate(): void {
    if (this.saving) {
      return;
    }

    this.closePanel();
    this.focusAfterPanelClose();
  }

  onSave(payload: UpdateRoutineExerciseRequest): void {
    if (this.saving) {
      return;
    }

    if (this.panelMode === 'create') {
      this.addExercise(payload);
    } else if (this.panelMode === 'edit') {
      this.updateExercise(payload);
    }
  }

  requestDelete(exercise: RoutineExercise): void {
    this.openExerciseState = null;
    this.exerciseToDelete = exercise;
  }

  cancelDelete(): void {
    if (this.deleting) {
      return;
    }

    this.exerciseToDelete = null;
  }

  confirmDelete(): void {
    const exercise = this.exerciseToDelete;
    if (!exercise || this.deleting) {
      return;
    }

    this.deleting = true;

    this.routineService
      .deleteRoutineExercise(exercise.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.exercises = normalizeExerciseOrder(
            this.exercises.filter((item) => item.id !== exercise.id),
          );
          this.compositionVersion += 1;
          this.invalidatePendingOrder();
          this.deleting = false;
          this.exerciseToDelete = null;
          void this.alertService.showSuccess('Ejercicio eliminado.', 'Ejercicio eliminado');
        },
        error: () => {
          this.deleting = false;
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Reordenación (ANG-013) — ratón y táctil con arrastre inmediato (D5.2), una
  // petición al soltar.
  // ---------------------------------------------------------------------------

  onReorderStart(event: ReorderStartEvent): void {
    if (
      this.savingOrder ||
      this.loadingInitial ||
      this.panelMode !== 'closed' ||
      this.exercises.length < 2 ||
      this.draggingId !== null
    ) {
      return;
    }

    this.openExerciseState = null;
    this.orderSnapshot = [...this.exercises];
    this.pendingOrder = null;
    this.orderError = '';
    this.orderReloadSuggested = false;
    this.orderAnnouncement = '';
    this.draggingId = event.id;
  }

  onReorderMove(clientY: number): void {
    if (this.draggingId === null || this.savingOrder) {
      return;
    }

    this.autoScroll(clientY);

    const target = resolveDropIndex(clientY, this.collectMidpoints(this.draggingId));
    const current = this.exercises.findIndex((item) => item.id === this.draggingId);
    if (current < 0 || target === current) {
      return;
    }

    // Reordenación local en vivo; no se envía nada hasta soltar (D2).
    this.exercises = moveExercise(this.exercises, current, target);
  }

  onReorderEnd(): void {
    const draggingId = this.draggingId;
    this.draggingId = null;

    if (draggingId === null || this.savingOrder) {
      return;
    }

    const snapshot = this.orderSnapshot;
    if (snapshot === null) {
      return;
    }

    if (sameOrder(snapshot, this.exercises)) {
      this.orderSnapshot = null;
      this.orderAnnouncement = '';
      return;
    }

    this.applyLocalOrder();
    const index = this.exercises.findIndex((item) => item.id === draggingId);
    const position = index >= 0 ? index + 1 : this.exercises.length;
    const movedName = this.exercises.find((item) => item.id === draggingId)?.exercise ?? 'Ejercicio';

    const payload = buildReorderPayload(this.exercises);
    this.pendingOrder = { payload, movedName, targetPosition: position };
    this.orderAnnouncement = `«${movedName}» movido a la posición ${position} de ${this.exercises.length}. Guardando orden…`;
    this.savingOrder = true;
    this.sendOrder(payload);
  }

  /** Cancela el arrastre activo y restaura la instantánea; ignora eventos tardíos. */
  onReorderCancel(): void {
    if (this.draggingId === null || this.orderSnapshot === null || this.savingOrder) {
      return;
    }

    this.exercises = [...this.orderSnapshot];
    this.orderSnapshot = null;
    this.draggingId = null;
    this.orderAnnouncement = 'Movimiento cancelado.';
  }

  /** Reintenta exactamente el payload pendiente sobre la lista actual (D6). */
  retryOrder(): void {
    const pending = this.pendingOrder;
    if (pending === null || this.savingOrder) {
      return;
    }

    const snapshot = [...this.exercises];
    this.exercises = applyPayloadOrder(this.exercises, pending.payload);
    this.applyLocalOrder();
    this.orderSnapshot = snapshot;
    this.orderError = '';
    this.orderReloadSuggested = false;
    this.orderAnnouncement = 'Reintentando guardar el orden…';
    this.savingOrder = true;
    this.sendOrder(pending.payload);
  }

  /** Descarta el pendiente y vuelve a cargar la lista desde el servidor. */
  reloadOrderList(): void {
    if (this.savingOrder) {
      return;
    }

    this.pendingOrder = null;
    this.orderSnapshot = null;
    this.orderError = '';
    this.orderReloadSuggested = false;
    this.orderAnnouncement = 'Lista recargada.';
    this.loadExercises();
  }

  private sendOrder(payload: ReorderRoutineExercisesRequest): void {
    this.orderSubscription?.unsubscribe();
    this.orderRequestVersion = this.compositionVersion;
    const requestVersion = this.orderRequestVersion;

    this.orderSubscription = this.routineService
      .reorderRoutineExercises(this.routineId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.handleOrderSuccess(payload, requestVersion),
        error: (error: unknown) => this.handleOrderError(error, requestVersion),
      });
  }

  private handleOrderSuccess(
    payload: ReorderRoutineExercisesRequest,
    requestVersion: number,
  ): void {
    if (this.compositionVersion !== requestVersion) {
      this.discardOrderForCompositionChange();
      return;
    }

    this.exercises = applyPayloadOrder(this.exercises, payload);
    this.applyLocalOrder();
    this.savingOrder = false;
    this.orderSnapshot = null;
    this.pendingOrder = null;
    this.orderError = '';
    this.orderReloadSuggested = false;
    this.orderAnnouncement = 'Orden guardado.';
  }

  private handleOrderError(error: unknown, requestVersion: number): void {
    if (this.compositionVersion !== requestVersion) {
      this.discardOrderForCompositionChange();
      return;
    }

    const apiError = this.apiErrorService.normalize(error);
    this.savingOrder = false;
    this.restoreOrderSnapshot();

    if (apiError.kind === 'business') {
      // El mensaje real se muestra una sola vez en el modal de negocio; el
      // bloque inline solo indica el rollback y ofrece reintentar/recargar.
      this.orderError = 'No se pudo guardar el orden. Se restauró el orden anterior.';
      this.orderReloadSuggested = this.isStaleListMessage(apiError.message);
      this.orderAnnouncement = this.orderError;
      this.alertService.showBusiness(apiError);
      return;
    }

    if (apiError.kind === 'validation') {
      this.orderError =
        apiError.errors.length > 0
          ? apiError.errors.join(' · ')
          : 'No se pudo guardar el orden. Se restauró el orden anterior.';
      this.orderReloadSuggested = false;
      this.orderAnnouncement = 'No se pudo guardar el orden. Se restauró el orden anterior.';
      return;
    }

    if (apiError.kind === 'unauthorized') {
      // El interceptor cierra la sesión y navega a /auth/login.
      this.orderError = '';
      this.orderReloadSuggested = false;
      this.orderAnnouncement = 'La sesión no es válida. Se restauró el orden anterior.';
      return;
    }

    // 403/404/500/red/desconocido: el interceptor abre el modal global.
    this.orderError = 'No se pudo guardar el orden. Se restauró el orden anterior.';
    this.orderReloadSuggested = false;
    this.orderAnnouncement = this.orderError;
  }

  private discardOrderForCompositionChange(): void {
    this.savingOrder = false;
    this.pendingOrder = null;
    this.orderSnapshot = null;
    this.orderError = '';
    this.orderReloadSuggested = false;
    this.orderAnnouncement = 'La lista cambió durante el guardado. Recargando el orden…';
    this.loadExercises();
  }

  private restoreOrderSnapshot(): void {
    const snapshot = this.orderSnapshot;
    this.orderSnapshot = null;
    if (snapshot !== null) {
      this.exercises = [...snapshot];
    }
  }

  /** Reasigna `order = índice + 1` en local sin enviar nada al backend. */
  private applyLocalOrder(): void {
    this.exercises = this.exercises.map((item, index) =>
      item.order === index + 1 ? item : { ...item, order: index + 1 },
    );
  }

  /** Un alta/baja invalida el reintento pendiente y su bloque inline. */
  private invalidatePendingOrder(): void {
    this.pendingOrder = null;
    this.orderSnapshot = null;
    this.orderError = '';
    this.orderReloadSuggested = false;
  }

  private collectMidpoints(draggingId: string): number[] {
    const items = this.reorderItems?.toArray() ?? [];
    return items
      .filter((item) => item.nativeElement.dataset['exerciseId'] !== draggingId)
      .map((item) => {
        const rect = item.nativeElement.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
  }

  /** Auto-scroll por pasos cerca de los bordes del viewport (sin bucle rAF). */
  private autoScroll(clientY: number): void {
    const margin = 72;
    const step = 18;

    if (clientY < margin) {
      window.scrollBy(0, -step);
    } else if (clientY > window.innerHeight - margin) {
      window.scrollBy(0, step);
    }
  }

  private isStaleListMessage(message: string): boolean {
    const text = message.toLowerCase();
    return (
      text.includes('lista') || text.includes('no pertenece') || text.includes('no tiene ejercicios')
    );
  }

  private loadExercises(): void {
    if (!this.routineId) {
      this.loadError = true;
      return;
    }

    this.loadSubscription?.unsubscribe();
    this.loadingInitial = true;
    this.loadError = false;
    this.openExerciseState = null;

    this.loadSubscription = this.routineService
      .getRoutineExercises(this.routineId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.exercises = normalizeExerciseOrder(items);
          this.compositionVersion += 1;
          this.loadingInitial = false;

          if (!this.summary && items.length > 0) {
            this.fallbackRoutineName = items[0]?.routine ?? '';
          }
        },
        error: () => {
          this.loadingInitial = false;
          this.loadError = true;
        },
      });
  }

  /**
   * Recarga del paso 2 en edición sin `history.state`: intenta recuperar la
   * frecuencia/descripción desde el listado. Si falla, la cabecera se queda
   * sin frecuencia (nunca inventa datos); el interceptor informa del error.
   */
  private loadRoutineFallback(): void {
    if (!this.routineId) {
      return;
    }

    this.routineService
      .findMyRoutineById(this.routineId)
      .pipe(first(), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (routine) => {
          if (routine !== null) {
            this.editFallback = routine;
          }
        },
        error: () => {
          // El modal global lo gestiona el interceptor; la cabecera no inventa.
        },
      });
  }

  private addExercise(payload: UpdateRoutineExerciseRequest): void {
    const selected = this.selectedExercise;
    if (!selected) {
      return;
    }

    this.saving = true;
    this.clearErrors();

    this.routineService
      .addRoutineExercise(this.routineId, { exerciseId: selected.id, ...payload })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (id) => {
          const order = this.exercises.reduce((max, item) => Math.max(max, item.order), 0) + 1;
          this.exercises = normalizeExerciseOrder([
            ...this.exercises,
            {
              id,
              routineId: this.routineId,
              routine: this.routineName,
              exerciseId: selected.id,
              exercise: selected.name,
              // La API de ejercicios ya no expone estos enlaces (ANG-026/D7).
              videoLink: null,
              animationLink: null,
              ...payload,
              order,
            },
          ]);
          this.compositionVersion += 1;
          this.invalidatePendingOrder();
          this.completeSave('Ejercicio agregado a la rutina.');
        },
        error: (error: unknown) => this.handleSaveError(error),
      });
  }

  private updateExercise(payload: UpdateRoutineExerciseRequest): void {
    const current = this.editingExercise;
    if (!current) {
      return;
    }

    this.saving = true;
    this.clearErrors();

    this.routineService
      .updateRoutineExercise(this.routineId, current.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.exercises = this.exercises.map((item) =>
            item.id === current.id ? { ...item, ...payload } : item,
          );
          this.completeSave('Ejercicio actualizado.');
        },
        error: (error: unknown) => this.handleSaveError(error),
      });
  }

  /**
   * Cierre común del guardado correcto (ANG-034/D1(a)+D2(a)+D3(a)): cierra el
   * panel, publica el anuncio oculto y devuelve el foco. `closePanel()` limpia
   * el anuncio, por eso el mensaje se asigna después del cierre.
   */
  private completeSave(announcement: string): void {
    this.saving = false;
    this.closePanel();
    this.saveAnnouncement = announcement;
    this.focusAfterPanelClose();
  }

  /**
   * Devolución de foco tras cerrar el panel, después del render: FAB «Agregar
   * ejercicio» si está visible; si no, la región de la lista con `tabindex="-1"`
   * de emergencia. Nunca `body` ni un nodo destruido.
   */
  private focusAfterPanelClose(): void {
    this.cdr.detectChanges();

    const root = this.host.nativeElement;
    const fab = root.querySelector<HTMLButtonElement>('.routine-exercises__fab');

    // `getClientRects()` distingue un FAB renderizado y visible de uno oculto
    // sin depender de `offsetParent` (siempre null en `position: fixed`).
    if (fab !== null && fab.getClientRects().length > 0) {
      fab.focus({ preventScroll: true });
      return;
    }

    const region = root.querySelector<HTMLElement>('.routine-exercises__main');
    if (region === null) {
      return;
    }

    if (!region.hasAttribute('tabindex')) {
      region.setAttribute('tabindex', '-1');
    }

    region.focus({ preventScroll: true });
  }

  private handleSaveError(error: unknown): void {
    this.saving = false;
    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'business') {
      this.clearErrors();
      this.alertService.showBusiness(apiError);
      return;
    }

    if (apiError.kind === 'validation') {
      if (apiError.errors.length === 0) {
        this.fieldErrors = {};
        this.globalMessage = apiError.message || 'Errores de validación';
        return;
      }

      const { fieldErrors, unmappedMessages } = distributeValidationErrors(
        apiError.errors,
        (message) => this.matchField(message),
      );
      this.fieldErrors = fieldErrors;
      this.globalMessage = unmappedMessages.join(' · ');
      return;
    }

    // 401/403/404/500/red: el interceptor gestiona logout/modal.
    this.clearErrors();
  }

  private matchField(message: string): RoutineExerciseField | null {
    const text = message.toLowerCase();

    if (text.includes('series')) {
      return 'series';
    }
    if (text.includes('repeticiones') || text.includes('repetitions')) {
      return 'repetitions';
    }
    if (text.includes('peso') || text.includes('weight')) {
      return 'weight';
    }
    if (text.includes('descanso') || text.includes('rest')) {
      return 'restTimeSeconds';
    }

    return null;
  }

  private clearErrors(): void {
    this.fieldErrors = {};
    this.globalMessage = '';
  }

  private readSummary(): RoutineHeaderSummary | null {
    const state = history.state as Partial<RoutineEditSummaryState> | null;
    if (!state || typeof state.routineName !== 'string' || state.routineName.trim().length === 0) {
      return null;
    }

    const frequencyType =
      state.frequencyType === 1 || state.frequencyType === 2 || state.frequencyType === 3
        ? state.frequencyType
        : null;

    return {
      routineName: state.routineName.trim(),
      description: typeof state.description === 'string' ? state.description : null,
      frequencyType,
      daysOfWeek: typeof state.daysOfWeek === 'string' ? state.daysOfWeek : null,
      intervalDays: typeof state.intervalDays === 'number' ? state.intervalDays : null,
    };
  }
}
