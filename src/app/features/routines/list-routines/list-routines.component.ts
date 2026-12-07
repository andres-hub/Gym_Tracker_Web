import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  BehaviorSubject,
  Subscription,
  debounceTime,
  distinctUntilChanged,
  map,
  skip,
  skipWhile,
  take,
} from 'rxjs';

import { AlertService } from '../../../core/errors/alert.service';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { Routine, RoutineEditNavigationState } from '../../../core/models/routine.model';
import { ActiveWorkout } from '../../../core/models/workout.model';
import { ActiveWorkoutService } from '../../../core/services/active-workout.service';
import { RoutineMusclesService } from '../../../core/services/routine-muscles.service';
import { RoutineService } from '../../../core/services/routine.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { WorkoutService } from '../../../core/services/workout.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { InputComponent } from '../../../shared/components/input/input.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import {
  RoutineCardAction,
  RoutineCardComponent,
} from './routine-card/routine-card.component';

/** Tamaño de página del contrato (`pageSize` por defecto 20). */
const PAGE_SIZE = 20;

/** Lista vacía compartida por las tarjetas sin músculos resueltos. */
const NO_MUSCLES: readonly string[] = [];

/** Debounce de la búsqueda por nombre. */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Listado de rutinas — ANG-009 / ANG-014 / ANG-015.
 *
 * Consume `GET /api/routines` con paginación, búsqueda por `name` y scroll
 * infinito. ANG-014 añade la eliminación (desactivación lógica) con modal de
 * confirmación, retirada local tras el `200` y reconciliación del `404`.
 * ANG-015 añade el inicio de entrenamiento desde el play de cada tarjeta
 * (`POST /api/workouts` + navegación a la sesión). Los errores HTTP se
 * centralizan en el `errorInterceptor`; solo el `400` de validación del inicio
 * se pinta inline (`startError`) y los de negocio se muestran con
 * `AlertService.showBusiness`.
 *
 * La ampliación ANG-015 (D13/D16) usa un único botón a la derecha: play en las
 * rutinas libres y Continuar en la rutina activa. Mientras exista un activo, el
 * play de las demás queda deshabilitado y el `409` del backend se usa como red
 * de seguridad (se muestra el mensaje real y se refresca el estado).
 */
@Component({
  selector: 'app-list-routines',
  standalone: true,
  imports: [
    RouterLink,
    ButtonComponent,
    EmptyStateComponent,
    InputComponent,
    ModalComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    RoutineCardComponent,
  ],
  templateUrl: './list-routines.component.html',
  styleUrl: './list-routines.component.scss',
})
export class ListRoutinesComponent implements AfterViewInit, OnDestroy {
  items: Routine[] = [];
  /** Músculos por rutina para el glow de la mascota; se cargan en segundo plano. */
  readonly routineMuscles = new Map<string, readonly string[]>();
  totalPages = 1;
  totalCount = 0;
  loadingInitial = false;
  loadingMore = false;
  error = false;
  searchValue = '';
  searchTerm = '';
  page = 1;
  openState: { readonly id: string; readonly action: RoutineCardAction } | null = null;

  /** Rutina pendiente de confirmar; `null` cierra el modal de eliminación. */
  routineToDelete: Routine | null = null;
  /** Petición `DELETE` en vuelo: bloquea doble submit, cierre y cancelación. */
  deleting = false;

  /** Id de la tarjeta cuyo play está iniciando el entrenamiento (ANG-015). */
  startingRoutineId: string | null = null;
  /** 400 de validación del inicio, mostrado inline sin modal duplicado. */
  startError = '';
  /** Entrenamiento activo global (D14/D15); `null` si no hay. */
  activeWorkout: ActiveWorkout | null = null;

  /** Id del párrafo que describe el modal de confirmación. */
  readonly deleteDescriptionId = 'list-routines-delete-description';

  private paginationFailed = false;
  private hasHadRoutines = false;
  private pendingFocusIndex: number | null = null;
  private pendingSearchTerm: string | null = null;
  private reloadFocusIndex: number | null = null;
  private destroyed = false;
  private loadSubscription?: Subscription;
  private observer?: IntersectionObserver;
  private reobserveTimer?: ReturnType<typeof setTimeout>;
  /** Rutinas cuyo glow se está resolviendo (evita peticiones duplicadas). */
  private readonly loadingMuscles = new Set<string>();

  private readonly search$ = new BehaviorSubject<string>('');
  private readonly routineService = inject(RoutineService);
  private readonly routineMusclesService = inject(RoutineMusclesService);
  private readonly workoutService = inject(WorkoutService);
  private readonly activeWorkoutService = inject(ActiveWorkoutService);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly alertService = inject(AlertService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('sentinel') private sentinel?: ElementRef<HTMLElement>;
  @ViewChild('results') private results?: ElementRef<HTMLElement>;

  constructor() {
    const topbarToken = this.topbarContext.setContext({ title: 'Rutinas' });
    this.destroyRef.onDestroy(() => this.topbarContext.clear(topbarToken));

    this.search$
      .pipe(
        skip(1),
        debounceTime(SEARCH_DEBOUNCE_MS),
        map((value) => value.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((term) => this.applySearch(term));

    this.activeWorkoutService.active$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((active) => (this.activeWorkout = active));

    this.loadFirstPage();
  }

  ngAfterViewInit(): void {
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
        // ANG-024 (T-ANG024-07): el centinela se observa dentro de la región
        // desplazable, no del documento, para conservar la carga incremental.
        root: this.results?.nativeElement ?? null,
        rootMargin: '0px 0px 200px 0px',
      },
    );

    this.observeSentinel();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    this.observer = undefined;

    if (this.reobserveTimer !== undefined) {
      clearTimeout(this.reobserveTimer);
      this.reobserveTimer = undefined;
    }

    this.loadSubscription?.unsubscribe();
  }

  get showEmpty(): boolean {
    return !this.loadingInitial && !this.error && this.items.length === 0 && this.searchTerm === '';
  }

  get showNoResults(): boolean {
    return !this.loadingInitial && !this.error && this.items.length === 0 && this.searchTerm !== '';
  }

  get showFab(): boolean {
    return this.items.length > 0 && !this.loadingInitial && !this.error;
  }

  /** El buscador solo aparece si el usuario tiene (o ha tenido) rutinas. */
  get showSearch(): boolean {
    return this.hasHadRoutines || this.items.length > 0 || this.searchTerm !== '';
  }

  /**
   * Aviso discreto cuando hay un activo que no está en la página visible
   * (búsqueda, paginación o nombre no resuelto). El acceso global lo cubre el
   * banner inferior; aquí no se duplica.
   */
  get showActiveNotice(): boolean {
    return this.activeWorkout !== null && !this.items.some((item) => this.isActive(item));
  }

  /** ¿La rutina pertenece al entrenamiento activo? Por id o, si falta, nombre. */
  isActive(routine: Routine): boolean {
    const active = this.activeWorkout;

    if (active === null) {
      return false;
    }

    if (active.routineId !== null) {
      return active.routineId === routine.id;
    }

    return (
      active.routineName.trim().toLowerCase() === routine.name.trim().toLowerCase()
    );
  }

  onSearchInput(value: string): void {
    this.searchValue = value;
    this.search$.next(value);
  }

  clearSearch(): void {
    this.searchValue = '';
    this.searchTerm = '';
    this.search$.next('');
    this.loadFirstPage();
  }

  openActionFor(id: string): RoutineCardAction | null {
    return this.openState?.id === id ? this.openState.action : null;
  }

  onOpenActionChange(id: string, action: RoutineCardAction | null): void {
    if (action === null) {
      if (this.openState?.id === id) {
        this.openState = null;
      }
      return;
    }

    this.openState = { id, action };
  }

  /** Abre el paso 1 de edición con la rutina completa en el estado de navegación (D2a). */
  onEdit(routine: Routine): void {
    this.openState = null;

    const state: RoutineEditNavigationState = { routine };
    void this.router.navigate(['/routines', 'edit', routine.id], { state });
  }

  /**
   * Inicia un entrenamiento desde la tarjeta — ANG-015 (D1a/D2a).
   *
   * Una sola `POST /api/workouts` con `{ routineId }`; mientras
   * `startingRoutineId` no sea `null` se ignoran nuevas pulsaciones (incluidas
   * las de otras tarjetas). Solo con el `200` se navega a la sesión usando el
   * `data` devuelto; no hay modal de éxito intermedio ni id provisional.
   */
  onStart(routine: Routine): void {
    if (
      this.activeWorkout !== null ||
      this.startingRoutineId !== null ||
      this.loadingInitial ||
      this.loadingMore ||
      this.deleting ||
      this.error ||
      this.routineToDelete !== null
    ) {
      return;
    }

    this.openState = null;
    this.startError = '';
    this.startingRoutineId = routine.id;

    this.workoutService
      .startWorkout({ routineId: routine.id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workoutId) => {
          this.startingRoutineId = null;
          this.activeWorkoutService.setActiveFromStart(
            workoutId,
            routine.id,
            routine.name,
          );
          void this.router.navigate(['/workouts', workoutId], {
            queryParams: { routineId: routine.id },
            state: { routineName: routine.name },
          });
        },
        error: (error: unknown) => {
          this.startingRoutineId = null;
          const apiError = this.apiErrorService.normalize(error);

          if (apiError.kind === 'validation') {
            // 400 de validación/binding: inline y sin modal duplicado.
            this.startError =
              apiError.errors.length > 0 ? apiError.errors.join(' · ') : apiError.message;
            return;
          }

          if (apiError.kind === 'business') {
            // 409 «Ya hay un entrenamiento en curso» y 400 de negocio.
            this.alertService.showBusiness(apiError);

            if (apiError.status === 409) {
              // Red de seguridad (D16): el backend confirma el activo.
              this.activeWorkoutService
                .refresh()
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe();
            }
            return;
          }

          // 401/404/500/red: el interceptor global informa o redirige.
        },
      });
  }

  /**
   * Continúa el entrenamiento activo desde el botón derecho de la tarjeta (D13).
   *
   * Navega con el `workoutId` del activo y el `routineId` resuelto o, si el
   * nombre permitió identificar la tarjeta, el de la propia rutina.
   */
  onContinue(routine: Routine): void {
    const active = this.activeWorkout;

    if (active === null) {
      return;
    }

    void this.router.navigate(['/workouts', active.workoutId], {
      queryParams: { routineId: active.routineId ?? routine.id },
      state: { routineName: active.routineName || routine.name },
    });
  }

  /**
   * Abre la confirmación de eliminación sin ejecutar HTTP (D1a).
   *
   * Cierra el menú/swipe y, si hay una carga incremental en vuelo, la cancela
   * para que su respuesta no reinserte la rutina eliminada (E22).
   */
  onDelete(routine: Routine): void {
    if (this.deleting || this.loadingInitial || this.startingRoutineId !== null) {
      return;
    }

    this.openState = null;

    if (this.loadingMore) {
      this.loadSubscription?.unsubscribe();
      this.loadSubscription = undefined;
      this.loadingMore = false;
    }

    this.routineToDelete = routine;
  }

  /** Cancela la confirmación sin llamar al backend ni tocar la lista (D1a/D6a). */
  cancelDelete(): void {
    if (this.deleting || this.routineToDelete === null) {
      return;
    }

    const index = this.items.findIndex((item) => item.id === this.routineToDelete?.id);
    this.routineToDelete = null;
    this.focusRoutinePlay(index);
    this.applyPendingSearch();
  }

  /** `Escape`, overlay o Cancelar: durante `deleting` el cierre se ignora. */
  onDeleteModalClosed(): void {
    if (this.deleting) {
      return;
    }

    this.cancelDelete();
  }

  /** Confirma la eliminación; una sola petición por confirmación (D6a). */
  confirmDelete(): void {
    const routine = this.routineToDelete;

    if (routine === null || this.deleting || this.loadingInitial) {
      return;
    }

    this.deleting = true;

    this.routineService
      .deleteRoutine(routine.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.handleDeleteSuccess(routine),
        error: (error: unknown) => this.handleDeleteError(routine, error),
      });
  }

  /** Solicita la siguiente página; las guardas evitan duplicados y bucles. */
  loadNextPage(): void {
    if (
      this.loadingInitial ||
      this.loadingMore ||
      this.deleting ||
      this.error ||
      this.paginationFailed ||
      this.page >= this.totalPages
    ) {
      return;
    }

    this.loadingMore = true;

    this.loadSubscription = this.routineService
      .getMyRoutines({ page: this.page + 1, pageSize: PAGE_SIZE, name: this.searchTerm })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.items = this.merge(this.items, result.items);
          this.hasHadRoutines = this.hasHadRoutines || this.items.length > 0;
          this.page = result.page;
          this.totalPages = result.totalPages;
          this.totalCount = result.totalCount;
          this.loadingMore = false;
          this.loadMuscles(this.items);
          this.reobserveSentinel();
        },
        error: () => {
          // D7: el modal global informa; se conservan los items y no se
          // reintenta automáticamente para evitar bucles.
          this.loadingMore = false;
          this.paginationFailed = true;
        },
      });
  }

  /** Músculos de una rutina para la mascota; `[]` mientras se resuelven. */
  musclesFor(routineId: string): readonly string[] {
    return this.routineMuscles.get(routineId) ?? NO_MUSCLES;
  }

  /**
   * Resuelve en segundo plano los músculos de cada rutina de la página.
   * El servicio cruza los ejercicios con el catálogo y comparte el catálogo;
   * aquí se deduplica por rutina y se guarda el resultado para la tarjeta.
   */
  private loadMuscles(routines: readonly Routine[]): void {
    for (const routine of routines) {
      if (this.routineMuscles.has(routine.id) || this.loadingMuscles.has(routine.id)) {
        continue;
      }

      this.loadingMuscles.add(routine.id);
      this.routineMusclesService
        .muscles(routine.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((muscles) => {
          this.routineMuscles.set(routine.id, muscles);
          this.loadingMuscles.delete(routine.id);
        });
    }
  }

  private handleDeleteSuccess(routine: Routine): void {
    const index = this.items.findIndex((item) => item.id === routine.id);

    this.items = this.items.filter((item) => item.id !== routine.id);
    this.routineMuscles.delete(routine.id);
    this.loadingMuscles.delete(routine.id);
    this.totalCount = Math.max(0, this.totalCount - 1);
    this.totalPages = Math.max(1, Math.ceil(this.totalCount / PAGE_SIZE));
    if (this.page > this.totalPages) {
      this.page = this.totalPages;
    }

    if (this.searchTerm === '' && this.totalCount === 0) {
      this.hasHadRoutines = false;
    }

    this.deleting = false;
    this.routineToDelete = null;
    this.openState = null;
    this.pendingFocusIndex = index >= 0 ? index : this.items.length;

    const pendingTerm = this.pendingSearchTerm;
    this.pendingSearchTerm = null;

    if (pendingTerm !== null && pendingTerm !== this.searchTerm) {
      // La búsqueda llegó con el modal abierto: se aplica al cerrarlo (una vez).
      this.searchValue = pendingTerm;
      this.searchTerm = pendingTerm;
      this.loadFirstPage();
    } else if (this.items.length === 0 && this.totalCount > 0) {
      // La página visible quedó vacía pero hay más rutinas (D7a).
      this.loadFirstPage();
    } else {
      this.reobserveSentinel();
    }

    const focusIndex = this.pendingFocusIndex;
    void this.alertService
      .showSuccess(`«${routine.name}» ya no aparece en tu listado.`, 'Rutina eliminada')
      .then(() => this.focusAfterDelete(focusIndex));
  }

  private handleDeleteError(routine: Routine, error: unknown): void {
    const index = this.items.findIndex((item) => item.id === routine.id);

    this.deleting = false;
    this.routineToDelete = null;

    // La tarjeta permanece: el mensaje lo pinta el interceptor global.
    const apiError = this.apiErrorService.normalize(error);

    if (apiError.status === 404) {
      // D4c: reconciliar el listado sin retirada optimista.
      this.reloadFocusIndex = index >= 0 ? index : 0;
      this.loadFirstPage();
      return;
    }

    this.focusAfterAlerts(index);
  }

  /** Reubica el foco al play de la tarjeta que ocupó `index` (D1a). */
  private focusAfterDelete(index: number | null): void {
    this.pendingFocusIndex = null;

    if (this.destroyed || index === null) {
      return;
    }

    this.scheduleFocus(() => {
      if (!this.focusRoutinePlayNow(index)) {
        this.focusFallback();
      }
    });
  }

  /** Espera a que se cierre la alerta global antes de devolver el foco. */
  private focusAfterAlerts(index: number): void {
    if (this.destroyed || index < 0) {
      return;
    }

    this.alertService.alert$
      .pipe(
        skipWhile((alert) => alert !== null),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.focusRoutinePlay(index));
  }

  private focusRoutinePlay(index: number): void {
    if (this.destroyed || index < 0) {
      return;
    }

    this.scheduleFocus(() => {
      if (!this.focusRoutinePlayNow(index)) {
        this.focusFallback();
      }
    });
  }

  /** Foco al play de la tarjeta `index` (siguiente → anterior → fallback). */
  private focusRoutinePlayNow(index: number): boolean {
    const plays = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>(
        'app-routine-card .routine-card__play',
      ),
    );

    if (plays.length === 0) {
      return false;
    }

    const target = plays[Math.min(Math.max(index, 0), plays.length - 1)];
    target.focus();
    return true;
  }

  /** Cadena de foco: limpiar/buscador → CTA del empty state → `h1`. */
  private focusFallback(): void {
    if (this.destroyed) {
      return;
    }

    const clearButton = this.host.nativeElement.querySelector<HTMLElement>(
      'app-empty-state app-button button',
    );
    const searchInput = this.host.nativeElement.querySelector<HTMLElement>('app-input input');
    const primaryTarget = clearButton ?? searchInput;

    if (primaryTarget !== null) {
      primaryTarget.focus();
      return;
    }

    const cta = this.host.nativeElement.querySelector<HTMLElement>(
      '.list-routines__hero app-button button',
    );
    if (cta !== null) {
      cta.focus();
      return;
    }

    const title = this.host.nativeElement.ownerDocument.getElementById(
      'home-shell-title',
    );
    if (title !== null) {
      title.focus();
    }
  }

  private scheduleFocus(action: () => void): void {
    setTimeout(() => {
      if (!this.destroyed) {
        action();
      }
    });
  }

  /** Aplica el término diferido mientras el modal estaba abierto (una vez). */
  private applyPendingSearch(): void {
    const term = this.pendingSearchTerm;

    if (term === null) {
      return;
    }

    this.pendingSearchTerm = null;
    this.searchValue = term;

    if (term === this.searchTerm) {
      return;
    }

    this.searchTerm = term;
    this.loadFirstPage();
  }

  private applySearch(term: string): void {
    if (this.routineToDelete !== null) {
      this.pendingSearchTerm = term;
      return;
    }

    if (term === this.searchTerm) {
      return;
    }

    this.searchTerm = term;
    this.loadFirstPage();
  }

  private loadFirstPage(): void {
    this.loadSubscription?.unsubscribe();
    this.items = [];
    this.routineMuscles.clear();
    this.loadingMuscles.clear();
    this.page = 1;
    this.totalPages = 1;
    this.totalCount = 0;
    this.loadingInitial = true;
    this.loadingMore = false;
    this.error = false;
    this.paginationFailed = false;
    this.openState = null;

    this.loadSubscription = this.routineService
      .getMyRoutines({ page: 1, pageSize: PAGE_SIZE, name: this.searchTerm })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.items = this.merge([], result.items);
          if (this.searchTerm === '' && result.totalCount === 0) {
            this.hasHadRoutines = false;
          } else if (this.items.length > 0) {
            this.hasHadRoutines = true;
          }
          this.page = result.page;
          this.totalPages = result.totalPages;
          this.totalCount = result.totalCount;
          this.loadingInitial = false;
          this.loadMuscles(this.items);
          this.reobserveSentinel();

          if (this.reloadFocusIndex !== null) {
            const index = this.reloadFocusIndex;
            this.reloadFocusIndex = null;
            this.focusAfterAlerts(index);
          }
        },
        error: () => {
          // La carga inicial fallida no es un empty state (D7/CA11).
          this.loadingInitial = false;
          this.error = true;
        },
      });
  }

  private merge(current: readonly Routine[], incoming: readonly Routine[]): Routine[] {
    const seen = new Set(current.map((item) => item.id));
    return [...current, ...incoming.filter((item) => !seen.has(item.id))];
  }

  private observeSentinel(): void {
    if (this.observer && this.sentinel) {
      this.observer.observe(this.sentinel.nativeElement);
    }
  }

  private reobserveSentinel(): void {
    if (!this.observer) {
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
}
