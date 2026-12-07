import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { skipGlobalErrorAlert } from '../../../core/errors/alert-context';
import { AlertService } from '../../../core/errors/alert.service';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import {
  WorkoutDetailNavigationState,
  WorkoutExerciseDetail,
  WorkoutSummary,
} from '../../../core/models/workout.model';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { WorkoutService } from '../../../core/services/workout.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import {
  formatDuration,
  formatStartedAt,
} from '../workout-history/workout-history.helpers';
import { formatStatus, isGuid } from './workout-detail.helpers';
import { WorkoutExerciseAnimationComponent } from '../workout-session/workout-exercise-animation/workout-exercise-animation.component';
import { WorkoutSeriesListComponent } from './workout-series-list/workout-series-list.component';

/** Desplazamiento horizontal mínimo para cambiar de ejercicio (48 px). */
const SWIPE_THRESHOLD = 48;

/** Movimiento mínimo para decidir el eje del gesto. */
const AXIS_THRESHOLD = 8;

type WorkoutDetailPhase =
  | 'loading'
  | 'ready'
  | 'empty'
  | 'error'
  | 'notFound'
  | 'invalidId';

/**
 * Detalle de ejercicios y series de un entrenamiento — ANG-018 (D1b/D5a).
 *
 * Pantalla de **solo lectura** en `/workouts/{workoutId}/details`. Consume una
 * única vez al entrar `GET /api/workouts/{id}/exercises` y publica en la topbar
 * global el título y la meta del `WorkoutSummary` recibido por navegación (o un
 * título genérico si no hay estado) junto con el volver al historial. El
 * contenido es un carrusel con un ejercicio por slide y sus series.
 *
 * No hay escrituras, ni check, ni edición, ni temporizador, ni finalizar, ni
 * eliminación: no toca `ActiveWorkoutService`, `sessionStorage` ni
 * `localStorage`. Las respuestas tardías se descartan con `requestGeneration`.
 */
@Component({
  selector: 'app-workout-detail',
  standalone: true,
  imports: [
    RouterLink,
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    WorkoutExerciseAnimationComponent,
    WorkoutSeriesListComponent,
  ],
  templateUrl: './workout-detail.component.html',
  styleUrl: './workout-detail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutDetailComponent implements OnInit, AfterViewInit {
  workoutId = '';
  summary: WorkoutSummary | null = null;
  returnQuery: Readonly<Record<string, string>> | null = null;
  focusWorkoutId: string | null = null;
  /**
   * `pageSize` calibrado del historial recibido por navegación; se devuelve en
   * «Volver» para no reiniciar la calibración al montar el historial (D-01).
   */
  returnPageSize: number | null = null;
  /**
   * Dimensiones reales del contenedor con las que se calibró `returnPageSize`;
   * se devuelven con él para que el historial conserve el tamaño solo si el
   * layout no cambió mientras se veía el detalle (D-01).
   */
  returnPageSizeLayout: { width: number; height: number } | null = null;

  phase: WorkoutDetailPhase = 'loading';
  exercises: WorkoutExerciseDetail[] = [];
  activeIndex = 0;
  announcement = '';
  errorTitle = '';
  errorMessage = '';

  /** Desplazamiento visual del track mientras se arrastra. */
  carouselOffset = 0;
  dragging = false;

  private requestGeneration = 0;
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private axis: 'none' | 'horizontal' | 'vertical' = 'none';
  private dragLimit = 360;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly workoutService = inject(WorkoutService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly alertService = inject(AlertService);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.workoutId = (params.get('workoutId') ?? '').trim();
        this.applyNavigationState(this.readNavigationState());
        this.load();
      });
  }

  ngOnInit(): void {
    // El título, la fecha/estado y el volver viven en la franja global, igual
    // que en las pantallas de rutinas y en el historial.
    const token = this.topbarContext.setContext({
      title: this.pageTitle,
      subtitle: this.metaLabel,
      backLabel: 'Volver al historial',
      backAction: () => this.onBack(),
    });
    this.destroyRef.onDestroy(() => this.topbarContext.clear(token));
  }

  ngAfterViewInit(): void {
    this.focusTitle();
  }

  // ---------- Derivados de cabecera ----------

  get hasSummary(): boolean {
    return this.summary !== null;
  }

  get pageTitle(): string {
    const name = (this.summary?.routineName ?? '').trim();
    return name.length > 0 ? name : 'Detalle del entrenamiento';
  }

  get statusLabel(): string {
    return this.summary === null ? '' : formatStatus(this.summary);
  }

  get startedAtLabel(): string {
    return this.summary === null ? '' : formatStartedAt(this.summary.startedAt);
  }

  /** Solo en finalizados y si el resumen trae duración; nunca se estima. */
  get durationLabel(): string {
    if (this.summary === null || this.summary.status === 0) {
      return '';
    }

    return formatDuration(this.summary.durationSeconds);
  }

  /** Fecha, estado y duración para el subtítulo de la topbar. */
  get metaLabel(): string | undefined {
    if (this.summary === null) {
      return undefined;
    }

    const parts = [
      this.startedAtLabel,
      this.statusLabel,
      this.durationLabel,
    ].filter((part) => part.length > 0);

    return parts.length > 0 ? parts.join(' · ') : undefined;
  }

  /** Estado de foco/página que acompaña al volver al historial. */
  private get backState(): Readonly<Record<string, unknown>> | undefined {
    const state: Record<string, unknown> = {};

    if (this.focusWorkoutId !== null) {
      state['focusWorkoutId'] = this.focusWorkoutId;
    }

    if (this.returnPageSize !== null) {
      state['pageSize'] = this.returnPageSize;

      if (this.returnPageSizeLayout !== null) {
        state['pageSizeLayout'] = this.returnPageSizeLayout;
      }
    }

    return Object.keys(state).length > 0 ? state : undefined;
  }

  // ---------- Derivados del carrusel ----------

  get totalExercises(): number {
    return this.exercises.length;
  }

  get activeExercise(): WorkoutExerciseDetail | null {
    return this.exercises[this.activeIndex] ?? null;
  }

  get showCarousel(): boolean {
    return this.phase === 'ready' && this.exercises.length > 0;
  }

  get carouselTransform(): string {
    const offset = this.carouselOffset;
    const operator = offset < 0 ? '-' : '+';
    return `translateX(calc(-${this.activeIndex * 100}% ${operator} ${Math.abs(offset)}px))`;
  }

  // ---------- Carga y estados ----------

  /** Una petición por entrada o reintento; invalida cualquier respuesta previa. */
  load(): void {
    const generation = ++this.requestGeneration;
    this.cancelGesture();
    this.exercises = [];
    this.activeIndex = 0;
    this.errorTitle = '';
    this.errorMessage = '';

    if (!isGuid(this.workoutId)) {
      this.phase = 'invalidId';
      this.errorTitle = 'El identificador del entrenamiento no es válido';
      this.announcement = this.errorTitle;
      this.cdr.markForCheck();
      return;
    }

    this.phase = 'loading';
    this.announcement = 'Cargando el detalle del entrenamiento…';
    this.cdr.markForCheck();

    this.workoutService
      .getWorkoutExercises(this.workoutId, skipGlobalErrorAlert())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          if (generation !== this.requestGeneration) {
            return;
          }

          this.exercises = [...list];
          this.activeIndex = 0;
          this.phase = this.exercises.length > 0 ? 'ready' : 'empty';
          this.announcement = this.buildInitialAnnouncement();
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          if (generation !== this.requestGeneration) {
            return;
          }

          this.handleError(error);
        },
      });
  }

  // ---------- Volver ----------

  onBack(): void {
    void this.router.navigate(['/workouts'], {
      queryParams: this.returnQuery ?? {},
      state: this.backState,
    });
  }

  // ---------- Carrusel de solo lectura ----------

  /** Cambia de ejercicio con clamp 0..N-1, sin bucle, y anuncia la posición. */
  goTo(index: number): boolean {
    if (this.exercises.length === 0) {
      return false;
    }

    const target = Math.max(
      0,
      Math.min(this.exercises.length - 1, Math.trunc(index)),
    );

    if (target === this.activeIndex) {
      return false;
    }

    this.activeIndex = target;
    this.carouselOffset = 0;

    const slide = this.exercises[target];
    this.announcement = `Ejercicio ${target + 1} de ${this.exercises.length}: ${slide.exerciseName}.`;
    this.cdr.markForCheck();
    return true;
  }

  onCarouselKeydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.goTo(this.activeIndex + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.goTo(this.activeIndex - 1);
    }
  }

  onCarouselPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) {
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
        this.cancelGesture();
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
    this.cancelGesture();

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
    this.cancelGesture();
  }

  // ---------- Internos ----------

  private buildInitialAnnouncement(): string {
    if (this.exercises.length === 0) {
      return 'Este entrenamiento no tiene series registradas.';
    }

    const first = this.exercises[0];
    return `Ejercicio 1 de ${this.exercises.length}: ${first.exerciseName}.`;
  }

  private handleError(error: unknown): void {
    const apiError = this.apiErrorService.normalize(error);

    switch (apiError.kind) {
      case 'unauthorized':
        // El interceptor hace logout y navega a /auth/login.
        return;
      case 'notFound':
        this.phase = 'notFound';
        this.errorTitle = apiError.message || 'Entrenamiento no encontrado';
        this.errorMessage = '';
        break;
      case 'business':
        // Error de negocio (200 + success:false): inline con el mensaje real.
        this.phase = 'error';
        this.errorTitle = 'No pudimos cargar el detalle';
        this.errorMessage = apiError.message;
        break;
      default:
        // 500/red/desconocido: una sola alerta global y reintento inline.
        this.phase = 'error';
        this.errorTitle = 'No pudimos cargar el detalle';
        this.errorMessage = '';
        this.alertService.showError(apiError);
        break;
    }

    this.announcement = this.errorTitle;
    this.cdr.markForCheck();
  }

  private applyNavigationState(state: WorkoutDetailNavigationState | null): void {
    const raw = state as Record<string, unknown> | null;
    const summary = raw?.['summary'];
    const returnQuery = raw?.['returnQuery'];
    const focusWorkoutId = raw?.['focusWorkoutId'];
    const pageSize = raw?.['pageSize'];
    const pageSizeLayout = raw?.['pageSizeLayout'];

    this.summary = this.isCurrentSummary(summary) ? summary : null;
    this.returnQuery = this.normalizeReturnQuery(returnQuery);
    this.focusWorkoutId =
      typeof focusWorkoutId === 'string' && focusWorkoutId.length > 0
        ? focusWorkoutId
        : null;
    this.returnPageSize = this.normalizePageSize(pageSize);
    this.returnPageSizeLayout = this.normalizeLayout(pageSizeLayout);
  }

  /** Entero finito dentro de `1..100`; cualquier otro valor se descarta. */
  private normalizePageSize(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      return null;
    }

    return value >= 1 && value <= 100 ? value : null;
  }

  /** Dos dimensiones finitas mayores que cero; cualquier otro valor se descarta. */
  private normalizeLayout(
    value: unknown,
  ): { width: number; height: number } | null {
    if (typeof value !== 'object' || value === null) {
      return null;
    }

    const width = (value as Record<string, unknown>)['width'];
    const height = (value as Record<string, unknown>)['height'];

    if (
      typeof width !== 'number' ||
      !Number.isFinite(width) ||
      width <= 0 ||
      typeof height !== 'number' ||
      !Number.isFinite(height) ||
      height <= 0
    ) {
      return null;
    }

    return { width, height };
  }

  private isCurrentSummary(value: unknown): value is WorkoutSummary {
    if (typeof value !== 'object' || value === null) {
      return false;
    }

    const candidate = value as Partial<WorkoutSummary>;
    return (
      typeof candidate.id === 'string' &&
      candidate.id.toLowerCase() === this.workoutId.toLowerCase()
    );
  }

  private normalizeReturnQuery(
    value: unknown,
  ): Readonly<Record<string, string>> | null {
    if (typeof value !== 'object' || value === null) {
      return null;
    }

    const query: Record<string, string> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === 'string') {
        query[key] = entry;
      }
    }

    return Object.keys(query).length > 0 ? query : null;
  }

  private readNavigationState(): WorkoutDetailNavigationState | null {
    const raw: unknown =
      this.router.getCurrentNavigation()?.extras.state ??
      this.document.defaultView?.history.state;

    return typeof raw === 'object' && raw !== null
      ? (raw as WorkoutDetailNavigationState)
      : null;
  }

  private focusTitle(): void {
    const shellTitle = this.document.getElementById('home-shell-title');
    if (shellTitle !== null) {
      shellTitle.focus();
      return;
    }

    this.host.nativeElement
      .querySelector<HTMLElement>('.workout-detail')
      ?.focus();
  }

  private clampCarouselOffset(dx: number): number {
    if (this.activeIndex === 0 && dx > 0) {
      return 0;
    }

    if (this.activeIndex === this.exercises.length - 1 && dx < 0) {
      return 0;
    }

    return Math.max(-this.dragLimit, Math.min(this.dragLimit, dx));
  }

  private cancelGesture(): void {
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
}
