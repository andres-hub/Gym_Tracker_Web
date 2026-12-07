import { DOCUMENT, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';

import { skipGlobalErrorAlert } from '../../../core/errors/alert-context';
import { ApiErrorService } from '../../../core/errors/api-error.service';
import { skipBackgroundRequest } from '../../../core/interceptors/loading-context';
import { Exercise } from '../../../core/models/exercise.model';
import { Muscle } from '../../../core/models/muscle.model';
import {
  WorkoutExerciseDetail,
  WorkoutSummaryNavigationState,
} from '../../../core/models/workout.model';
import { ExerciseService } from '../../../core/services/exercise.service';
import { MuscleService } from '../../../core/services/muscle.service';
import { TopbarContextService } from '../../../core/services/topbar-context.service';
import { WorkoutService } from '../../../core/services/workout.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { CardComponent } from '../../../shared/components/card/card.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ScrollableRegionDirective } from '../../../shared/directives/scrollable-region.directive';
import '../../../core/utils/locale-es-co';
import { ExerciseMuscleMapComponent } from '../../routines/routine-exercises/exercise-picker/muscle-map/muscle-map.component';
import {
  MuscleView,
  ResolvedZone,
  resolveAllZones,
} from '../../routines/routine-exercises/exercise-picker/muscle-zones';
import { isGuid } from '../workout-session/workout-session.helpers';

type SummaryPhase =
  | 'loading'
  | 'ready'
  | 'empty'
  | 'error'
  | 'invalidId';

type MuscleRole = 'primary' | 'secondary';

interface SummarySet {
  readonly setNumber: number;
  readonly weight: number;
  readonly repetitions: number;
}

interface SummaryExercise {
  readonly exerciseId: string;
  readonly name: string;
  readonly sets: readonly SummarySet[];
}

interface SummaryExerciseMuscle {
  readonly exercise: SummaryExercise;
  readonly role: MuscleRole;
}

interface SummaryMuscleGroup {
  readonly muscleId: string;
  readonly name: string;
  exercises: SummaryExerciseMuscle[];
}

const UNCLASSIFIED_ID = '__unclassified__';

/**
 * Resumen de un entrenamiento finalizado.
 *
 * Se abre justo después de `PATCH /api/workouts/{id}/finish` y también es una
 * ruta propia (`/workouts/{id}/summary`), por lo que sobrevive a una recarga.
 * Consume `GET /api/workouts/{id}/exercises` para las series realizadas y, para
 * cada ejercicio, su detalle del catálogo (`primaryMuscleId`/`muscles`) con el
 * fin de agrupar lo hecho por músculo afectado.
 *
 * La mascota muestra solo las zonas de los músculos afectados. Al seleccionar
 * un músculo (zona de la mascota o chip) se listan los ejercicios realizados
 * para ese músculo, distinguiendo el papel principal o secundario.
 */
@Component({
  selector: 'app-workout-summary',
  standalone: true,
  imports: [
    RouterLink,
    DecimalPipe,
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    SpinnerComponent,
    ScrollableRegionDirective,
    ExerciseMuscleMapComponent,
  ],
  templateUrl: './workout-summary.component.html',
  styleUrl: './workout-summary.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSummaryComponent implements OnInit {
  phase: SummaryPhase = 'loading';
  workoutId = '';
  routineName = '';

  exercises: SummaryExercise[] = [];
  groups: SummaryMuscleGroup[] = [];
  selectedMuscleId: string | null = null;
  /** La tarjeta muestra la cara de ejercicios del músculo seleccionado. */
  flipped = false;

  muscles: Muscle[] = [];
  frontZones: ResolvedZone[] = [];
  backZones: ResolvedZone[] = [];
  view: MuscleView = 'front';
  previewMuscleId: string | null = null;

  musclesLoading = false;
  musclesError = false;

  announcement = '';
  errorTitle = '';
  errorMessage = '';

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly workoutService = inject(WorkoutService);
  private readonly exerciseService = inject(ExerciseService);
  private readonly muscleService = inject(MuscleService);
  private readonly topbarContext = inject(TopbarContextService);
  private readonly apiErrorService = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly document = inject(DOCUMENT);

  @ViewChild('exerciseHeading') private exerciseHeading?: ElementRef<HTMLElement>;
  @ViewChild('musclesHeading') private musclesHeading?: ElementRef<HTMLElement>;

  ngOnInit(): void {
    this.workoutId = (
      this.route.snapshot.paramMap.get('workoutId') ?? ''
    ).trim();
    this.routineName = this.readRoutineName();

    const token = this.topbarContext.setContext({
      title: this.routineName || 'Resumen del entrenamiento',
      subtitle: 'Entrenamiento completado',
      backLink: '/workouts',
      backLabel: 'Volver al historial',
    });
    this.destroyRef.onDestroy(() => this.topbarContext.clear(token));

    this.load();
  }

  // ---------- Derivados ----------

  get totalSets(): number {
    return this.exercises.reduce(
      (total, exercise) => total + exercise.sets.length,
      0,
    );
  }

  get totalVolume(): number {
    return this.exercises.reduce(
      (total, exercise) => total + this.exerciseVolume(exercise),
      0,
    );
  }

  get selectedGroup(): SummaryMuscleGroup | null {
    if (this.selectedMuscleId === null) {
      return null;
    }

    return (
      this.groups.find(
        (group) => group.muscleId === this.selectedMuscleId,
      ) ?? null
    );
  }

  /** Ejercicios del músculo seleccionado o todos si no hay grupos. */
  get visibleExercises(): readonly SummaryExerciseMuscle[] {
    const group = this.selectedGroup;
    if (group !== null) {
      return group.exercises;
    }

    return this.exercises.map((exercise) => ({
      exercise,
      role: 'primary' as const,
    }));
  }

  get canFlip(): boolean {
    return this.frontZones.length > 0 && this.backZones.length > 0;
  }

  /** Músculos que se iluminan a la vez en la mascota. */
  get affectedMuscleIds(): readonly string[] {
    return this.groups
      .filter((group) => group.muscleId !== UNCLASSIFIED_ID)
      .map((group) => group.muscleId);
  }

  get visibleTitle(): string {
    return this.selectedGroup?.name ?? 'Ejercicios realizados';
  }

  get visibleSets(): number {
    return this.visibleExercises.reduce(
      (total, item) => total + item.exercise.sets.length,
      0,
    );
  }

  exerciseVolume(exercise: SummaryExercise): number {
    return exercise.sets.reduce(
      (total, set) => total + set.weight * set.repetitions,
      0,
    );
  }

  roleLabel(role: MuscleRole): string {
    return role === 'primary' ? 'Principal' : 'Secundario';
  }

  groupSets(group: SummaryMuscleGroup): number {
    return group.exercises.reduce(
      (total, item) => total + item.exercise.sets.length,
      0,
    );
  }

  // ---------- Selección de músculo ----------

  selectMuscle(muscleId: string): void {
    this.selectedMuscleId = muscleId;
    this.flipped = true;
    this.previewMuscleId = null;

    const group = this.selectedGroup;
    const zone = this.zoneFor(muscleId);
    if (zone !== null) {
      this.view = zone.view;
    }

    this.announcement =
      group === null
        ? ''
        : `Músculo ${group.name}: ${group.exercises.length} ejercicios realizados.`;
    this.cdr.markForCheck();

    // La cara frontal queda inerte al girar; el foco pasa al título visible.
    setTimeout(() => this.exerciseHeading?.nativeElement.focus());
  }

  showMuscles(): void {
    this.flipped = false;
    this.cdr.markForCheck();
    setTimeout(() => this.musclesHeading?.nativeElement.focus());
  }

  onZonePreview(muscleId: string | null): void {
    this.previewMuscleId = muscleId;
  }

  onZonePin(muscleId: string): void {
    this.selectMuscle(muscleId);
  }

  onFlip(): void {
    this.view = this.view === 'front' ? 'back' : 'front';
    this.previewMuscleId = null;
  }

  // ---------- Carga ----------

  load(): void {
    this.phase = 'loading';
    this.errorTitle = '';
    this.errorMessage = '';
    this.exercises = [];
    this.groups = [];
    this.selectedMuscleId = null;
    this.musclesLoading = false;
    this.musclesError = false;
    this.cdr.markForCheck();

    if (!isGuid(this.workoutId)) {
      this.phase = 'invalidId';
      this.errorTitle = 'El identificador del entrenamiento no es válido';
      this.errorMessage =
        'Vuelve al historial y abre un entrenamiento desde una tarjeta.';
      this.cdr.markForCheck();
      return;
    }

    this.workoutService
      .getWorkoutExercises(this.workoutId, skipGlobalErrorAlert())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.exercises = list.map((exercise) =>
            this.toSummaryExercise(exercise),
          );

          if (
            this.exercises.length === 0 ||
            this.totalSets === 0
          ) {
            this.phase = 'empty';
            this.announcement =
              'Este entrenamiento no tiene series registradas.';
            this.cdr.markForCheck();
            return;
          }

          this.phase = 'ready';
          this.cdr.markForCheck();
          this.loadMuscleData();
        },
        error: (error: unknown) => this.handleError(error),
      });
  }

  private toSummaryExercise(
    exercise: WorkoutExerciseDetail,
  ): SummaryExercise {
    const sets = [...exercise.sets]
      .sort((left, right) => left.setNumber - right.setNumber)
      .map((set) => ({
        setNumber: set.setNumber,
        weight: set.weight,
        repetitions: set.repetitions,
      }));

    return {
      exerciseId: exercise.exerciseId,
      name: exercise.exerciseName,
      sets,
    };
  }

  private loadMuscleData(): void {
    this.musclesLoading = true;
    this.musclesError = false;

    const exerciseIds = [
      ...new Set(this.exercises.map((exercise) => exercise.exerciseId)),
    ];

    forkJoin({
      muscles: this.muscleService
        .getAllActiveMuscles(skipBackgroundRequest())
        .pipe(catchError(() => of([] as Muscle[]))),
      details: forkJoin(
        exerciseIds.map((id) =>
          this.exerciseService
            .getExerciseById(id, skipBackgroundRequest())
            .pipe(catchError(() => of(null))),
        ),
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ muscles, details }) => {
        this.muscles = muscles;
        const found = details.filter(
          (detail): detail is Exercise => detail !== null,
        );
        this.buildGroups(found);
        this.musclesLoading = false;
        this.cdr.markForCheck();
      });
  }

  private buildGroups(details: readonly Exercise[]): void {
    const byId = new Map(details.map((detail) => [detail.id, detail]));
    const groups = new Map<string, SummaryMuscleGroup>();
    const unclassified: SummaryExerciseMuscle[] = [];

    for (const exercise of this.exercises) {
      const detail = byId.get(exercise.exerciseId);
      const entries = detail === undefined ? [] : this.muscleEntries(detail);

      if (entries.length === 0) {
        unclassified.push({ exercise, role: 'primary' });
        continue;
      }

      const seen = new Set<string>();
      for (const entry of entries) {
        if (seen.has(entry.muscleId)) {
          continue;
        }
        seen.add(entry.muscleId);

        const name =
          this.muscles.find((muscle) => muscle.id === entry.muscleId)?.name ??
          entry.name;
        let group = groups.get(entry.muscleId);
        if (group === undefined) {
          group = { muscleId: entry.muscleId, name, exercises: [] };
          groups.set(entry.muscleId, group);
        }
        group.exercises.push({
          exercise,
          role: entry.role === 1 ? 'primary' : 'secondary',
        });
      }
    }

    if (unclassified.length > 0) {
      groups.set(UNCLASSIFIED_ID, {
        muscleId: UNCLASSIFIED_ID,
        name: 'Sin clasificar',
        exercises: unclassified,
      });
    }

    this.groups = [...groups.values()];
    this.musclesError = this.groups.length === 0;
    this.applyZones();

    const first =
      this.groups.find((group) => group.muscleId !== UNCLASSIFIED_ID) ??
      this.groups[0] ??
      null;
    this.selectedMuscleId = first?.muscleId ?? null;
    const zone = this.zoneFor(this.selectedMuscleId);
    if (zone !== null) {
      this.view = zone.view;
    }

    // Sin músculos no hay selección posible: se muestra directamente la lista
    // de ejercicios realizados en la cara posterior.
    if (this.groups.length === 0) {
      this.flipped = true;
    }
  }

  private muscleEntries(
    detail: Exercise,
  ): readonly { muscleId: string; name: string; role: 1 | 2 }[] {
    if (detail.muscles.length > 0) {
      return detail.muscles.map((muscle) => ({
        muscleId: muscle.muscleId,
        name: muscle.name,
        role: muscle.role,
      }));
    }

    if (detail.primaryMuscleId.length > 0) {
      return [
        {
          muscleId: detail.primaryMuscleId,
          name: detail.primaryMuscleName,
          role: 1,
        },
      ];
    }

    return [];
  }

  private applyZones(): void {
    const affected = new Set(this.groups.map((group) => group.muscleId));
    const zones = resolveAllZones(this.muscles);

    this.frontZones = zones.front.filter((zone) =>
      affected.has(zone.muscleId),
    );
    this.backZones = zones.back.filter((zone) =>
      affected.has(zone.muscleId),
    );
  }

  private zoneFor(muscleId: string | null): ResolvedZone | null {
    if (muscleId === null) {
      return null;
    }

    return (
      [...this.frontZones, ...this.backZones].find(
        (zone) => zone.muscleId === muscleId,
      ) ?? null
    );
  }

  private handleError(error: unknown): void {
    const apiError = this.apiErrorService.normalize(error);
    this.musclesLoading = false;

    if (apiError.kind === 'unauthorized') {
      return;
    }

    this.phase = 'error';
    this.errorTitle =
      apiError.kind === 'notFound'
        ? 'Entrenamiento no encontrado'
        : 'No pudimos cargar el resumen';
    this.errorMessage =
      apiError.kind === 'notFound'
        ? 'El entrenamiento ya no está disponible.'
        : 'Revisa la conexión e inténtalo de nuevo.';
    this.cdr.markForCheck();
  }

  private readRoutineName(): string {
    const navigation = this.router.getCurrentNavigation();
    const navigationState = navigation?.extras.state as
      | WorkoutSummaryNavigationState
      | undefined;
    if (
      typeof navigationState?.routineName === 'string' &&
      navigationState.routineName.trim().length > 0
    ) {
      return navigationState.routineName.trim();
    }

    const history = this.document.defaultView?.history.state as
      | WorkoutSummaryNavigationState
      | undefined;
    return typeof history?.routineName === 'string'
      ? history.routineName.trim()
      : '';
  }
}
