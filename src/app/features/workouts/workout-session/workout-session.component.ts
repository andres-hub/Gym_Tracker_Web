import { DecimalPipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  filter,
  take,
} from 'rxjs';

import { skipGlobalErrorAlert } from '../../../core/errors/alert-context';
import { AlertService } from '../../../core/errors/alert.service';
import { ApiError } from '../../../core/errors/api-error.model';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { ExerciseExecutionSet } from '../../../core/models/exercise.model';
import { RoutineExercise } from '../../../core/models/routine.model';
import {
  WorkoutExerciseProgress,
  WorkoutExerciseSlide,
  WorkoutSessionNavigationState,
  WorkoutSessionPhase,
  WorkoutSessionState,
  WorkoutSetRow,
  WorkoutSummaryNavigationState,
} from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';
import { ExerciseService } from '../../../core/services/exercise.service';
import { RoutineService } from '../../../core/services/routine.service';
import {
  TopbarContext,
  TopbarContextService,
} from '../../../core/services/topbar-context.service';
import { WorkoutService } from '../../../core/services/workout.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import '../../../core/utils/locale-es-co';
import { RestBeep } from './rest-beep';
import { WorkoutExerciseAnimationComponent } from './workout-exercise-animation/workout-exercise-animation.component';
import { WorkoutSetRowComponent } from './workout-set-row/workout-set-row.component';
import { WorkoutTimerComponent } from './workout-timer/workout-timer.component';
import {
  applyPersistedMarks,
  applyLastExecutionSets,
  buildAddedSetRow,
  buildExerciseProgress,
  buildSetPayload,
  buildSlides,
  buildUpdatePayload,
  countCompleted,
  countTotal,
  elapsedSince,
  firstPendingRow,
  formatCountdown,
  formatElapsed,
  isGuid,
  isValidRepetitions,
  isValidWeight,
  nextSetNumber,
  progressPercent,
  removeCompletedSet,
  removedSetState,
  sessionSetStates,
  setDurationMs,
  setRowKey,
  validExerciseIndex,
} from './workout-session.helpers';
import {
  clearWorkoutSession,
  readWorkoutSession,
  writeWorkoutSession,
} from './workout-session.storage';

/** Umbral de eje para decidir si el gesto es horizontal o vertical. */
const AXIS_THRESHOLD = 8;

/** Desplazamiento horizontal mínimo para cambiar de ejercicio. */
const SWIPE_THRESHOLD = 48;

/** Ancho de la acción «Eliminar» revelada en una serie pendiente (96 px). */
const SET_ACTION_WIDTH = 96;

/** Desplazamiento mínimo para dejar abierta la acción de eliminar (44 px). */
const SET_OPEN_THRESHOLD = 44;

/** Preparación guiada antes de la primera serie (30 s). */
const PREP_SECONDS = 30;
const PREP_STEP_MS = 10_000;

/** Paso de ajuste manual del descanso (±15 s). */
const REST_STEP_MS = 15_000;

/** Intervalo del tick; el tiempo real se calcula con `Date.now()`. */
const TIMER_INTERVAL_MS = 250;

/** `Guid.Empty`: el backend responde `400` y no debe enviarse. */
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

/** Campo editable de una serie completada. */
type SetField = 'repetitions' | 'weight';

/** Error de parámetros de la ruta; no se ejecuta el `GET`. */
type NavigationError = 'missingRoutine' | 'invalidRoutine' | 'invalidWorkout' | null;

/**
 * Pantalla de sesión de entrenamiento — ANG-015 (D2a, D3a, D6b, D8b).
 *
 * - Carga **siempre** `GET /api/routines/{routineId}/exercises` (fuente de
 *   nombres, repeticiones y peso).
 * - Muestra **un ejercicio a la vez**; el cambio de ejercicio es **solo por
 *   swipe** (D6b). No hay botones Anterior/Siguiente, flechas ←/→ ni atajos de
 *   teclado: es una **excepción de accesibilidad aceptada** con restauración
 *   futura. El check de serie y «Finalizar» siguen siendo accesibles por
 *   teclado y se anuncia el cambio con `aria-live="polite"`.
 * - El check registra la serie con `POST /api/workouts/{id}/sets` (seis campos,
 *   D5) y solo la marca como completada tras el `200`. Sin marcas optimistas,
 *   sin duplicados y con reintento manual. Las reps y el kg son editables:
 *   antes del check alimentan el `POST` y, una vez registrada, se corrigen con
 *   `PUT /api/workouts/{id}/sets/{setId}` (reemplazo completo).
 * - Una serie pendiente/error puede eliminarse deslizando a la izquierda y
 *   pulsando «Eliminar»; se quita **solo en local** (no hay `DELETE` para
 *   series aún no registradas). Una serie ya registrada se elimina de verdad
 *   con el **mismo botón oculto** del swipe, que ejecuta
 *   `DELETE /api/workouts/{id}/sets/{setId}` (ANG-016, D1a): sin modal ni
 *   segunda confirmación, la fila permanece hasta el `200` (también
 *   idempotente) y solo entonces se retira, se persiste `removed: true` (D5a)
 *   y se recalcula el progreso. Un `409` deja la fila intacta (D4a).
 * - El check de una serie completada está habilitado y la **desmarca**: llama
 *   al mismo `DELETE`, pero tras el `200` la fila **no se retira**; vuelve a
 *   `pending` conservando `setNumber`, reps y kg, y limpia `setId`, marcas y
 *   error para poder registrarla de nuevo con `POST`. Si el `DELETE` falla, la
 *   fila sigue completada. No hay modal.
 * - Persiste el estado local en `sessionStorage` por pestaña (D8b): solo ids,
 *   estado, valores editados y marcas; nunca tokens.
 * - Finaliza con `PATCH /api/workouts/{id}/finish` **sin body**, previa
 *   confirmación modal y con limpieza de la entrada local.
 * - La ampliación ANG-015 mantiene sincronizado el entrenamiento activo global:
 *   limpia el banner/puntero tras el fin (`200`), el `400` «ya finalizado»,
 *   el `404` y el `409` de «no activo»; nunca en `500`/red para permitir
 *   reintentar. El `sessionStorage` de marcas no cambia.
 * - Flujo guiado por temporizador: `prep` (30 s con ±10 s y Saltar),
 *   `executing` (cronómetro desde `startedAt`), `rest` (±15 s, Saltar y beep
 *   de fin) y `exerciseComplete`. Durante `executing` solo la serie actual
 *   puede marcarse; durante `rest` se habilitan todas las pendientes del
 *   ejercicio activo. Marcar la serie actual en el descanso no lo reinicia y
 *   pasa directo a la siguiente; marcar otra fila registra sin cortar el
 *   descanso.
 */
@Component({
  selector: 'app-workout-session',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    ModalComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    WorkoutExerciseAnimationComponent,
    WorkoutSetRowComponent,
    WorkoutTimerComponent,
  ],
  templateUrl: './workout-session.component.html',
  styleUrl: './workout-session.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSessionComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly routineService = inject(RoutineService);
  private readonly workoutService = inject(WorkoutService);
  private readonly exerciseService = inject(ExerciseService);
  private readonly activeWorkoutService = inject(ActiveWorkoutService);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly alertService = inject(AlertService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  /** Token de propiedad del contexto de la topbar (D7). */
  private topbarToken: symbol | null = null;

  /** `workoutId` del path y `routineId` de la query (D2a). */
  readonly workoutId = this.route.snapshot.paramMap.get('workoutId') ?? '';
  readonly routineId = this.route.snapshot.queryParamMap.get('routineId') ?? '';

  exercises: WorkoutExerciseSlide[] = [];
  activeIndex = 0;
  loading = false;
  loadError = false;
  /**
   * Últimas series de la última sesión finalizada, por `exerciseId`
   * (`GET /api/exercises/latest-executions`). Se consulta una vez al cargar.
   */
  lastExecutions = new Map<string, readonly ExerciseExecutionSet[]>();
  navigationError: NavigationError = null;
  savingSetKey: string | null = null;
  /** Clave `<exerciseId>:<setNumber>` de la única serie con `DELETE` en vuelo. */
  deletingSetKey: string | null = null;
  finishing = false;
  /** Descarte en curso: elimina el entrenamiento y todas sus series. */
  discarding = false;
  finishModalOpen = false;
  finishError = '';
  announcement = '';
  routineName = '';
  startedAtLocal = new Date().toISOString();
  restoredFromStorage = false;
  workoutNotFound = false;

  /** Se incrementa en cada `goTo` exitoso para reiniciar la animación (AV3). */
  slideTransitionTick = 0;
  /** Dirección del último cambio: el contenido entra desde el lado del gesto. */
  slideEnterDirection: 'forward' | 'backward' = 'forward';

  /** Fase del flujo guiado: preparación, ejecución, descanso o completado. */
  phase: WorkoutSessionPhase = 'prep';
  /** Milisegundos restantes de la preparación (30 s). */
  prepRemainingMs = PREP_SECONDS * 1000;
  /** Milisegundos restantes del descanso actual. */
  restRemainingMs = 0;
  /** Tiempo transcurrido de la serie en ejecución. */
  elapsedMs = 0;
  /** Mensaje visible de fin de descanso (también se anuncia una sola vez). */
  restFinishedMessage = '';

  /** Beep de fin de descanso con Web Audio (sin assets ni dependencias). */
  readonly restBeep = new RestBeep();

  private timerId: ReturnType<typeof setInterval> | null = null;
  private timerDeadline = 0;
  private executionStartedAtMs = 0;

  /** Desplazamiento visual del track mientras se arrastra. */
  carouselOffset = 0;
  dragging = false;

  /** Serie pendiente con la acción «Eliminar» revelada (clave local). */
  openSetKey: string | null = null;

  /** Id del párrafo que describe el modal de finalización. */
  readonly finishDescriptionId = 'workout-session-finish-description';

  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private axis: 'none' | 'horizontal' | 'vertical' = 'none';
  private dragLimit = 360;

  private setPointerId: number | null = null;
  private setSwipeKey: string | null = null;
  private setSwipeOffset = 0;
  private setStartX = 0;
  private setStartY = 0;
  private setStartOffset = 0;
  private setAxis: 'none' | 'horizontal' | 'vertical' = 'none';
  private setClaimed = false;

  /** Series eliminadas (local o confirmadas) para persistirlas y no recrearlas. */
  private removedSets: Array<{ readonly exerciseId: string; readonly setNumber: number }> = [];

  constructor() {
    const navigation = this.router.getCurrentNavigation();
    const state = (navigation?.extras.state ?? this.readHistoryState()) as
      | WorkoutSessionNavigationState
      | null;
    this.routineName = typeof state?.routineName === 'string' ? state.routineName.trim() : '';

    this.destroyRef.onDestroy(() => {
      this.stopTimer();
      this.restBeep.dispose();
      this.clearTopbarContext();
    });
  }

  ngOnInit(): void {
    if (!isGuid(this.routineId)) {
      this.navigationError = this.routineId.length > 0 ? 'invalidRoutine' : 'missingRoutine';
      return;
    }

    if (!isGuid(this.workoutId)) {
      this.navigationError = 'invalidWorkout';
      return;
    }

    this.publishTopbarContext();
    this.loadExercises();
  }

  get activeExercise(): WorkoutExerciseSlide | null {
    return this.exercises[this.activeIndex] ?? null;
  }

  /** Primera serie pendiente/error del ejercicio activo, por `setNumber`. */
  get currentSet(): WorkoutSetRow | null {
    return firstPendingRow(this.activeExercise);
  }

  /** Número de la serie en ejecución (o de la que se está registrando). */
  get currentSetNumber(): number {
    return this.inFlightRow()?.setNumber ?? this.currentSet?.setNumber ?? 0;
  }

  get prepLabel(): string {
    return formatCountdown(this.prepRemainingMs);
  }

  get restLabel(): string {
    return formatCountdown(this.restRemainingMs);
  }

  get elapsedLabel(): string {
    return formatElapsed(this.elapsedMs);
  }

  /** El botón «Agregar repetición» solo bloquea por operaciones en vuelo. */
  get canAddSet(): boolean {
    return (
      this.savingSetKey === null &&
      this.deletingSetKey === null &&
      !this.finishing &&
      this.navigationError === null &&
      !this.workoutNotFound
    );
  }

  /**
   * Posición del track completo: cada slide ocupa el 100 % del ancho visible,
   * así que el índice activo desplaza el track y el vecino entra en pantalla.
   */
  get carouselTransform(): string {
    const offset = this.carouselOffset;
    const operator = offset < 0 ? '-' : '+';
    return `translateX(calc(-${this.activeIndex * 100}% ${operator} ${Math.abs(offset)}px))`;
  }

  get totalExercises(): number {
    return this.exercises.length;
  }

  get totalSets(): number {
    return countTotal(this.exercises);
  }

  get completedSets(): number {
    return countCompleted(this.exercises);
  }

  get pendingSets(): number {
    return Math.max(0, this.totalSets - this.completedSets);
  }

  get progressPercent(): number {
    return progressPercent(this.completedSets, this.totalSets);
  }

  /**
   * Un segmento por ejercicio para la barra segmentada.
   */
  get exerciseProgress(): WorkoutExerciseProgress[] {
    return buildExerciseProgress(this.exercises);
  }

  /** Hay `workoutId` válido: se puede ofrecer «Finalizar» incluso sin ejercicios. */
  get canFinishWorkout(): boolean {
    return isGuid(this.workoutId);
  }

  get showSession(): boolean {
    return (
      !this.loading &&
      !this.loadError &&
      this.navigationError === null &&
      this.exercises.length > 0
    );
  }

  get showEmpty(): boolean {
    return (
      !this.loading &&
      !this.loadError &&
      this.navigationError === null &&
      this.exercises.length === 0
    );
  }

  get canFinish(): boolean {
    return (
      !this.finishing &&
      !this.discarding &&
      this.savingSetKey === null &&
      this.deletingSetKey === null
    );
  }

  get navigationErrorMessage(): string {
    switch (this.navigationError) {
      case 'missingRoutine':
        return 'Falta el identificador de la rutina en la dirección. Vuelve a tus rutinas e inicia el entrenamiento de nuevo.';
      case 'invalidRoutine':
        return 'El identificador de la rutina no es válido. Vuelve a tus rutinas e inicia el entrenamiento de nuevo.';
      case 'invalidWorkout':
        return 'El identificador del entrenamiento no es válido. Vuelve a tus rutinas para iniciar uno nuevo.';
      default:
        return '';
    }
  }

  /** Texto del resumen del modal de finalización. */
  get finishSummary(): string {
    if (this.totalSets === 0) {
      return 'Este entrenamiento no tiene series registradas.';
    }
    return `Has completado ${this.completedSets} de ${this.totalSets} series.`;
  }

  /** Carga (o recarga) los ejercicios y reaplica el estado local persistido. */
  loadExercises(): void {
    this.loading = true;
    this.loadError = false;
    this.finishError = '';
    this.cdr.markForCheck();
    const persisted = readWorkoutSession(this.workoutId);

    this.routineService
      .getRoutineExercises(this.routineId, skipGlobalErrorAlert())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.applyExercises(list, persisted),
        error: () => {
          this.loading = false;
          this.loadError = true;
          this.cdr.markForCheck();
        },
      });
  }

  /**
   * Cambia de ejercicio con clamp 0..N-1. En los extremos no hace nada y
   * **nunca** finaliza la sesión. Aplica las reglas del temporizador:
   *
   * - En `prep`/`executing` se cancela la ejecución no registrada y se inicia
   *   una preparación de 30 s para el primer pendiente del nuevo ejercicio.
   * - En `rest` el descanso es global y continúa; al terminar arrancará la
   *   ejecución del primer pendiente del ejercicio que esté activo.
   * - En `exerciseComplete` se inicia `prep` si el nuevo ejercicio tiene
   *   pendientes. Anuncia el cambio y persiste el índice.
   */
  goTo(index: number): boolean {
    if (this.exercises.length === 0) {
      return false;
    }

    const target = Math.max(0, Math.min(this.exercises.length - 1, Math.trunc(index)));
    if (target === this.activeIndex) {
      return false;
    }

    if (this.savingSetKey !== null || this.deletingSetKey !== null || this.finishing) {
      return false;
    }

    const previousIndex = this.activeIndex;
    const previousPhase = this.phase;
    const leavingSlide = this.activeExercise;
    const leavingCurrent = previousPhase === 'executing' ? this.currentSet : null;

    this.slideEnterDirection = target > previousIndex ? 'forward' : 'backward';
    this.activeIndex = target;
    // Reinicia la animación del contenido en cada cambio real (AV3).
    this.slideTransitionTick += 1;
    this.closeSetAction();

    if (leavingCurrent !== null && leavingSlide !== null) {
      // La ejecución no registrada se cancela: se descarta su marca de inicio.
      this.updateRow(leavingSlide.routineExerciseId, leavingCurrent.setNumber, {
        startedAt: undefined,
      });
    }

    if (previousPhase === 'rest') {
      // Descanso global: no se reinicia ni se altera.
    } else if (this.currentSet !== null) {
      this.startPrep(false);
    } else {
      this.enterExerciseComplete();
    }

    this.announceExercise();
    this.persistSession();
    this.syncTopbarContext();
    this.cdr.markForCheck();
    return true;
  }

  onCarouselPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    if (this.deletingSetKey !== null || this.finishing) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, label, a, [role="checkbox"]')) {
      return;
    }

    const carousel = event.currentTarget as HTMLElement | null;
    const width = carousel?.clientWidth ?? 0;
    this.dragLimit = width > 0 ? width : 360;
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.axis = 'none';
    this.dragging = true;
    this.cdr.markForCheck();

    try {
      carousel?.setPointerCapture?.(event.pointerId);
    } catch {
      // Los eventos sintéticos de las pruebas pueden no tener puntero activo.
    }
  }

  onCarouselPointerMove(event: PointerEvent): void {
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
        this.resetGesture();
        return;
      }
    }

    if (this.axis === 'horizontal') {
      this.carouselOffset = this.clampCarouselOffset(dx);
      this.cdr.markForCheck();
    }
  }

  onCarouselPointerUp(event: PointerEvent): void {
    if (!this.dragging || event.pointerId !== this.pointerId) {
      return;
    }

    const axis = this.axis;
    const dx = event.clientX - this.startX;
    this.releasePointer(event);
    this.resetGesture();

    if (axis !== 'horizontal') {
      return;
    }

    if (dx <= -SWIPE_THRESHOLD) {
      this.goTo(this.activeIndex + 1);
    } else if (dx >= SWIPE_THRESHOLD) {
      this.goTo(this.activeIndex - 1);
    }
  }

  onCarouselPointerCancel(): void {
    this.resetGesture();
  }

  /** Clave local estable de una fila (`<exerciseId>:<setNumber>`). */
  rowKey(slide: WorkoutExerciseSlide, row: WorkoutSetRow): string {
    return setRowKey(slide.exerciseId, row.setNumber);
  }

  /** Cualquier serie no registrada o completada puede revelar «Eliminar». */
  canDeleteSet(row: WorkoutSetRow): boolean {
    return (
      row.status === 'pending' ||
      row.status === 'error' ||
      row.status === 'completed'
    );
  }

  /** Acción de eliminar abierta para esta fila. */
  isSetOpen(slide: WorkoutExerciseSlide, row: WorkoutSetRow): boolean {
    return this.openSetKey === this.rowKey(slide, row);
  }

  /** El `DELETE` de esta fila concreta está en vuelo. */
  isDeletingSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): boolean {
    return this.deletingSetKey === this.rowKey(slide, row);
  }

  /** Desplazamiento del swipe de una fila: abierto, en arrastre o cerrado. */
  setSurfaceOffset(slide: WorkoutExerciseSlide, row: WorkoutSetRow): number {
    const key = this.rowKey(slide, row);
    if (this.setSwipeKey === key) {
      return this.setSwipeOffset;
    }
    return this.openSetKey === key ? -SET_ACTION_WIDTH : 0;
  }

  /** Una fila se está arrastrando: sin transición para seguir el dedo. */
  isSetSwiping(slide: WorkoutExerciseSlide, row: WorkoutSetRow): boolean {
    return this.setSwipeKey === this.rowKey(slide, row);
  }

  /**
   * Gesto horizontal de una fila. Cualquier serie con acción disponible
   * (pendiente, error o completada) captura el swipe para revelar «Eliminar»:
   * en una completada el swipe **no** pasa al carrusel (ANG-016).
   */
  onSetPointerDown(slide: WorkoutExerciseSlide, row: WorkoutSetRow, event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, label, a, [role="checkbox"]')) {
      return;
    }

    if (row.status === 'saving' || !this.setActionsAvailable()) {
      return;
    }

    // Cualquier gesto iniciado en una fila con acción pertenece a la fila: no
    // mueve el carrusel. En una completada abre el botón «Eliminar».
    event.stopPropagation();

    const key = this.rowKey(slide, row);
    if (this.openSetKey !== null && this.openSetKey !== key) {
      this.openSetKey = null;
    }

    this.setSwipeKey = key;
    this.setPointerId = event.pointerId;
    this.setStartX = event.clientX;
    this.setStartY = event.clientY;
    this.setStartOffset = this.setSurfaceOffset(slide, row);
    this.setSwipeOffset = this.setStartOffset;
    this.setAxis = 'none';
    this.setClaimed = false;
    this.cdr.markForCheck();

    try {
      (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
    } catch {
      // Los eventos sintéticos de las pruebas pueden no tener puntero activo.
    }
  }

  onSetPointerMove(slide: WorkoutExerciseSlide, row: WorkoutSetRow, event: PointerEvent): void {
    if (this.setPointerId === null || event.pointerId !== this.setPointerId) {
      return;
    }

    const dx = event.clientX - this.setStartX;
    const dy = event.clientY - this.setStartY;

    if (this.setAxis === 'none') {
      if (Math.abs(dx) < AXIS_THRESHOLD && Math.abs(dy) < AXIS_THRESHOLD) {
        return;
      }
      this.setAxis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      if (this.setAxis === 'vertical') {
        this.cancelSetGesture();
        return;
      }
    }

    if (this.setAxis !== 'horizontal') {
      return;
    }

    // Solo el swipe a la izquierda pertenece a la fila; cualquier gesto se
    // queda en la fila y el carrusel no cambia de ejercicio.
    if (dx >= 0) {
      if (this.setClaimed) {
        event.stopPropagation();
      }
      this.setSwipeOffset = Math.min(0, Math.max(-SET_ACTION_WIDTH, this.setStartOffset + dx));
      this.cdr.markForCheck();
      return;
    }

    this.setClaimed = true;
    event.stopPropagation();
    this.setSwipeOffset = Math.max(-SET_ACTION_WIDTH, Math.min(0, this.setStartOffset + dx));
    this.cdr.markForCheck();
  }

  onSetPointerUp(slide: WorkoutExerciseSlide, row: WorkoutSetRow, event: PointerEvent): void {
    if (this.setPointerId === null || event.pointerId !== this.setPointerId) {
      return;
    }

    const key = this.rowKey(slide, row);
    const dx = event.clientX - this.setStartX;
    const dy = event.clientY - this.setStartY;
    const leftSwipe =
      this.setClaimed ||
      (this.setAxis !== 'vertical' &&
        dx < 0 &&
        Math.abs(dx) >= AXIS_THRESHOLD &&
        Math.abs(dx) > Math.abs(dy));

    if (leftSwipe && !this.setClaimed) {
      this.setSwipeOffset = Math.max(
        -SET_ACTION_WIDTH,
        Math.min(0, this.setStartOffset + dx),
      );
    }

    if (leftSwipe) {
      event.stopPropagation();
    }

    this.releaseSetPointer(event);
    this.setPointerId = null;
    this.setAxis = 'none';
    this.setClaimed = false;
    this.setSwipeKey = null;

    if (leftSwipe) {
      this.openSetKey = this.setSwipeOffset <= -SET_OPEN_THRESHOLD ? key : null;
    } else if (this.openSetKey === key) {
      // Un toque sin arrastre sobre una fila abierta la cierra.
      this.openSetKey = null;
    }

    this.setSwipeOffset = 0;
    this.cdr.markForCheck();
  }

  onSetPointerCancel(): void {
    this.cancelSetGesture();
  }

  /**
   * Un `pointerdown` fuera de la fila abierta cierra la acción «Eliminar».
   * Se compara la clave de la fila (`data-set-key`) para no cerrar al pulsar
   * dentro de la misma fila, incluido su botón Eliminar.
   */
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    this.closeOpenSetOnOutsideTarget(event.target);
  }

  /** Al mover el foco fuera de la fila abierta también se cierra la acción. */
  @HostListener('document:focusin', ['$event'])
  onDocumentFocusIn(event: FocusEvent): void {
    this.closeOpenSetOnOutsideTarget(event.target);
  }

  /** Revela la acción desde teclado al enfocar el botón (vía accesible). */
  revealSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): void {
    if (!this.canDeleteSet(row) || !this.setActionsAvailable()) {
      return;
    }
    this.openSetKey = this.rowKey(slide, row);
    this.cdr.markForCheck();
  }

  /** Actualiza el valor de una serie pendiente desde su input numérico. */
  onPendingSetInput(row: WorkoutSetRow, field: SetField, event: Event): void {
    if (row.status === 'completed') {
      return;
    }

    const input = event.target as HTMLInputElement;
    const value = input.value.trim() === '' ? 0 : Number(input.value);

    if (field === 'repetitions') {
      row.repetitions = value;
    } else {
      row.weight = value;
    }
    row.errorMessage = null;
    this.cdr.markForCheck();
  }

  /** Enter en un input completado: confirma sin esperar al blur. */
  onSetFieldEnter(slide: WorkoutExerciseSlide, row: WorkoutSetRow, field: SetField, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.commitCompletedSetField(slide, row, field, input);
    input.blur();
  }

  /** Blur/cambio en un input completado: confirma solo si el valor cambió. */
  onCompletedSetChange(
    slide: WorkoutExerciseSlide,
    row: WorkoutSetRow,
    field: SetField,
    event: Event,
  ): void {
    this.commitCompletedSetField(slide, row, field, event.target as HTMLInputElement);
  }

  /**
   * Acción «Eliminar» de una fila.
   *
   * - `pending`/`error`: se elimina **solo en local** (aún no existen en el
   *   servidor) y se persiste el estado.
   * - `completed`: se delega en `requestDeleteSet`, que hace el `DELETE` real;
   *   la fila no se muta aquí y permanece visible hasta el `200`.
   *
   * Si se borra la serie actual durante `prep`/`executing`, se cancela el
   * temporizador y se prepara el siguiente pendiente (o se marca el ejercicio
   * como completado). Borrar otra fila no altera el temporizador.
   */
  removeSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow, event: Event): void {
    event.stopPropagation();

    if (!this.canDeleteSet(row) || !this.setActionsAvailable()) {
      return;
    }

    if (row.status === 'completed') {
      this.requestDeleteSet(slide, row);
      return;
    }

    const activeSlide = this.activeExercise;
    const currentBefore = this.currentSet;
    const phaseBefore = this.phase;
    const removesCurrent =
      activeSlide !== null &&
      activeSlide.routineExerciseId === slide.routineExerciseId &&
      currentBefore !== null &&
      currentBefore.setNumber === row.setNumber;

    const remaining = slide.sets.filter((item) => item.setNumber !== row.setNumber);
    this.exercises = this.exercises.map((item) =>
      item.routineExerciseId === slide.routineExerciseId
        ? { ...item, series: remaining.length, sets: remaining }
        : item,
    );

    this.removedSets = this.dedupeRemovedSets([
      ...this.removedSets,
      { exerciseId: slide.exerciseId, setNumber: row.setNumber },
    ]);

    this.openSetKey = null;

    if (removesCurrent && (phaseBefore === 'prep' || phaseBefore === 'executing')) {
      this.stopTimer();
      this.elapsedMs = 0;
      this.executionStartedAtMs = 0;

      if (this.currentSet !== null) {
        this.startPrep(false);
      } else {
        this.enterExerciseComplete();
      }
    }

    this.announcement =
      `Serie ${row.setNumber} de ${slide.name} eliminada.` + this.phaseAnnouncementSuffix();
    this.persistSession();
    this.cdr.markForCheck();
  }

  /**
   * Durante el flujo guiado el check de una fila pendiente se habilita según la
   * fase:
   *
   * - `executing`: solo la serie actual, para respetar el orden de ejecución.
   * - `rest`: todas las series pendientes/error del ejercicio activo, no solo
   *   la actual; así el usuario puede adelantar series durante el descanso sin
   *   esperar a que termine la cuenta atrás. Los otros ejercicios siguen
   *   requiriendo deslizar hasta ellos.
   *
   * Una fila `completed` está **habilitada** en cualquier fase para que el
   * check pueda desmarcarla (`DELETE`), sin aplicar las restricciones del
   * temporizador. Se bloquea mientras hay otra escritura en vuelo, una
   * finalización en curso o la sesión es inválida.
   */
  isSetDisabled(slide: WorkoutExerciseSlide, row: WorkoutSetRow): boolean {
    if (row.status === 'saving') {
      return true;
    }
    if (
      this.savingSetKey !== null ||
      this.deletingSetKey !== null ||
      this.finishing ||
      this.workoutNotFound ||
      this.navigationError !== null
    ) {
      return true;
    }
    if (row.status === 'completed') {
      return false;
    }
    if (this.phase === 'rest') {
      return !this.isActiveExercise(slide);
    }
    return this.phase !== 'executing' || !this.isCurrentSet(slide, row);
  }

  /** Texto del `title` del check deshabilitado (vacío si no aplica). */
  setCheckTitle(slide: WorkoutExerciseSlide, row: WorkoutSetRow): string {
    if (row.status === 'saving') {
      return 'Registrando la serie…';
    }
    if (this.deletingSetKey !== null) {
      return 'Eliminando la serie…';
    }
    if (this.savingSetKey !== null) {
      return 'Espera a que termine el registro de la serie actual.';
    }
    if (this.finishing) {
      return 'Espera a que termine la finalización del entrenamiento.';
    }
    if (this.workoutNotFound) {
      return 'El entrenamiento ya no está disponible.';
    }
    if (this.navigationError !== null) {
      return 'La sesión no está disponible.';
    }
    if (this.phase === 'prep') {
      return 'Primero inicia el entrenamiento o espera la cuenta atrás.';
    }
    if (this.phase === 'exerciseComplete') {
      return 'El ejercicio está completado. Desliza al siguiente.';
    }
    if (this.phase === 'rest') {
      return this.isActiveExercise(slide)
        ? ''
        : 'Desliza hasta este ejercicio para registrar su serie.';
    }
    if (!this.isActiveExercise(slide)) {
      return 'Desliza hasta este ejercicio para registrar su serie.';
    }
    if (!this.isCurrentSet(slide, row)) {
      return `Completa primero la serie ${this.currentSet?.setNumber ?? 1}.`;
    }
    return '';
  }

  /** Etiqueta de tiempo de una fila: duración completada, cronómetro o «—». */
  setTimeLabel(slide: WorkoutExerciseSlide, row: WorkoutSetRow): string {
    if (row.status === 'completed') {
      const duration = setDurationMs(row);
      return duration === null ? '—' : formatElapsed(duration);
    }

    if (
      this.phase === 'executing' &&
      slide.routineExerciseId === this.activeExercise?.routineExerciseId &&
      (this.isCurrentSet(slide, row) || this.isInFlight(slide, row))
    ) {
      const sinceStart = elapsedSince(row.startedAt, Date.now());
      return formatElapsed(sinceStart ?? this.elapsedMs);
    }

    return '—';
  }

  /**
   * Última serie ejecutada del mismo ejercicio y `setNumber`, o `null`.
   * La coincidencia es exacta porque el endpoint devuelve `setNumber` por
   * serie y los huecos de numeración se conservan; no se reutiliza otra serie.
   */
  lastSetFor(
    slide: WorkoutExerciseSlide,
    row: WorkoutSetRow,
  ): ExerciseExecutionSet | null {
    const sets = this.lastExecutions.get(slide.exerciseId);
    return sets?.find((set) => set.setNumber === row.setNumber) ?? null;
  }

  /**
   * Añade una repetición/serie pendiente al final del ejercicio activo.
   *
   * Copia reps/kg de la última fila (o de la configuración), usa el siguiente
   * `setNumber` del `exerciseId`, persiste la fila añadida y, solo si el
   * ejercicio estaba completado, inicia una preparación de 30 s. Con un
   * temporizador activo no se altera la fase en curso.
   */
  addSet(slide: WorkoutExerciseSlide): void {
    if (!this.canAddSet) {
      return;
    }

    const setNumber = this.nextAvailableSetNumber(slide.exerciseId);
    const row = buildAddedSetRow(slide, setNumber);
    const isActive = slide.routineExerciseId === this.activeExercise?.routineExerciseId;
    const wasComplete = this.phase === 'exerciseComplete';

    this.exercises = this.exercises.map((item) =>
      item.routineExerciseId === slide.routineExerciseId
        ? { ...item, series: item.sets.length + 1, sets: [...item.sets, row] }
        : item,
    );

    if (isActive && wasComplete) {
      this.startPrep(false);
    }

    this.announcement =
      `Serie ${setNumber} agregada a ${slide.name}.` + this.phaseAnnouncementSuffix();
    this.persistSession();
    this.cdr.markForCheck();
  }

  /** Preparación: −10 s o +10 s. Si llega a 0 arranca la ejecución. */
  adjustPrep(seconds: number): void {
    if (this.phase !== 'prep') {
      return;
    }

    this.restBeep.unlock();
    const remaining = Math.max(0, this.timerDeadline - Date.now());
    const next = Math.max(0, remaining + seconds * 1000);

    if (next <= 0) {
      this.beginExecution();
      return;
    }

    this.prepRemainingMs = next;
    this.timerDeadline = Date.now() + next;
    this.cdr.markForCheck();
  }

  /** Salta la preparación y empieza la ejecución de la serie actual. */
  skipPrep(): void {
    if (this.phase !== 'prep') {
      return;
    }

    this.restBeep.unlock();
    this.beginExecution();
  }

  /** Descanso: −15 s o +15 s. Si llega a 0 termina con beep y mensaje. */
  adjustRest(seconds: number): void {
    if (this.phase !== 'rest') {
      return;
    }

    this.restBeep.unlock();
    const remaining = Math.max(0, this.timerDeadline - Date.now());
    const next = Math.max(0, remaining + seconds * 1000);

    if (next <= 0) {
      this.finishRest(true, 'Se terminó el tiempo de descanso.');
      return;
    }

    this.restRemainingMs = next;
    this.timerDeadline = Date.now() + next;
    this.cdr.markForCheck();
  }

  /** Salta el descanso sin beep y arranca la siguiente ejecución. */
  skipRest(): void {
    if (this.phase !== 'rest') {
      return;
    }

    this.restBeep.unlock();
    this.finishRest(false, 'Descanso saltado.');
  }

  /** Inputs de reps/kg: bloqueados durante un guardado, borrado o fin. */
  areSetInputsDisabled(row: WorkoutSetRow): boolean {
    return (
      row.status === 'saving' ||
      this.savingSetKey !== null ||
      this.deletingSetKey !== null ||
      this.finishing ||
      this.workoutNotFound ||
      this.navigationError !== null
    );
  }

  /**
   * Check de una fila. Si ya está `completed`, la desmarca con `uncheckSet`
   * (sin volver a enviar). Si está pendiente/error, la registra con `POST`:
   * solo el `200` la deja completada y una en `error` puede reintentarse.
   *
   * - En `executing` solo la serie actual puede marcarse.
   * - En `rest` la serie actual pausa la cuenta atrás mientras se guarda; tras
   *   el `200` **no** se reinicia el descanso: arranca la ejecución de la
   *   siguiente pendiente. Si el `POST` falla se reanuda con el remanente.
   * - En `rest`, una fila que **no** es la actual se registra sin cortar ni
   *   pausar el descanso. Tras el `200` el temporizador sigue corriendo; solo si
   *   el ejercicio se queda sin pendientes se marca completado y se detiene el
   *   descanso. En error el descanso no se toca.
   */
  toggleSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): void {
    if (row.status === 'completed') {
      this.uncheckSet(slide, row);
      return;
    }

    if (!this.canToggleSet(slide, row)) {
      return;
    }

    const validationError = this.validateSetValues(row);
    if (validationError !== null) {
      row.errorMessage = validationError;
      this.announcement = `La serie ${row.setNumber} de ${slide.name} tiene valores no válidos.`;
      this.cdr.markForCheck();
      return;
    }

    const restingBefore = this.phase === 'rest';
    // Solo la serie actual corta el descanso; las demás filas lo dejan correr.
    const isCurrentRow = this.isCurrentSet(slide, row);

    // Marcar la serie actual durante el descanso pausa la cuenta atrás: si el
    // guardado falla se reanuda con este remanente y, si funciona, no se
    // reinicia el descanso.
    const restRemainingBefore = restingBefore && isCurrentRow
      ? Math.max(0, this.timerDeadline - Date.now())
      : 0;

    if (restingBefore && isCurrentRow) {
      this.stopTimer();
      this.restRemainingMs = restRemainingBefore;
    }

    this.restBeep.unlock();
    this.closeSetAction();
    this.savingSetKey = setRowKey(slide.exerciseId, row.setNumber);
    this.syncTopbarContext();

    const startedAt =
      row.startedAt ?? new Date(Math.max(0, Date.now() - 1000)).toISOString();
    const payload = buildSetPayload(slide, { ...row, startedAt }, new Date());

    this.updateRow(slide.routineExerciseId, row.setNumber, {
      status: 'saving',
      errorMessage: null,
      startedAt: payload.startedAt,
    });
    this.cdr.markForCheck();

    this.workoutService
      .registerSet(this.workoutId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (setId) => {
          this.updateRow(slide.routineExerciseId, row.setNumber, {
            status: 'completed',
            setId,
            errorMessage: null,
            startedAt: payload.startedAt,
            finishedAt: payload.finishedAt,
          });
          this.persistSession();
          this.savingSetKey = null;
          this.syncTopbarContext();

          if (isCurrentRow) {
            if (this.currentSet === null) {
              this.enterExerciseComplete();
            } else if (restingBefore) {
              // El descanso no se reinicia: la siguiente serie empieza ya.
              this.beginExecution();
            } else {
              this.startRest(slide.restTimeSeconds);
            }
          } else if (this.currentSet === null) {
            // Fila no actual durante el descanso y último pendiente del
            // ejercicio: el descanso ya no tiene sentido.
            this.enterExerciseComplete();
          }
          // Fila no actual con pendientes: el descanso sigue corriendo.

          this.announcement =
            `Serie ${row.setNumber} de ${slide.name} registrada.` +
            (restingBefore && isCurrentRow ? ' Descanso finalizado.' : '') +
            this.phaseAnnouncementSuffix();
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          const apiError = this.apiErrorService.normalize(error);
          this.updateRow(slide.routineExerciseId, row.setNumber, {
            status: 'error',
            setId: null,
            errorMessage: this.rowErrorMessage(apiError) || null,
          });

          this.handleWorkoutScopeError(apiError);

          if (restingBefore && isCurrentRow && !this.workoutNotFound) {
            this.resumeRest(restRemainingBefore);
          }

          this.announcement = `No se pudo registrar la serie ${row.setNumber} de ${slide.name}.`;
          this.savingSetKey = null;
          this.syncTopbarContext();
          this.cdr.markForCheck();
        },
      });
  }

  /**
   * Desmarca una serie completada: `DELETE /api/workouts/{id}/sets/{setId}`
   * sin borrar la fila de la pantalla. Solo tras el `200` (real o idempotente)
   * la fila vuelve a `pending` conservando `setNumber`, reps y kg, y limpia
   * `setId`, `startedAt`, `finishedAt` y `errorMessage` para poder registrarla
   * otra vez con el check (`POST`). Si el `DELETE` falla, la fila permanece
   * `completed` y se muestra el error; nunca hay borrado optimista. La fila
   * tampoco se marca como `removed`: el estado persistido queda pendiente.
   */
  uncheckSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): void {
    if (
      row.status !== 'completed' ||
      this.deletingSetKey !== null ||
      this.savingSetKey !== null ||
      this.finishing ||
      this.workoutNotFound ||
      this.navigationError !== null ||
      !this.hasUsableWorkoutId()
    ) {
      return;
    }

    if (!this.hasUsableSetId(row.setId)) {
      row.errorMessage =
        'No se puede desmarcar esta serie porque falta su identificador.';
      this.announcement = `No se pudo desmarcar la serie ${row.setNumber} de ${slide.name}.`;
      this.cdr.markForCheck();
      return;
    }

    const setId = row.setId as string;
    const phaseBefore = this.phase;

    this.deletingSetKey = this.rowKey(slide, row);
    this.announcement = `Desmarcando serie ${row.setNumber} de ${slide.name}…`;
    this.closeSetAction();
    this.syncTopbarContext();
    this.cdr.markForCheck();

    this.workoutService
      .deleteSet(this.workoutId, setId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.updateRow(slide.routineExerciseId, row.setNumber, {
            status: 'pending',
            setId: null,
            startedAt: undefined,
            finishedAt: undefined,
            errorMessage: null,
          });
          this.removedSets = this.removedSets.filter(
            (set) =>
              set.exerciseId !== slide.exerciseId ||
              set.setNumber !== row.setNumber,
          );
          this.persistSession();
          this.deletingSetKey = null;
          this.syncTopbarContext();

          if (phaseBefore === 'exerciseComplete') {
            // La fila desmarcada vuelve a ser la serie pendiente del ejercicio.
            this.startPrep(false);
          }

          this.announcement = `Serie ${row.setNumber} de ${slide.name} desmarcada.`;
          this.focusSetCheck(slide, row.setNumber);
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          const apiError = this.apiErrorService.normalize(error);
          this.handleDeleteError(apiError, slide, row);
          this.deletingSetKey = null;
          this.syncTopbarContext();
          this.cdr.markForCheck();
        },
      });
  }

  /**
   * En `executing` solo la serie actual; en `rest` cualquier pendiente/error
   * del ejercicio activo. Siempre sin otra petición en vuelo.
   */
  canToggleSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): boolean {
    if (row.status !== 'pending' && row.status !== 'error') {
      return false;
    }

    if (
      this.savingSetKey !== null ||
      this.deletingSetKey !== null ||
      this.finishing ||
      this.navigationError !== null ||
      this.workoutNotFound
    ) {
      return false;
    }

    if (this.phase === 'rest') {
      return this.isActiveExercise(slide);
    }

    return this.phase === 'executing' && this.isCurrentSet(slide, row);
  }

  /**
   * Solicita eliminar una serie registrada (D1a): la acción «Eliminar» del
   * swipe sobre una fila `completed` llama **directamente** al `DELETE`, sin
   * modal ni segunda confirmación. El check de una completada no la invoca:
   * la desmarca sin retirar la fila (`uncheckSet`).
   * Sin `setId` válido no se llama al backend y se informa inline; con otra
   * escritura en vuelo se ignora.
   */
  requestDeleteSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): void {
    if (row.status !== 'completed') {
      return;
    }

    if (
      this.deletingSetKey !== null ||
      this.savingSetKey !== null ||
      this.finishing ||
      this.workoutNotFound ||
      this.navigationError !== null ||
      !this.hasUsableWorkoutId()
    ) {
      return;
    }

    if (!this.hasUsableSetId(row.setId)) {
      row.errorMessage = 'No se puede eliminar esta serie porque falta su identificador.';
      this.announcement = `No se pudo eliminar la serie ${row.setNumber} de ${slide.name}.`;
      this.cdr.markForCheck();
      return;
    }

    row.errorMessage = null;
    this.deleteSet(slide, row);
  }

  /**
   * Ejecuta el `DELETE` real sin body ni params. La fila permanece completada y
   * visible hasta el `200` (real o idempotente); solo entonces se retira, se
   * persiste `removed: true` (D5a), se recalcula el progreso, se anuncia y se
   * mueve el foco. Un error nunca se interpreta como borrado.
   */
  private deleteSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): void {
    if (!this.canRequestDeleteSet(row)) {
      return;
    }

    const setId = row.setId as string;
    const neighbors = this.neighborSetNumbers(slide, row.setNumber);

    this.deletingSetKey = setRowKey(slide.exerciseId, row.setNumber);
    this.announcement = `Eliminando serie ${row.setNumber} de ${slide.name}…`;
    this.closeSetAction();
    this.syncTopbarContext();
    this.cdr.markForCheck();

    this.workoutService
      .deleteSet(this.workoutId, setId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.exercises = removeCompletedSet(
            this.exercises,
            slide.routineExerciseId,
            row.setNumber,
          );
          this.removedSets = this.dedupeRemovedSets([
            ...this.removedSets,
            { exerciseId: slide.exerciseId, setNumber: row.setNumber },
          ]);
          this.persistSession();

          if (this.currentSet === null) {
            this.enterExerciseComplete();
          }

          this.announcement = `Serie ${row.setNumber} de ${slide.name} eliminada.`;
          this.deletingSetKey = null;
          this.syncTopbarContext();
          this.focusAfterDelete(slide, neighbors);
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          const apiError = this.apiErrorService.normalize(error);
          this.handleDeleteError(apiError, slide, row);
          this.deletingSetKey = null;
          this.syncTopbarContext();
          this.cdr.markForCheck();
        },
      });
  }

  /**
   * Guardas comunes del borrado real: fila `completed`, `setId` y `workoutId`
   * válidos (nunca `Guid.Empty`) y una sola escritura en vuelo.
   */
  private canRequestDeleteSet(row: WorkoutSetRow): boolean {
    return (
      row.status === 'completed' &&
      this.hasUsableSetId(row.setId) &&
      this.deletingSetKey === null &&
      this.savingSetKey === null &&
      !this.finishing &&
      !this.workoutNotFound &&
      this.navigationError === null &&
      this.hasUsableWorkoutId()
    );
  }

  private hasUsableSetId(setId: string | null): setId is string {
    return (
      setId !== null && isGuid(setId) && setId.toLowerCase() !== EMPTY_GUID
    );
  }

  private hasUsableWorkoutId(): boolean {
    return (
      isGuid(this.workoutId) && this.workoutId.toLowerCase() !== EMPTY_GUID
    );
  }

  /**
   * Vecinos de la fila retirada (siguiente y anterior, en ese orden) para
   * reubicar el foco sin depender de un elemento eliminado.
   */
  private neighborSetNumbers(
    slide: WorkoutExerciseSlide,
    setNumber: number,
  ): number[] {
    const ordered = [...slide.sets]
      .sort((left, right) => left.setNumber - right.setNumber)
      .map((row) => row.setNumber);
    const position = ordered.indexOf(setNumber);
    if (position < 0) {
      return [];
    }

    return [ordered[position + 1], ordered[position - 1]].filter(
      (value): value is number => value !== undefined,
    );
  }

  private dedupeRemovedSets(
    sets: readonly { readonly exerciseId: string; readonly setNumber: number }[],
  ): Array<{ readonly exerciseId: string; readonly setNumber: number }> {
    const seen = new Set<string>();
    const result: Array<{ readonly exerciseId: string; readonly setNumber: number }> = [];

    for (const set of sets) {
      const key = setRowKey(set.exerciseId, set.setNumber);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      result.push(set);
    }

    return result;
  }

  /**
   * Mueve el foco al check del vecino (siguiente o anterior) o a «Finalizar».
   * Se ejecuta tras actualizar la vista, nunca sobre la fila eliminada.
   */
  private focusAfterDelete(
    slide: WorkoutExerciseSlide,
    neighbors: readonly number[],
  ): void {
    this.cdr.detectChanges();

    const shells = Array.from(
      this.document.querySelectorAll<HTMLElement>(
        '.workout-session__slide--active [data-set-key]',
      ),
    );

    for (const setNumber of neighbors) {
      const key = setRowKey(slide.exerciseId, setNumber);
      const shell = shells.find(
        (element) => element.getAttribute('data-set-key') === key,
      );
      const check = shell?.querySelector<HTMLButtonElement>('.workout-session__check');
      if (check !== null && check !== undefined && !check.disabled) {
        check.focus();
        return;
      }
    }

    const topbarAction = this.document.querySelector<HTMLButtonElement>(
      '.home-shell__action button',
    );
    if (topbarAction !== null && !topbarAction.disabled) {
      topbarAction.focus();
      return;
    }

    const addSet = this.document.querySelector<HTMLButtonElement>(
      '.workout-session__slide--active .workout-session__add-set button',
    );
    addSet?.focus();
  }

  /**
   * Mantiene el foco en el check de una fila que sigue en pantalla (p. ej. tras
   * desmarcarla). Se ejecuta después de actualizar la vista.
   */
  private focusSetCheck(slide: WorkoutExerciseSlide, setNumber: number): void {
    this.cdr.detectChanges();

    const key = setRowKey(slide.exerciseId, setNumber);
    const shells = Array.from(
      this.document.querySelectorAll<HTMLElement>(
        '.workout-session__slide--active [data-set-key]',
      ),
    );
    const shell = shells.find(
      (element) => element.getAttribute('data-set-key') === key,
    );
    const check = shell?.querySelector<HTMLButtonElement>('.workout-session__check');
    check?.focus();
  }

  /** Fila que está registrándose ahora mismo, si pertenece al slide activo. */
  private inFlightRow(): WorkoutSetRow | null {
    if (this.savingSetKey === null) {
      return null;
    }

    const slide = this.activeExercise;
    return (
      slide?.sets.find(
        (row) => setRowKey(slide.exerciseId, row.setNumber) === this.savingSetKey,
      ) ?? null
    );
  }

  private isInFlight(slide: WorkoutExerciseSlide, row: WorkoutSetRow): boolean {
    return this.savingSetKey === setRowKey(slide.exerciseId, row.setNumber);
  }

  private isCurrentSet(slide: WorkoutExerciseSlide, row: WorkoutSetRow): boolean {
    return (
      this.isActiveExercise(slide) && this.currentSet?.setNumber === row.setNumber
    );
  }

  /** El slide pertenece al ejercicio actualmente visible. */
  private isActiveExercise(slide: WorkoutExerciseSlide): boolean {
    return slide.routineExerciseId === this.activeExercise?.routineExerciseId;
  }

  /**
   * Siguiente número libre del ejercicio: máximo de filas actuales + 1, sin
   * reutilizar números de series eliminadas en local (evita que la marca
   * `removed` oculte la fila añadida al recargar).
   */
  private nextAvailableSetNumber(exerciseId: string): number {
    const next = nextSetNumber(this.exercises, exerciseId);
    const removedMax = this.removedSets
      .filter((set) => set.exerciseId === exerciseId)
      .reduce((max, set) => Math.max(max, set.setNumber), 0);

    return Math.max(next, removedMax + 1);
  }

  /** Inicia la preparación de 30 s para la serie actual. */
  private startPrep(announce: boolean): void {
    if (this.currentSet === null) {
      this.enterExerciseComplete();
      return;
    }

    this.stopTimer();
    this.phase = 'prep';
    this.prepRemainingMs = PREP_SECONDS * 1000;
    this.timerDeadline = Date.now() + this.prepRemainingMs;
    this.executionStartedAtMs = 0;
    this.elapsedMs = 0;
    this.restFinishedMessage = '';
    this.startTicker();

    if (announce) {
      this.announcement = 'Prepárate. La serie empieza en 30 segundos.';
    }
    this.cdr.markForCheck();
  }

  /** Arranca la ejecución de la serie actual y fija su `startedAt` real. */
  private beginExecution(): void {
    const slide = this.activeExercise;
    const row = this.currentSet;

    if (slide === null || row === null) {
      this.enterExerciseComplete();
      return;
    }

    this.stopTimer();
    this.phase = 'executing';
    this.executionStartedAtMs = Date.now();
    this.elapsedMs = 0;
    this.updateRow(slide.routineExerciseId, row.setNumber, {
      startedAt: new Date(this.executionStartedAtMs).toISOString(),
    });
    this.startTicker();
    this.announcement = `Serie ${row.setNumber} en ejecución.`;
    this.cdr.markForCheck();
  }

  /** Inicia el descanso del ejercicio; con 0 s pasa directo a la ejecución. */
  private startRest(seconds: number): void {
    const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.trunc(seconds)) : 0;
    const duration = safeSeconds * 1000;

    this.stopTimer();
    this.phase = 'rest';
    this.restFinishedMessage = '';
    this.restRemainingMs = duration;

    if (duration <= 0) {
      this.finishRest(false, 'Sin descanso.');
      return;
    }

    this.timerDeadline = Date.now() + duration;
    this.startTicker();
    this.announcement = `Descanso de ${safeSeconds} segundos.`;
    this.cdr.markForCheck();
  }

  /**
   * Reanuda un descanso pausado (p. ej. tras fallar el registro de una serie
   * marcada durante el descanso) conservando el remanente que quedaba.
   */
  private resumeRest(remainingMs: number): void {
    this.stopTimer();
    this.phase = 'rest';
    this.restRemainingMs = Math.max(0, remainingMs);
    this.timerDeadline = Date.now() + this.restRemainingMs;
    this.startTicker();
    this.cdr.markForCheck();
  }

  /**
   * Cierra el descanso: beep opcional, mensaje visible y ejecución automática
   * de la siguiente serie pendiente (o ejercicio completado).
   */
  private finishRest(beep: boolean, message: string): void {
    this.stopTimer();

    if (beep) {
      this.restBeep.play();
    }

    this.restRemainingMs = 0;
    this.restFinishedMessage = message;

    const next = this.currentSet;
    if (next === null) {
      this.enterExerciseComplete();
      this.announcement = `${message} Ejercicio completado.`;
      return;
    }

    this.beginExecution();
    this.announcement = `${message} Serie ${next.setNumber} en ejecución.`;
  }

  private enterExerciseComplete(): void {
    this.stopTimer();
    this.phase = 'exerciseComplete';
    this.prepRemainingMs = PREP_SECONDS * 1000;
    this.restRemainingMs = 0;
    this.executionStartedAtMs = 0;
    this.elapsedMs = 0;
    this.announcement = 'Ejercicio completado. Desliza al siguiente ejercicio.';
    this.cdr.markForCheck();
  }

  private startTicker(): void {
    this.stopTimer();
    this.timerId = setInterval(() => this.onTick(), TIMER_INTERVAL_MS);
  }

  private stopTimer(): void {
    if (this.timerId === null) {
      return;
    }

    clearInterval(this.timerId);
    this.timerId = null;
  }

  /** Tick de 250 ms con corrección por `Date.now()` (sin deriva). */
  private onTick(): void {
    const now = Date.now();

    if (this.phase === 'prep') {
      this.prepRemainingMs = Math.max(0, this.timerDeadline - now);
      if (this.prepRemainingMs <= 0) {
        this.beginExecution();
        return;
      }
    } else if (this.phase === 'rest') {
      this.restRemainingMs = Math.max(0, this.timerDeadline - now);
      if (this.restRemainingMs <= 0) {
        this.finishRest(true, 'Se terminó el tiempo de descanso.');
        return;
      }
    } else if (this.phase === 'executing') {
      this.elapsedMs = Math.max(0, now - this.executionStartedAtMs);
    } else {
      return;
    }

    this.cdr.markForCheck();
  }

  /** Sufijo de anuncio que describe la fase actual sin inundar el `aria-live`. */
  private phaseAnnouncementSuffix(): string {
    switch (this.phase) {
      case 'prep':
        return ' Prepárate: la serie empieza en 30 segundos.';
      case 'executing':
        return ` Serie ${this.currentSetNumber} en ejecución.`;
      case 'rest':
        return ` Descanso de ${Math.ceil(this.restRemainingMs / 1000)} segundos.`;
      case 'exerciseComplete':
        return ' Ejercicio completado.';
      default:
        return '';
    }
  }

  /**
   * Corrige reps/kg de una serie ya registrada con `PUT` (reemplazo completo).
   * Mantiene `completed`; si el guardado falla restaura los valores anteriores
   * y no permite otra petición en vuelo.
   */
  private commitCompletedSetField(
    slide: WorkoutExerciseSlide,
    row: WorkoutSetRow,
    field: SetField,
    input: HTMLInputElement,
  ): void {
    if (row.status !== 'completed') {
      return;
    }

    if (
      this.areSetInputsDisabled(row) &&
      (this.savingSetKey !== null || this.deletingSetKey !== null)
    ) {
      input.value = String(row[field]);
      return;
    }

    if (
      this.deletingSetKey !== null ||
      this.finishing ||
      this.workoutNotFound ||
      this.navigationError !== null
    ) {
      input.value = String(row[field]);
      return;
    }

    const value = input.value.trim() === '' ? Number.NaN : Number(input.value);
    const valid = field === 'repetitions' ? isValidRepetitions(value) : isValidWeight(value);

    if (!valid) {
      row.errorMessage =
        field === 'repetitions'
          ? 'Las repeticiones deben ser un número entero mayor que 0.'
          : 'El peso debe ser un número mayor o igual que 0.';
      input.value = String(row[field]);
      this.cdr.markForCheck();
      return;
    }

    const previous = { repetitions: row.repetitions, weight: row.weight };
    if (value === row[field]) {
      row.errorMessage = null;
      input.value = String(row[field]);
      this.cdr.markForCheck();
      return;
    }

    if (row.setId === null || !isGuid(row.setId)) {
      row.errorMessage = 'No se puede actualizar esta serie porque falta su identificador.';
      input.value = String(row[field]);
      this.cdr.markForCheck();
      return;
    }

    row.errorMessage = null;
    if (field === 'repetitions') {
      row.repetitions = value;
    } else {
      row.weight = value;
    }
    this.savingSetKey = setRowKey(slide.exerciseId, row.setNumber);
    this.syncTopbarContext();
    const payload = buildUpdatePayload(slide, row);
    const setId = row.setId;
    this.cdr.markForCheck();

    this.workoutService
      .updateSet(this.workoutId, setId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.updateRow(slide.routineExerciseId, row.setNumber, {
            status: 'completed',
            weight: payload.weight,
            repetitions: payload.repetitions,
            startedAt: payload.startedAt,
            finishedAt: payload.finishedAt,
            errorMessage: null,
          });
          this.announcement = `Serie ${row.setNumber} de ${slide.name} actualizada.`;
          this.persistSession();
          this.savingSetKey = null;
          this.syncTopbarContext();
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          const apiError = this.apiErrorService.normalize(error);
          const message = this.rowErrorMessage(apiError);

          this.updateRow(slide.routineExerciseId, row.setNumber, {
            status: 'completed',
            weight: previous.weight,
            repetitions: previous.repetitions,
            errorMessage: message || null,
          });

          this.handleWorkoutScopeError(apiError);
          this.announcement = `No se pudo actualizar la serie ${row.setNumber} de ${slide.name}.`;
          this.savingSetKey = null;
          this.syncTopbarContext();
          this.cdr.markForCheck();
        },
      });
  }

  /** Guardas comunes del swipe de eliminación de una fila pendiente. */
  private setActionsAvailable(): boolean {
    return (
      this.savingSetKey === null &&
      this.deletingSetKey === null &&
      !this.finishing &&
      this.navigationError === null &&
      !this.workoutNotFound
    );
  }

  /** Valida reps (entero > 0) y peso (≥ 0) antes del `POST`. */
  private validateSetValues(row: WorkoutSetRow): string | null {
    if (!isValidRepetitions(row.repetitions)) {
      return 'Las repeticiones deben ser un número entero mayor que 0.';
    }
    if (!isValidWeight(row.weight)) {
      return 'El peso debe ser un número mayor o igual que 0.';
    }
    return null;
  }

  /** Errores que afectan al entrenamiento (404/409 no activo) y aviso de negocio. */
  private handleWorkoutScopeError(apiError: ApiError): void {
    if (apiError.kind === 'business') {
      this.alertService.showBusiness(apiError);
    }
    if (apiError.kind === 'notFound') {
      this.workoutNotFound = true;
    }

    const inactiveWorkout =
      apiError.status === 409 && /no est[aá] activo/i.test(apiError.message);

    if (apiError.status === 404 || inactiveWorkout) {
      // El entrenamiento dejó de existir o ya no está activo: el banner y el
      // puntero local dejan de ser válidos. Un 409 duplicado no lo invalida.
      this.stopTimer();
      this.activeWorkoutService.clear(this.workoutId);
    }
    if (inactiveWorkout) {
      this.activeWorkoutService
        .refresh()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe();
    }
  }

  /**
   * Errores del `DELETE` de una serie. No duplica canales: `validation` inline,
   * `business` con `showBusiness`, `notFound` invalida la sesión y
   * `server`/`network`/`unknown` los pinta el canal global del interceptor.
   * En todos la fila permanece completada y `deletingSetKey` se limpia fuera.
   */
  private handleDeleteError(
    apiError: ApiError,
    slide: WorkoutExerciseSlide,
    row: WorkoutSetRow,
  ): void {
    if (apiError.kind === 'validation') {
      this.updateRow(slide.routineExerciseId, row.setNumber, {
        errorMessage: this.rowErrorMessage(apiError) || null,
      });
    }

    this.handleWorkoutScopeError(apiError);
    this.announcement =
      `No se pudo eliminar la serie ${row.setNumber} de ${slide.name}.`;
  }

  private closeSetAction(): void {
    if (this.openSetKey === null) {
      return;
    }
    this.openSetKey = null;
    this.cdr.markForCheck();
  }

  /** Cierra la acción si el foco/puntero no está dentro de la fila abierta. */
  private closeOpenSetOnOutsideTarget(target: EventTarget | null): void {
    if (this.openSetKey === null) {
      return;
    }

    const element = target instanceof Element ? target : null;
    const shell = element?.closest('.workout-session__set-shell') ?? null;
    if (shell?.getAttribute('data-set-key') === this.openSetKey) {
      return;
    }

    this.openSetKey = null;
    this.cdr.markForCheck();
  }

  private cancelSetGesture(): void {
    this.setPointerId = null;
    this.setSwipeKey = null;
    this.setSwipeOffset = 0;
    this.setAxis = 'none';
    this.setClaimed = false;
    this.cdr.markForCheck();
  }

  private releaseSetPointer(event: PointerEvent): void {
    const element = event.currentTarget as HTMLElement | null;
    if (element?.hasPointerCapture?.(event.pointerId)) {
      element.releasePointerCapture(event.pointerId);
    }
  }

  /**
   * Limita el arrastre al ancho del carrusel y aplica resistencia en los
   * extremos para que no se pueda salir de la lista de ejercicios.
   */
  private clampCarouselOffset(dx: number): number {
    let offset = Math.max(-this.dragLimit, Math.min(this.dragLimit, dx));
    if (this.activeIndex === 0 && offset > 0) {
      offset *= 0.35;
    }
    if (this.activeIndex === this.exercises.length - 1 && offset < 0) {
      offset *= 0.35;
    }
    return offset;
  }

  openFinishModal(): void {
    if (
      this.finishing ||
      this.discarding ||
      this.savingSetKey !== null ||
      this.deletingSetKey !== null
    ) {
      return;
    }

    this.finishError = '';
    this.finishModalOpen = true;
    this.cdr.markForCheck();
  }

  closeFinishModal(): void {
    if (this.finishing || this.discarding) {
      return;
    }

    this.finishModalOpen = false;
    this.cdr.markForCheck();
  }

  /** `Escape`, overlay o Cancelar: durante `finishing` se ignora. */
  onFinishModalClosed(): void {
    this.closeFinishModal();
  }

  /** Una sola `PATCH` sin body por confirmación; nunca sin modal previo. */
  confirmFinish(): void {
    if (
      this.finishing ||
      this.discarding ||
      this.savingSetKey !== null ||
      this.deletingSetKey !== null
    ) {
      return;
    }

    this.finishing = true;
    this.finishError = '';
    this.syncTopbarContext();
    this.cdr.markForCheck();

    this.workoutService
      .finishWorkout(this.workoutId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.finishing = false;
          this.finishModalOpen = false;
          this.stopTimer();
          this.restBeep.dispose();
          this.clearSession();
          this.activeWorkoutService.clear(this.workoutId);
          this.cdr.markForCheck();

          const state: WorkoutSummaryNavigationState = {
            routineName: this.routineName,
          };
          void this.router.navigate(
            ['/workouts', this.workoutId, 'summary'],
            { state },
          );
        },
        error: (error: unknown) => this.handleFinishError(error),
      });
  }

  /**
   * Descarta el entrenamiento activo con un único `DELETE /api/workouts/{id}`:
   * el backend borra el workout y todas sus series en una transacción. La
   * sesión local se libera solo después del `200`.
   */
  discardWorkout(): void {
    if (
      this.finishing ||
      this.discarding ||
      this.savingSetKey !== null ||
      this.deletingSetKey !== null
    ) {
      return;
    }

    this.discarding = true;
    this.finishError = '';
    this.syncTopbarContext();
    this.cdr.markForCheck();

    this.workoutService
      .deleteWorkout(this.workoutId, skipGlobalErrorAlert())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.completeDiscard(),
        error: (error: unknown) => this.handleDiscardError(error),
      });
  }

  private completeDiscard(): void {
    this.discarding = false;
    this.finishModalOpen = false;
    this.stopTimer();
    this.restBeep.dispose();
    this.clearSession();
    this.activeWorkoutService.clear(this.workoutId);
    this.syncTopbarContext();
    this.cdr.markForCheck();
    void this.alertService
      .showSuccess('Entrenamiento descartado.', 'Entrenamiento descartado')
      .then(() => this.navigateToRoutines());
  }

  private handleDiscardError(error: unknown): void {
    const apiError = this.apiErrorService.normalize(error);

    // Un `404` significa que el workout ya no existe: el descarte es
    // idempotente y la sesión local puede liberarse igualmente.
    if (apiError.status === 404) {
      this.completeDiscard();
      return;
    }

    this.discarding = false;
    this.syncTopbarContext();
    this.cdr.markForCheck();

    // Si el entrenamiento ya no está activo, no hay nada más que descartar:
    // se libera igualmente la sesión local para no bloquear al usuario.
    if (
      apiError.kind === 'business' &&
      (apiError.status === 400 || apiError.status === 409)
    ) {
      this.finishModalOpen = false;
      this.stopTimer();
      this.restBeep.dispose();
      this.clearSession();
      this.activeWorkoutService.clear(this.workoutId);
      this.cdr.markForCheck();
      this.alertService.showBusiness(apiError);
      this.navigateWhenNoAlert();
      return;
    }

    this.finishError =
      'No se pudo descartar el entrenamiento. Revisa la conexión e inténtalo de nuevo.';
    this.cdr.markForCheck();
  }

  private handleFinishError(error: unknown): void {
    const apiError = this.apiErrorService.normalize(error);

    this.finishing = false;
    this.finishModalOpen = false;
    this.syncTopbarContext();
    this.cdr.markForCheck();

    if (apiError.kind === 'business') {
      this.alertService.showBusiness(apiError);

      if (apiError.status === 400) {
        // Doble finalización: no hay éxito; se limpia y se vuelve tras la alerta.
        this.stopTimer();
        this.restBeep.dispose();
        this.clearSession();
        this.activeWorkoutService.clear(this.workoutId);
        this.navigateWhenNoAlert();
      }
      return;
    }

    if (apiError.kind === 'validation') {
      this.finishError =
        apiError.errors.length > 0 ? apiError.errors.join(' · ') : apiError.message;
      this.cdr.markForCheck();
      return;
    }

    if (apiError.kind === 'notFound') {
      // El modal global ya informa; se vuelve a rutinas al cerrarlo.
      this.activeWorkoutService.clear(this.workoutId);
      this.navigateWhenNoAlert();
    }
    // 401 (logout del interceptor), 500, red y desconocido: permanecer sin
    // limpiar el estado local y permitir reintentar.
  }

  /**
   * Consulta en segundo plano las últimas series finalizadas de todos los
   * ejercicios de la rutina (una sola petición, ids distintos). Si falla, la
   * sesión sigue sin referencias: no hay spinner, alerta global ni error visible.
   */
  private loadLatestExecutions(): void {
    const exerciseIds = [
      ...new Set(this.exercises.map((slide) => slide.exerciseId)),
    ];

    if (exerciseIds.length === 0) {
      this.lastExecutions = new Map();
      return;
    }

    this.exerciseService
      .getLatestExecutions(exerciseIds)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          const byExercise = new Map(
            items.map((item) => [item.exerciseId, item.sets]),
          );
          this.lastExecutions = byExercise;
          const wasComplete = this.phase === 'exerciseComplete';
          const withoutRemoved = new Map(
            [...byExercise].map(([exerciseId, sets]) => [
              exerciseId,
              sets.filter(
                (set) =>
                  !this.removedSets.some(
                    (removed) =>
                      removed.exerciseId === exerciseId &&
                      removed.setNumber === set.setNumber,
                  ),
              ),
            ] as const),
          );
          this.exercises = applyLastExecutionSets(
            this.exercises,
            withoutRemoved,
          );
          this.applyLastExecutionValues(byExercise);

          // Si las series extra llegaron cuando el ejercicio ya estaba
          // completado, la nueva pendiente reanuda la preparación.
          if (wasComplete && this.currentSet !== null) {
            this.startPrep(false);
          }

          this.persistSession();
          this.cdr.markForCheck();
        },
        error: () => {
          this.lastExecutions = new Map();
          this.cdr.markForCheck();
        },
      });
  }

  /**
   * Aplica los valores de la última ejecución a las series pendientes.
   *
   * - En las **series extra** (`added`), que no vienen de la rutina, copia el
   *   peso y las repeticiones de la última vez que se hizo ese `setNumber`.
   * - En las series configuradas por la rutina, precarga el peso y las
   *   repeticiones de la última ejecución **solo cuando superan** a los de la
   *   rutina y la fila sigue intacta. Nunca reduce un valor ni pisa una serie
   *   completada o ya registrada.
   */
  private applyLastExecutionValues(
    byExercise: ReadonlyMap<string, readonly ExerciseExecutionSet[]>,
  ): void {
    this.exercises = this.exercises.map((slide) => {
      const lastSets = byExercise.get(slide.exerciseId);
      if (lastSets === undefined || lastSets.length === 0) {
        return slide;
      }

      let changed = false;
      const sets = slide.sets.map((row) => {
        if (row.status !== 'pending' || row.setId !== null) {
          return row;
        }

        const last = lastSets.find(
          (set) => set.setNumber === row.setNumber,
        );
        if (last === undefined) {
          return row;
        }

        if (row.added === true) {
          const weight = isValidWeight(last.weight)
            ? last.weight
            : row.weight;
          const repetitions = isValidRepetitions(last.repetitions)
            ? last.repetitions
            : row.repetitions;

          if (weight === row.weight && repetitions === row.repetitions) {
            return row;
          }

          changed = true;
          return { ...row, weight, repetitions };
        }

        let next = row;

        if (row.weight === slide.weight && last.weight > slide.weight) {
          next = { ...next, weight: last.weight };
        }

        if (
          row.repetitions === slide.repetitions &&
          isValidRepetitions(last.repetitions) &&
          last.repetitions > slide.repetitions
        ) {
          next = { ...next, repetitions: last.repetitions };
        }

        if (next !== row) {
          changed = true;
        }

        return next;
      });

      return changed ? { ...slide, sets } : slide;
    });
  }

  private applyExercises(
    list: readonly RoutineExercise[],
    persisted: WorkoutSessionState | null,
  ): void {
    const slides = buildSlides(list);
    const matching =
      persisted !== null && persisted.routineId === this.routineId ? persisted : null;

    this.restoredFromStorage = matching !== null;
    this.removedSets =
      matching === null
        ? []
        : matching.sets
            .filter((set) => set.removed === true)
            .map((set) => ({ exerciseId: set.exerciseId, setNumber: set.setNumber }));
    this.exercises = applyPersistedMarks(slides, matching);
    const restoredIndex =
      matching === null ? null : validExerciseIndex(matching.currentExerciseIndex, this.exercises.length);
    this.activeIndex = restoredIndex ?? 0;
    this.routineName = this.routineName || list[0]?.routine || 'Entrenamiento';
    this.startedAtLocal = matching?.startedAtLocal ?? this.startedAtLocal;
    this.loading = false;
    this.loadError = false;
    this.loadLatestExecutions();

    if (this.exercises.length > 0) {
      if (this.currentSet !== null) {
        this.startPrep(false);
      } else {
        this.enterExerciseComplete();
      }
      this.announceExercise();
    } else {
      this.stopTimer();
    }

    // Entrada inicial (o sobrescritura de la previa de esta misma sesión).
    this.persistSession();
    this.syncTopbarContext();
    this.cdr.markForCheck();
  }

  private announceExercise(): void {
    const slide = this.activeExercise;
    if (slide === null) {
      return;
    }

    this.announcement =
      `Ejercicio ${this.activeIndex + 1} de ${this.exercises.length}: ${slide.name}.` +
      this.phaseAnnouncementSuffix();
  }

  private updateRow(
    routineExerciseId: string,
    setNumber: number,
    patch: Partial<
      Pick<
        WorkoutSetRow,
        | 'status'
        | 'setId'
        | 'errorMessage'
        | 'weight'
        | 'repetitions'
        | 'startedAt'
        | 'finishedAt'
      >
    >,
  ): void {
    this.exercises = this.exercises.map((slide) =>
      slide.routineExerciseId === routineExerciseId
        ? {
            ...slide,
            sets: slide.sets.map((row) =>
              row.setNumber === setNumber ? { ...row, ...patch } : row,
            ),
          }
        : slide,
    );
  }

  /** Mensaje inline solo para errores que no pinta el canal global. */
  private rowErrorMessage(apiError: ApiError): string {
    if (apiError.kind === 'validation') {
      return apiError.errors.length > 0 ? apiError.errors.join(' · ') : apiError.message;
    }
    if (apiError.kind === 'business') {
      return apiError.message;
    }
    return '';
  }

  private persistSession(): void {
    if (!isGuid(this.workoutId) || !isGuid(this.routineId)) {
      return;
    }

    writeWorkoutSession({
      workoutId: this.workoutId,
      routineId: this.routineId,
      routineName: this.routineName,
      startedAtLocal: this.startedAtLocal,
      currentExerciseIndex: this.activeIndex,
      sets: [
        ...sessionSetStates(this.exercises),
        ...this.removedSets.map((set) =>
          removedSetState(set.exerciseId, set.setNumber),
        ),
      ],
    });
  }

  private clearSession(): void {
    clearWorkoutSession(this.workoutId);
  }

  /** Navega a `/routines` cuando no hay alerta visible (o al cerrarse). */
  private navigateWhenNoAlert(): void {
    this.alertService.alert$
      .pipe(
        filter((alert) => alert === null),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.navigateToRoutines());
  }

  private navigateToRoutines(): void {
    void this.router.navigate(['/routines']);
  }

  private resetGesture(): void {
    this.dragging = false;
    this.axis = 'none';
    this.pointerId = null;
    this.carouselOffset = 0;
    this.cdr.markForCheck();
  }

  private releasePointer(event: PointerEvent): void {
    const element = event.currentTarget as HTMLElement | null;
    if (element?.hasPointerCapture?.(event.pointerId)) {
      element.releasePointerCapture(event.pointerId);
    }
  }

  private readHistoryState(): WorkoutSessionNavigationState | null {
    const state: unknown = this.document.defaultView?.history.state;
    return typeof state === 'object' && state !== null
      ? (state as WorkoutSessionNavigationState)
      : null;
  }

  /** Publica el contexto D7 una sola vez y conserva el token de propiedad. */
  private publishTopbarContext(): void {
    if (this.topbarToken !== null) {
      return;
    }
    this.topbarToken = this.topbarContext.setContext(this.buildTopbarContext());
  }

  /**
   * Actualiza título, subtítulo y estado de «Terminar» sin recrear el contexto
   * ni mover el foco. Solo actúa si esta pantalla sigue siendo la propietaria.
   */
  private syncTopbarContext(): void {
    if (this.topbarToken === null) {
      return;
    }
    this.topbarContext.update(this.topbarToken, this.buildTopbarContext());
  }

  private buildTopbarContext(): TopbarContext {
    const title = this.routineName.trim();
    const total = this.exercises.length;

    return {
      title: title.length > 0 ? title : 'Entrenamiento',
      subtitle:
        total > 0 ? `Ejercicio ${this.activeIndex + 1} de ${total}` : undefined,
      action: {
        label: 'Terminar',
        ariaLabel: 'Terminar entrenamiento',
        disabled: !this.canFinish,
        run: () => this.openFinishModal(),
      },
      hideGlobalActions: true,
    };
  }

  private clearTopbarContext(): void {
    if (this.topbarToken === null) {
      return;
    }
    this.topbarContext.clear(this.topbarToken);
    this.topbarToken = null;
  }
}
