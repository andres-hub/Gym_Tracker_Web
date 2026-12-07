import { DOCUMENT, Location } from '@angular/common';
import { HttpContext, HttpParams } from '@angular/common/http';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';

import { skipGlobalErrorAlert } from '../../../core/errors/alert-context';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { PagedResult } from '../../../core/models/paged-result.model';
import {
  ActiveWorkout,
  WorkoutDetailNavigationState,
  WorkoutSummary,
} from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';
import { RoutineMusclesService } from '../../../core/services/routine-muscles.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { WorkoutService } from '../../../core/services/workout.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { InputComponent } from '../../../shared/components/input/input.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import {
  WorkoutHistoryCardAction,
  WorkoutHistoryCardComponent,
} from './workout-history-card/workout-history-card.component';
import {
  WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
  WORKOUT_HISTORY_RANGE_ERROR,
  WorkoutHistoryFilter,
  isActiveSummary,
  toApiRange,
} from './workout-history.helpers';
import {
  WorkoutHistoryUrlState,
  historyQuery,
  parseHistoryUrl,
} from './workout-history.url';

/** Ruta absoluta de la pantalla; las URLs compartibles parten de aquí. */
const HISTORY_PATH = '/workouts';

/**
 * Margen con el que el centinela se considera visible antes de tocar el final:
 * la siguiente página empieza a cargarse mientras el usuario aún tiene
 * contenido por delante.
 */
const SENTINEL_ROOT_MARGIN = '0px 0px 200px 0px';

type WorkoutHistoryPhase = 'loadingInitial' | 'ready' | 'errorInitial';

/** Lista vacía compartida por las tarjetas sin músculos resueltos. */
const NO_MUSCLES: readonly string[] = [];

/**
 * Historial de entrenamientos — ANG-017.
 *
 * Consume exclusivamente `GET /api/workouts` (`page`, `pageSize`, `from`, `to`)
 * y muestra **una tarjeta por entrenamiento** en una columna centrada.
 *
 * El desplazamiento se comporta igual que en el listado de rutinas: la región
 * de resultados tiene scroll propio en modo viewport y carga la página
 * siguiente al acercarse al centinela, acumulando las tarjetas en vez de
 * sustituirlas. En móvil el scroll es el del documento.
 *
 * `page` en la URL representa la última página cargada. Una entrada directa en
 * `page=N` carga las páginas 1..N para que la lista quede completa, y el scroll
 * infinito continúa desde N.
 *
 * No reordena, no calcula duraciones de activos, no crea endpoints ni DTO y no
 * escribe en `ActiveWorkoutService`: solo lee `active$`.
 */
@Component({
  selector: 'app-workout-history',
  standalone: true,
  imports: [
    RouterLink,
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    InputComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    WorkoutHistoryCardComponent,
  ],
  templateUrl: './workout-history.component.html',
  styleUrl: './workout-history.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutHistoryComponent implements AfterViewInit, OnDestroy {
  phase: WorkoutHistoryPhase = 'loadingInitial';
  /** Tarjetas acumuladas de todas las páginas cargadas. */
  items: WorkoutSummary[] = [];
  /** Músculos por nombre de rutina (clave normalizada) para la mascota. */
  readonly musclesByRoutineName = new Map<string, readonly string[]>();
  /** Última página cargada. */
  page = 1;
  totalPages = 0;
  totalCount = 0;

  /** Valor editable de los campos (día local `YYYY-MM-DD` o `''`). */
  filterFrom = '';
  filterTo = '';
  /** Mensaje inline de validación (rango o 400 real del backend). */
  filterError = '';
  /** Filtro realmente aplicado; solo cambia con una respuesta correcta. */
  applied: WorkoutHistoryFilter = { fromDay: null, toDay: null };

  /** Carga de página o filtro en vuelo conservando la lista previa. */
  loadingFilter = false;
  /** Carga inicial o reconstrucción completa en vuelo. */
  loadingInitial = true;
  /** Carga incremental de la página siguiente en vuelo. */
  loadingMore = false;
  /** La carga incremental falló: no se reintenta automáticamente. */
  paginationFailed = false;
  /** Entrenamiento activo global (solo lectura). */
  activeWorkout: ActiveWorkout | null = null;
  /** Región `aria-live` (contador, vacío y errores). */
  announcement = '';

  /** Tarjeta con el swipe de «Detalles» abierto (una sola) — ANG-018. */
  openDetailsId: string | null = null;

  /** Intención de foco al volver del detalle (`history.state`). */
  pendingFocusWorkoutId: string | null = null;

  private urlRangeInvalid = false;

  private lastSnapshot: WorkoutHistoryUrlState | null = null;
  private retrySnapshot: WorkoutHistoryUrlState | null = null;
  private requestGeneration = 0;
  private loadSubscription?: Subscription;

  private observer?: IntersectionObserver;
  private reobserveTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  /** Nombres de rutina cuyo glow se está resolviendo (evita duplicados). */
  private readonly loadingMuscleNames = new Set<string>();

  private readonly workoutService = inject(WorkoutService);
  private readonly routineMusclesService = inject(RoutineMusclesService);
  private readonly activeWorkoutService = inject(ActiveWorkoutService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly document = inject(DOCUMENT);

  @ViewChild('toInput') private toInput?: InputComponent;
  @ViewChild('results') private results?: ElementRef<HTMLElement>;
  @ViewChild('sentinel') private sentinel?: ElementRef<HTMLElement>;

  constructor() {
    const topbarToken = this.topbarContext.setContext({
      title: 'Entrenamientos',
    });
    this.destroyRef.onDestroy(() => this.topbarContext.clear(topbarToken));

    this.pendingFocusWorkoutId = this.readFocusWorkoutId();

    this.activeWorkoutService.active$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((active) => {
        this.activeWorkout = active;
        this.cdr.markForCheck();
      });

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.handleUrl(params));
  }

  ngAfterViewInit(): void {
    this.createObserver();
    this.observeSentinel();
    this.scheduleFocusReturn();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.cancelLoad();
    this.observer?.disconnect();
    this.observer = undefined;

    if (this.reobserveTimer !== undefined) {
      clearTimeout(this.reobserveTimer);
      this.reobserveTimer = undefined;
    }

    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  // ---------- Derivados de UI ----------

  /** El panel de filtro se oculta solo en el error inicial. */
  get showFilterPanel(): boolean {
    return this.phase !== 'errorInitial';
  }

  get hasAppliedFilter(): boolean {
    return this.applied.fromDay !== null || this.applied.toDay !== null;
  }

  get busy(): boolean {
    return this.loadingFilter || this.loadingInitial;
  }

  get showEmptyNoData(): boolean {
    return (
      this.phase === 'ready' &&
      !this.loadingFilter &&
      this.totalCount === 0 &&
      !this.hasAppliedFilter &&
      !this.urlRangeInvalid &&
      this.filterError.length === 0
    );
  }

  get showEmptyFiltered(): boolean {
    return (
      this.phase === 'ready' &&
      !this.loadingFilter &&
      this.totalCount === 0 &&
      this.hasAppliedFilter &&
      !this.urlRangeInvalid &&
      this.filterError.length === 0
    );
  }

  /** «Continuar» solo con la misma tarjeta activa y `routineId` resuelto (D3(a)). */
  canContinue(workout: WorkoutSummary): boolean {
    const active = this.activeWorkout;

    return (
      active !== null &&
      active.workoutId === workout.id &&
      active.routineId !== null &&
      isActiveSummary(workout)
    );
  }

  // ---------- Acciones de la tarjeta ----------

  /** Acción de swipe abierta para esta tarjeta (solo «Detalles») — ANG-018. */
  openActionFor(id: string): WorkoutHistoryCardAction | null {
    return this.openDetailsId === id ? 'details' : null;
  }

  /** Solo una tarjeta mantiene la acción abierta. */
  onOpenActionChange(
    id: string,
    action: WorkoutHistoryCardAction | null,
  ): void {
    if (action === null) {
      if (this.openDetailsId === id) {
        this.openDetailsId = null;
      }
      return;
    }

    this.openDetailsId = id;
  }

  /**
   * Abre el detalle de solo lectura con el resumen de la tarjeta, la query
   * actual del historial y la tarjeta de origen para restaurar el foco (D-02).
   */
  onDetails(workout: WorkoutSummary): void {
    this.openDetailsId = null;
    this.rememberReturnFocus(workout.id);
    const returnQuery = historyQuery({
      page: this.page,
      fromDay: this.applied.fromDay,
      toDay: this.applied.toDay,
    });
    const state: WorkoutDetailNavigationState = {
      summary: workout,
      returnQuery,
      focusWorkoutId: workout.id,
    };

    void this.router.navigate(['/workouts', workout.id, 'details'], { state });
  }

  onContinue(workout: WorkoutSummary): void {
    const active = this.activeWorkout;

    if (
      active === null ||
      active.workoutId !== workout.id ||
      active.routineId === null ||
      !isActiveSummary(workout)
    ) {
      return;
    }

    this.openDetailsId = null;
    void this.router.navigate(['/workouts', workout.id], {
      queryParams: { routineId: active.routineId },
      state: { routineName: workout.routineName },
    });
  }

  // ---------- Filtro de fechas ----------

  onFromChange(value: string): void {
    this.filterFrom = value;
    this.filterError = '';
    this.cdr.markForCheck();
  }

  onToChange(value: string): void {
    this.filterTo = value;
    this.filterError = '';
    this.cdr.markForCheck();
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    this.submitFilter();
    this.cdr.markForCheck();
  }

  clearFilter(): void {
    this.openDetailsId = null;

    if (this.busy || !this.hasAppliedFilter) {
      return;
    }

    this.filterFrom = '';
    this.filterTo = '';
    this.filterError = '';

    this.startFirstPage(
      { page: 1, fromDay: null, toDay: null },
      { keepList: this.items.length > 0, pushUrl: true },
    );
    this.cdr.markForCheck();
  }

  retryInitial(): void {
    this.openDetailsId = null;

    if (this.loadingInitial) {
      return;
    }

    const snapshot = this.retrySnapshot;
    if (snapshot === null) {
      return;
    }

    this.loadFromState(snapshot);
  }

  // ---------- Scroll infinito ----------

  /**
   * Carga la página siguiente y la acumula. Las guardas evitan duplicados,
   * bucles y peticiones después del final o de un fallo.
   */
  /** Músculos de la rutina de un entrenamiento para la mascota. */
  musclesFor(routineName: string): readonly string[] {
    return this.musclesByRoutineName.get(this.muscleKey(routineName)) ?? NO_MUSCLES;
  }

  /**
   * Resuelve en segundo plano los músculos de las rutinas de la página.
   * Deduplica por nombre normalizado: varias sesiones de la misma rutina
   * comparten una sola petición.
   */
  private loadMuscles(items: readonly WorkoutSummary[]): void {
    for (const item of items) {
      const key = this.muscleKey(item.routineName);
      if (
        key.length === 0 ||
        this.musclesByRoutineName.has(key) ||
        this.loadingMuscleNames.has(key)
      ) {
        continue;
      }

      this.loadingMuscleNames.add(key);
      this.routineMusclesService
        .musclesForRoutineName(item.routineName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((muscles) => {
          this.musclesByRoutineName.set(key, muscles);
          this.loadingMuscleNames.delete(key);
          this.cdr.markForCheck();
        });
    }
  }

  private muscleKey(routineName: string): string {
    return routineName.trim().toLowerCase();
  }

  loadNextPage(): void {
    if (
      this.destroyed ||
      this.phase !== 'ready' ||
      this.loadingInitial ||
      this.loadingFilter ||
      this.loadingMore ||
      this.paginationFailed ||
      this.items.length === 0 ||
      this.page >= this.totalPages
    ) {
      return;
    }

    this.openDetailsId = null;
    const generation = this.requestGeneration;
    const target = this.page + 1;

    this.loadingMore = true;
    this.cdr.markForCheck();

    this.loadSubscription = this.fetchPage(target, this.applied).subscribe({
      next: (result) => {
        if (generation !== this.requestGeneration) {
          return;
        }

        this.items = this.mergeItems(this.items, result.items);
        this.totalPages = Math.max(0, result.totalPages);
        this.totalCount = Math.max(0, result.totalCount);
        this.page = this.normalizePage(result.page, target, this.totalPages);
        this.loadingMore = false;
        this.loadMuscles(result.items);

        this.lastSnapshot = {
          page: this.page,
          fromDay: this.applied.fromDay,
          toDay: this.applied.toDay,
        };
        this.replaceHistoryUrl(this.lastSnapshot);
        this.updateAnnouncement();
        this.reobserveSentinel();
        this.cdr.markForCheck();
      },
      error: () => {
        if (generation !== this.requestGeneration) {
          return;
        }

        // El canal global informa; la lista se conserva y no se reintenta
        // automáticamente para evitar un bucle de peticiones.
        this.loadingMore = false;
        this.paginationFailed = true;
        this.cdr.markForCheck();
      },
    });
  }

  // ---------- URL ----------

  private handleUrl(params: ParamMap): void {
    this.openDetailsId = null;
    const parsed = parseHistoryUrl(params);

    // `page=1` es válido, pero la URL canónica lo omite; también se corrigen
    // los valores inválidos descartados por el parser.
    if (parsed.normalized || params.get('page') === '1') {
      this.replaceHistoryUrl(parsed.state);
    }

    this.filterFrom = parsed.state.fromDay ?? '';
    this.filterTo = parsed.state.toDay ?? '';

    if (parsed.invalidRange) {
      this.cancelLoad();
      this.requestGeneration++;
      this.urlRangeInvalid = true;
      this.filterError = WORKOUT_HISTORY_RANGE_ERROR;
      this.applied = {
        fromDay: parsed.state.fromDay,
        toDay: parsed.state.toDay,
      };
      this.items = [];
      this.musclesByRoutineName.clear();
      this.loadingMuscleNames.clear();
      this.page = 1;
      this.totalPages = 0;
      this.totalCount = 0;
      this.phase = 'ready';
      this.loadingInitial = false;
      this.loadingFilter = false;
      this.loadingMore = false;
      this.paginationFailed = false;
      this.announcement = '';
      this.retrySnapshot = null;
      this.lastSnapshot = { ...parsed.state };
      this.cdr.markForCheck();
      return;
    }

    if (
      this.lastSnapshot !== null &&
      this.sameState(this.lastSnapshot, parsed.state)
    ) {
      this.cdr.markForCheck();
      return;
    }

    this.urlRangeInvalid = false;
    this.loadFromState(parsed.state);
    this.cdr.markForCheck();
  }

  /** Reconstruye la vista desde la URL (entrada, recarga, atrás/adelante y reintento). */
  private loadFromState(state: WorkoutHistoryUrlState): void {
    this.cancelLoad();
    const generation = ++this.requestGeneration;
    const filter: WorkoutHistoryFilter = {
      fromDay: state.fromDay,
      toDay: state.toDay,
    };
    const target = Math.max(1, state.page);

    this.phase = 'loadingInitial';
    this.loadingInitial = true;
    this.loadingFilter = false;
    this.loadingMore = false;
    this.paginationFailed = false;
    this.urlRangeInvalid = false;
    this.filterError = '';
    this.items = [];
    this.musclesByRoutineName.clear();
    this.loadingMuscleNames.clear();
    this.page = 1;
    this.totalPages = 0;
    this.totalCount = 0;
    this.announcement = '';
    this.retrySnapshot = null;
    this.lastSnapshot = null;
    this.applied = filter;
    this.cdr.markForCheck();

    this.fetchThroughPage(target, state, generation, 1);
  }

  /**
   * Carga las páginas 1..target de forma secuencial para reconstruir la lista
   * acumulada. Si el backend tiene menos páginas, se detiene en la última y
   * corrige la URL una sola vez.
   */
  private fetchThroughPage(
    target: number,
    requested: WorkoutHistoryUrlState,
    generation: number,
    nextPage: number,
  ): void {
    const filter: WorkoutHistoryFilter = {
      fromDay: requested.fromDay,
      toDay: requested.toDay,
    };

    this.loadSubscription = this.fetchPage(
      nextPage,
      filter,
      skipGlobalErrorAlert(),
    ).subscribe({
      next: (result) => {
        if (generation !== this.requestGeneration) {
          return;
        }

        this.totalPages = Math.max(0, result.totalPages);
        this.totalCount = Math.max(0, result.totalCount);
        this.items = this.mergeItems(this.items, result.items);
        // La progresión usa la página solicitada: aunque una respuesta no
        // repita `page`, la carga secuencial no puede quedarse en bucle.
        this.page = this.normalizePage(
          nextPage,
          nextPage,
          this.totalPages,
        );

        const lastPage = Math.max(1, this.totalPages);
        const effectiveTarget = Math.min(target, lastPage);

        if (this.page < effectiveTarget) {
          this.fetchThroughPage(
            target,
            requested,
            generation,
            this.page + 1,
          );
          return;
        }

        this.completeInitialLoad(generation, requested, filter);
      },
      error: (error: unknown) =>
        this.handleInitialError(error, generation, requested),
    });
  }

  private completeInitialLoad(
    generation: number,
    requested: WorkoutHistoryUrlState,
    filter: WorkoutHistoryFilter,
  ): void {
    if (generation !== this.requestGeneration) {
      return;
    }

    this.phase = 'ready';
    this.loadingInitial = false;
    this.loadingFilter = false;
    this.loadingMore = false;
    this.paginationFailed = false;
    this.filterError = '';
    this.retrySnapshot = null;
    this.applied = filter;
    this.lastSnapshot = {
      page: this.page,
      fromDay: requested.fromDay,
      toDay: requested.toDay,
    };

    if (this.page !== requested.page) {
      this.replaceHistoryUrl(this.lastSnapshot);
    }

    this.updateAnnouncement();
    this.reobserveSentinel();
    this.scheduleFocusReturn();
    this.loadMuscles(this.items);
    this.cdr.markForCheck();
  }

  private handleInitialError(
    error: unknown,
    generation: number,
    requested: WorkoutHistoryUrlState,
  ): void {
    if (generation !== this.requestGeneration) {
      return;
    }

    this.loadingInitial = false;
    this.loadingFilter = false;
    this.loadingMore = false;

    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'validation' || apiError.kind === 'business') {
      // Un 400 no es un vacío: se conserva el filtro editable y el mensaje real.
      this.phase = 'ready';
      this.filterError =
        apiError.errors.length > 0
          ? apiError.errors.join(' · ')
          : apiError.message;
      this.focusToField();
      this.cdr.markForCheck();
      return;
    }

    this.phase = 'errorInitial';
    this.items = [];
    this.totalPages = 0;
    this.totalCount = 0;
    this.page = 1;
    this.announcement = '';
    this.retrySnapshot = requested;
    this.cdr.markForCheck();
  }

  // ---------- Aplicar filtro con lista previa o desde cero ----------

  private submitFilter(): void {
    this.openDetailsId = null;

    if (this.busy || this.loadingInitial) {
      return;
    }

    const fromDay = this.filterFrom.length > 0 ? this.filterFrom : null;
    const toDay = this.filterTo.length > 0 ? this.filterTo : null;

    if (fromDay !== null && toDay !== null && fromDay > toDay) {
      this.filterError = WORKOUT_HISTORY_RANGE_ERROR;
      this.focusToField();
      this.cdr.markForCheck();
      return;
    }

    const next: WorkoutHistoryFilter = { fromDay, toDay };

    if (
      this.sameFilter(this.applied, next) &&
      this.page === 1 &&
      this.phase === 'ready' &&
      !this.urlRangeInvalid
    ) {
      return;
    }

    this.startFirstPage(
      { page: 1, fromDay, toDay },
      { keepList: this.items.length > 0, pushUrl: true },
    );
  }

  private startFirstPage(
    state: WorkoutHistoryUrlState,
    options: { keepList: boolean; pushUrl: boolean },
  ): void {
    this.openDetailsId = null;
    this.cancelLoad();
    const generation = ++this.requestGeneration;
    const keepList = options.keepList && this.items.length > 0;

    this.filterError = '';
    this.urlRangeInvalid = false;
    this.retrySnapshot = null;
    this.paginationFailed = false;
    this.loadingMore = false;

    if (keepList) {
      this.loadingFilter = true;
      this.phase = 'ready';
    } else {
      this.phase = 'loadingInitial';
      this.loadingInitial = true;
      this.items = [];
      this.page = 1;
      this.totalPages = 0;
      this.totalCount = 0;
    }
    this.cdr.markForCheck();

    const filter: WorkoutHistoryFilter = {
      fromDay: state.fromDay,
      toDay: state.toDay,
    };
    const context = keepList ? undefined : skipGlobalErrorAlert();

    this.loadSubscription = this.fetchPage(1, filter, context).subscribe({
      next: (result) => {
        if (generation !== this.requestGeneration) {
          return;
        }

        this.items = [...result.items];
        this.totalPages = Math.max(0, result.totalPages);
        this.totalCount = Math.max(0, result.totalCount);
        this.page = this.normalizePage(result.page, 1, this.totalPages);
        this.applied = filter;
        this.phase = 'ready';
        this.loadingInitial = false;
        this.loadingFilter = false;
        this.lastSnapshot = {
          page: this.page,
          fromDay: filter.fromDay,
          toDay: filter.toDay,
        };

        if (options.pushUrl) {
          this.pushHistoryUrl(this.lastSnapshot);
        } else if (this.page !== state.page) {
          this.replaceHistoryUrl(this.lastSnapshot);
        }

        this.updateAnnouncement();
        this.reobserveSentinel();
        this.cdr.markForCheck();
      },
      error: (error: unknown) =>
        this.handleFilterError(error, generation, state, keepList),
    });
  }

  private handleFilterError(
    error: unknown,
    generation: number,
    state: WorkoutHistoryUrlState,
    keepList: boolean,
  ): void {
    if (generation !== this.requestGeneration) {
      return;
    }

    this.loadingFilter = false;
    this.loadingInitial = false;

    const apiError = this.apiErrorService.normalize(error);

    if (apiError.kind === 'validation' || apiError.kind === 'business') {
      this.phase = 'ready';
      this.filterError =
        apiError.errors.length > 0
          ? apiError.errors.join(' · ')
          : apiError.message;
      this.focusToField();
      this.cdr.markForCheck();
      return;
    }

    if (apiError.kind === 'unauthorized') {
      this.phase = 'errorInitial';
      this.retrySnapshot = state;
      this.cdr.markForCheck();
      return;
    }

    if (keepList) {
      // Lista y URL anteriores se conservan; el canal global ya informó.
      this.phase = 'ready';
      this.cdr.markForCheck();
      return;
    }

    this.items = [];
    this.page = 1;
    this.totalPages = 0;
    this.totalCount = 0;
    this.phase = 'errorInitial';
    this.retrySnapshot = state;
    this.cdr.markForCheck();
  }

  // ---------- Servicio, URL y utilidades ----------

  private fetchPage(
    page: number,
    filter: WorkoutHistoryFilter,
    context?: HttpContext,
  ): Observable<PagedResult<WorkoutSummary>> {
    return this.workoutService.getWorkouts(
      {
        page,
        pageSize: WORKOUT_HISTORY_DEFAULT_PAGE_SIZE,
        ...toApiRange(filter),
      },
      context,
    );
  }

  private cancelLoad(): void {
    this.loadSubscription?.unsubscribe();
    this.loadSubscription = undefined;
  }

  /** Aplicar/limpiar filtros: push para que «Atrás» vuelva al filtro anterior. */
  private pushHistoryUrl(state: WorkoutHistoryUrlState): void {
    const queryParams: Record<string, string | null> = {
      page: state.page > 1 ? String(state.page) : null,
      from: state.fromDay,
      to: state.toDay,
    };

    void this.router.navigate(['/workouts'], {
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  /** Carga incremental, normalización y corrección: reemplaza la entrada. */
  private replaceHistoryUrl(state: WorkoutHistoryUrlState): void {
    const known = historyQuery(state);
    const preserved: Record<string, string> = {};

    try {
      const current = this.router.parseUrl(this.router.url || HISTORY_PATH)
        .queryParams;

      for (const key of Object.keys(current)) {
        if (key === 'page' || key === 'from' || key === 'to') {
          continue;
        }

        const value: unknown = current[key];
        if (typeof value === 'string') {
          preserved[key] = value;
        }
      }
    } catch {
      // Sin URL parseable se escribe solo el estado conocido.
    }

    const params = new HttpParams({ fromObject: { ...preserved, ...known } });

    // La URL se reescribe sin perder el estado de la entrada: el router guarda
    // ahí `navigationId` y `onDetails` el foco de la tarjeta de origen.
    const current = this.document.defaultView?.history.state;
    const currentState =
      typeof current === 'object' && current !== null ? current : undefined;
    this.location.replaceState(HISTORY_PATH, params.toString(), currentState);
  }

  private sameState(
    current: WorkoutHistoryUrlState,
    next: WorkoutHistoryUrlState,
  ): boolean {
    return (
      current.page === next.page &&
      current.fromDay === next.fromDay &&
      current.toDay === next.toDay
    );
  }

  private sameFilter(
    current: WorkoutHistoryFilter,
    next: WorkoutHistoryFilter,
  ): boolean {
    return (
      current.fromDay === next.fromDay && current.toDay === next.toDay
    );
  }

  private updateAnnouncement(): void {
    if (this.totalCount === 0) {
      this.announcement = this.hasAppliedFilter
        ? 'No hay entrenamientos en ese rango.'
        : 'Aún no tienes entrenamientos.';
      return;
    }

    this.announcement = `Mostrando ${this.items.length} de ${this.totalCount} entrenamientos.`;
  }

  private normalizePage(
    responsePage: number,
    fallbackPage: number,
    totalPages: number,
  ): number {
    const response =
      Number.isFinite(responsePage) && responsePage > 0
        ? responsePage
        : fallbackPage;

    if (totalPages <= 0) {
      return 1;
    }

    return Math.min(Math.max(1, response), totalPages);
  }

  /** Une páginas sin duplicar ids; conserva el orden de llegada. */
  private mergeItems(
    current: readonly WorkoutSummary[],
    incoming: readonly WorkoutSummary[],
  ): WorkoutSummary[] {
    const seen = new Set(current.map((item) => item.id));
    return [...current, ...incoming.filter((item) => !seen.has(item.id))];
  }

  // ---------- Scroll infinito: observación del centinela ----------

  private createObserver(): void {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.loadNextPage();
        }
      },
      {
        // El centinela se observa dentro de la región desplazable, no del
        // documento, para conservar la carga incremental en modo viewport.
        root: this.results?.nativeElement ?? null,
        rootMargin: SENTINEL_ROOT_MARGIN,
      },
    );
  }

  private observeSentinel(): void {
    if (this.observer !== undefined && this.sentinel !== undefined) {
      this.observer.observe(this.sentinel.nativeElement);
    }
  }

  private reobserveSentinel(): void {
    if (this.observer === undefined) {
      return;
    }

    if (this.reobserveTimer !== undefined) {
      clearTimeout(this.reobserveTimer);
    }

    // Espera al render de los nuevos items y vuelve a observar; el
    // IntersectionObserver solo se rearma tras una carga correcta.
    this.reobserveTimer = setTimeout(() => {
      this.reobserveTimer = undefined;
      if (!this.observer || !this.sentinel) {
        return;
      }

      this.observer.unobserve(this.sentinel.nativeElement);
      this.observer.observe(this.sentinel.nativeElement);
    });
  }

  // ---------- Estado de vuelta al historial (D-02) ----------

  /**
   * Guarda el foco de origen en la entrada actual del historial del navegador
   * para que el «Atrás» nativo lo recupere. Preserva el objeto existente
   * (incluido `navigationId`) y no toca la URL ni usa almacenamiento web.
   */
  private rememberReturnFocus(focusWorkoutId: string): void {
    try {
      const view = this.document.defaultView;
      if (view === null || view === undefined) {
        return;
      }

      const current = this.asStateRecord(view.history.state);
      view.history.replaceState(
        {
          ...(current ?? {}),
          focusWorkoutId,
        },
        '',
      );
    } catch {
      // Un navegador puede restringir `history`; sin él la vuelta usa la URL.
    }
  }

  // ---------- Foco al volver del detalle (ANG-018) ----------

  /** Lee `focusWorkoutId` del estado de navegación o de `history.state`. */
  private readFocusWorkoutId(): string | null {
    const navigation = this.router.getCurrentNavigation();
    const extra = navigation?.extras.state?.['focusWorkoutId'];

    if (typeof extra === 'string' && extra.length > 0) {
      return extra;
    }

    const state: unknown = this.document.defaultView?.history.state;
    if (typeof state !== 'object' || state === null) {
      return null;
    }

    const value = (state as Record<string, unknown>)['focusWorkoutId'];
    return typeof value === 'string' && value.length > 0 ? value : null;
  }

  private scheduleFocusReturn(): void {
    if (this.pendingFocusWorkoutId === null) {
      return;
    }

    this.schedule(() => this.focusReturnTarget());
  }

  /**
   * Enfoca la tarjeta de origen si sigue visible (su artículo semántico); si
   * no, la topbar o la propia pantalla. Consume la intención una sola vez.
   */
  focusReturnTarget(): void {
    const id = this.pendingFocusWorkoutId;

    if (id === null || this.destroyed || this.phase !== 'ready') {
      return;
    }

    this.pendingFocusWorkoutId = null;

    const results = this.results?.nativeElement;
    if (results !== undefined) {
      const item = Array.from(
        results.querySelectorAll<HTMLElement>('[data-workout-id]'),
      ).find((element) => element.getAttribute('data-workout-id') === id);
      const card = item?.querySelector<HTMLElement>('.workout-history-card');

      if (card !== null && card !== undefined) {
        card.focus();
        return;
      }
    }

    const shellTitle = this.document.getElementById('home-shell-title');
    if (shellTitle !== null) {
      shellTitle.focus();
      return;
    }

    this.document
      .querySelector<HTMLElement>('.workout-history')
      ?.focus();
  }

  private asStateRecord(value: unknown): Record<string, unknown> | null {
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : null;
  }

  private focusToField(): void {
    this.schedule(() => this.toInput?.focus());
  }

  private schedule(action: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.destroyed) {
        action();
      }
    });

    this.timers.add(timer);
  }
}
