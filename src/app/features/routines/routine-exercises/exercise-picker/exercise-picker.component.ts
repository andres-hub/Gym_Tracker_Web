import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject,
  Subscription,
  debounceTime,
  distinctUntilChanged,
  map,
  skip,
} from 'rxjs';

import { skipGlobalLoading } from '../../../../core/interceptors/loading-context';
import { Exercise, GetExercisesQuery } from '../../../../core/models/exercise.model';
import { Muscle } from '../../../../core/models/muscle.model';
import { ExerciseService } from '../../../../core/services/exercise.service';
import { MuscleService } from '../../../../core/services/muscle.service';
import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { InputComponent } from '../../../../shared/components/input/input.component';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../../shared/directives/scrollable-region.directive';
import { ExerciseMuscleSelectComponent } from './muscle-select/muscle-select.component';
import { ExerciseMuscleSummaryComponent } from './muscle-summary/muscle-summary.component';
import { MuscleView, ResolvedZone, resolveAllZones } from './muscle-zones';

/** Filtros aplicados a la lista: siempre incluye un músculo. */
interface CatalogFilters {
  readonly name: string;
  readonly muscleId?: string;
}

type PickerMode = 'list' | 'muscles';

const PAGE_SIZE = 20;

/**
 * Catálogo inline de ejercicios — ANG-011 / ANG-026 / ANG-033 / ANG-036 / D11.
 *
 * La vista inicial es siempre «Elegir músculo». La lista solo existe con un
 * `muscleId` elegido; sobre ella se muestra el músculo activo y «Cambiar
 * músculo». Volver en la selección inicial cierra el panel; si ya había
 * músculo, regresa a la lista. «Limpiar» quita el nombre y vuelve a la
 * selección sin mostrar nunca una lista sin músculo.
 */
@Component({
  selector: 'app-exercise-picker',
  standalone: true,
  imports: [
    ButtonComponent,
    InputComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    ExerciseMuscleSelectComponent,
    ExerciseMuscleSummaryComponent,
  ],
  templateUrl: './exercise-picker.component.html',
  styleUrl: './exercise-picker.component.scss',
})
export class ExercisePickerComponent implements AfterViewInit {
  items: Exercise[] = [];
  page = 1;
  totalPages = 1;
  loading = false;
  loadingMore = false;
  error = false;
  nameValue = '';

  muscles: Muscle[] = [];
  musclesLoading = true;
  musclesError = false;
  pinnedMuscleId: string | null = null;
  previewMuscleId: string | null = null;
  mode: PickerMode = 'muscles';
  /** En «Cambiar músculo» no se resalta el músculo activo de la lista. */
  changing = false;
  mascotView: MuscleView = 'front';
  frontZones: readonly ResolvedZone[] = [];
  backZones: readonly ResolvedZone[] = [];

  @Output() readonly selected = new EventEmitter<Exercise>();
  @Output() readonly cancelled = new EventEmitter<void>();

  @ViewChild(InputComponent) private searchInput?: InputComponent;
  @ViewChild('closeButton', { read: ElementRef })
  private closeButton?: ElementRef<HTMLButtonElement>;
  @ViewChild(ExerciseMuscleSummaryComponent)
  private muscleSummary?: ExerciseMuscleSummaryComponent;

  private readonly name$ = new BehaviorSubject('');
  private filters: CatalogFilters = { name: '' };
  private loadSubscription?: Subscription;
  private musclesSubscription?: Subscription;

  private readonly exerciseService = inject(ExerciseService);
  private readonly muscleService = inject(MuscleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    this.name$
      .pipe(
        skip(1),
        debounceTime(300),
        map((name) => name.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((name) => {
        this.applyFilters({ name, muscleId: this.pinnedMuscleId ?? undefined });
      });

    // No se carga la lista: el filtro por músculo es obligatorio (D11).
    this.loadMuscles();
  }

  ngAfterViewInit(): void {
    if (this.mode === 'muscles') {
      // La primera zona se enfoca al abrir desde la lista; en la apertura
      // inicial el foco estable es la X (Tab llega después a las zonas).
      this.closeButton?.nativeElement.focus();
    }
  }

  get pinnedMuscle(): Muscle | null {
    if (this.pinnedMuscleId === null) {
      return null;
    }

    return this.muscles.find((muscle) => muscle.id === this.pinnedMuscleId) ?? null;
  }

  get hasNameFilter(): boolean {
    return this.filters.name.length > 0;
  }

  /** Solo se muestra el mapa si al menos una vista tiene zonas resueltas. */
  get showMap(): boolean {
    return this.frontZones.length > 0 || this.backZones.length > 0;
  }

  /** El giro solo existe si ambas vistas tienen zonas. */
  get canFlip(): boolean {
    return this.frontZones.length > 0 && this.backZones.length > 0;
  }

  /** Equipos del ejercicio, o «Peso corporal» si no necesita ninguno. */
  equipmentLabel(exercise: Exercise): string {
    return exercise.equipments.length === 0
      ? 'Peso corporal'
      : exercise.equipments.map((item) => item.name).join(' · ');
  }

  onName(value: string): void {
    this.nameValue = value;
    this.name$.next(value);
  }

  /** Abre la selección para cambiar de músculo sin tocar el filtro vigente. */
  openMuscles(): void {
    this.previewMuscleId = null;
    this.changing = true;
    this.mode = 'muscles';
    this.focusSelection();
  }

  /**
   * «Volver» de la selección: cierra el panel en la apertura inicial (sin
   * músculo) o regresa a la lista si ya había uno elegido.
   */
  onBackFromSelection(): void {
    if (this.pinnedMuscleId === null) {
      this.changing = false;
      this.cancelled.emit();
      return;
    }

    this.previewMuscleId = null;
    this.changing = false;
    this.mode = 'list';
    this.cdr.detectChanges();
    this.muscleSummary?.focusChangeButton();
  }

  /**
   * Selecciona un músculo (zona o chip), aplica el filtro obligatorio y vuelve
   * a la lista.
   */
  onSelectMuscle(muscleId: string): void {
    this.previewMuscleId = null;
    this.changing = false;
    this.pinnedMuscleId = muscleId;
    this.applyFilters({ name: this.filters.name, muscleId });
    this.mode = 'list';
    this.cdr.detectChanges();
    this.muscleSummary?.focusChangeButton();
  }

  /**
   * Quita el nombre y vuelve a la selección de músculo. El músculo sigue
   * elegido; nunca se muestra una lista sin filtro.
   */
  clearName(): void {
    const muscleId = this.pinnedMuscleId ?? undefined;
    this.nameValue = '';
    this.name$.next('');
    this.filters = { name: '', muscleId };
    this.loadFirstPage();
    this.previewMuscleId = null;
    this.changing = true;
    this.mode = 'muscles';
    this.focusSelection();
  }

  /** Hover/foco en zona o chip: solo ilumina, nunca filtra en vivo. */
  onPreview(muscleId: string | null): void {
    this.previewMuscleId = muscleId;
  }

  /** `Esc`: en la lista vuelve a la selección; en la selección actúa como Volver. */
  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') {
      return;
    }

    event.stopPropagation();

    if (this.mode === 'list') {
      this.openMuscles();
      return;
    }

    this.onBackFromSelection();
  }

  retry(): void {
    this.loadFirstPage();
  }

  retryMuscles(): void {
    this.loadMuscles();
  }

  /** Giro: conserva filtro, selección y foco; no lanza peticiones. */
  onFlip(): void {
    this.previewMuscleId = null;
    this.mascotView = this.mascotView === 'front' ? 'back' : 'front';
  }

  loadMore(): void {
    if (
      this.loading ||
      this.loadingMore ||
      this.error ||
      this.filters.muscleId === undefined ||
      this.page >= this.totalPages
    ) {
      return;
    }

    this.loadingMore = true;

    this.loadSubscription = this.exerciseService
      .getExercises(this.buildQuery(this.page + 1), skipGlobalLoading())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.items = this.merge(this.items, result.items);
          this.page = result.page;
          this.totalPages = result.totalPages;
          this.loadingMore = false;
        },
        error: () => {
          this.loadingMore = false;
        },
      });
  }

  // Las peticiones del catálogo usan `skipGlobalLoading()`: el picker ya muestra
  // su propio spinner y el overlay global (ANG-023) robaría la interacción de
  // la mascota durante 600 ms. No se modifica el `LoadingService` ni el
  // comportamiento de otras pantallas.
  private loadMuscles(): void {
    this.musclesSubscription?.unsubscribe();
    this.musclesLoading = true;
    this.musclesError = false;

    this.musclesSubscription = this.muscleService
      .getAllActiveMuscles(skipGlobalLoading())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (muscles) => {
          this.muscles = muscles;
          this.musclesLoading = false;
          this.musclesError = false;

          const zones = resolveAllZones(muscles);
          this.frontZones = zones.front;
          this.backZones = zones.back;
          this.ensureAvailableView();
          this.dropMissingPinned();
        },
        error: () => {
          this.muscles = [];
          this.frontZones = [];
          this.backZones = [];
          this.musclesLoading = false;
          this.musclesError = true;
          this.pinnedMuscleId = null;
          this.previewMuscleId = null;
          this.filters = { name: this.filters.name };
          this.items = [];
          this.page = 1;
          this.totalPages = 1;
          this.loading = false;
          this.loadingMore = false;
          this.error = false;
          this.mode = 'muscles';
        },
      });
  }

  /** Si solo una vista tiene zonas, se muestra esa y se oculta el giro. */
  private ensureAvailableView(): void {
    if (this.frontZones.length === 0 && this.backZones.length > 0) {
      this.mascotView = 'back';
      return;
    }

    if (this.backZones.length === 0) {
      this.mascotView = 'front';
    }
  }

  /** Un músculo fijado que ya no existe no puede dejar una lista sin filtro. */
  private dropMissingPinned(): void {
    const pinned = this.pinnedMuscleId;
    if (pinned === null || this.muscles.some((muscle) => muscle.id === pinned)) {
      return;
    }

    this.pinnedMuscleId = null;
    this.previewMuscleId = null;
    this.filters = { name: this.filters.name };
    this.items = [];
    this.page = 1;
    this.totalPages = 1;
    this.loading = false;
    this.loadingMore = false;
    this.error = false;
    this.mode = 'muscles';
  }

  private applyFilters(next: CatalogFilters): void {
    if (
      next.name === this.filters.name &&
      (next.muscleId ?? null) === (this.filters.muscleId ?? null)
    ) {
      return;
    }

    this.filters = next;
    this.loadFirstPage();
  }

  /** En la selección el foco estable es la X; Tab llega después a las zonas. */
  private focusSelection(): void {
    this.cdr.detectChanges();
    this.closeButton?.nativeElement.focus();
  }

  private buildQuery(page: number): GetExercisesQuery {
    const query: GetExercisesQuery = {
      page,
      pageSize: PAGE_SIZE,
      name: this.filters.name,
    };

    return this.filters.muscleId === undefined
      ? query
      : { ...query, muscleId: this.filters.muscleId };
  }

  private loadFirstPage(): void {
    this.loadSubscription?.unsubscribe();

    // El filtro por músculo es obligatorio: sin él no se carga ninguna lista.
    if (this.filters.muscleId === undefined) {
      this.items = [];
      this.page = 1;
      this.totalPages = 1;
      this.loading = false;
      this.loadingMore = false;
      this.error = false;
      return;
    }

    this.items = [];
    this.page = 1;
    this.totalPages = 1;
    this.loading = true;
    this.loadingMore = false;
    this.error = false;

    this.loadSubscription = this.exerciseService
      .getExercises(this.buildQuery(1), skipGlobalLoading())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.items = this.merge([], result.items);
          this.page = result.page;
          this.totalPages = result.totalPages;
          this.loading = false;
        },
        error: () => {
          this.loading = false;
          this.error = true;
        },
      });
  }

  private merge(current: readonly Exercise[], incoming: readonly Exercise[]): Exercise[] {
    const seen = new Set(current.map((item) => item.id));
    return [...current, ...incoming.filter((item) => !seen.has(item.id))];
  }
}
