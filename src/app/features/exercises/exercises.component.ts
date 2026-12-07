import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Subscription, debounceTime, distinctUntilChanged, skip } from 'rxjs';

import {
  Exercise,
  ExerciseDifficulty,
  GetExercisesQuery,
} from '../../core/models/exercise.model';
import { ExerciseService } from '../../core/services/exercise.service';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { InputComponent } from '../../shared/components/input/input.component';
import { SpinnerComponent } from '../../shared/components/spinner/spinner.component';
import { ExerciseCardComponent } from './exercise-card/exercise-card.component';

/** Tamaño de página del contrato. */
const PAGE_SIZE = 20;

/** Debounce de la búsqueda por nombre. */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Biblioteca de ejercicios — ANG-026.
 *
 * Listado paginado (`GET /api/exercises`) con búsqueda por nombre (debounce) y
 * filtro por dificultad (D3). La paginación es por páginas (D2) y la animación
 * solo se monta en el detalle (D4).
 */
@Component({
  selector: 'app-exercises',
  standalone: true,
  imports: [
    ButtonComponent,
    EmptyStateComponent,
    ExerciseCardComponent,
    InputComponent,
    SpinnerComponent,
  ],
  templateUrl: './exercises.component.html',
  styleUrl: './exercises.component.scss',
})
export class ExercisesComponent {
  items: Exercise[] = [];
  page = 1;
  totalPages = 1;
  totalCount = 0;
  loading = false;
  error = false;

  nameValue = '';
  difficultyValue = '';

  private filters: GetExercisesQuery = {};
  private readonly name$ = new BehaviorSubject('');
  private loadSubscription?: Subscription;

  private readonly exerciseService = inject(ExerciseService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.name$
      .pipe(
        skip(1),
        debounceTime(SEARCH_DEBOUNCE_MS),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((name) => {
        const trimmed = name.trim();
        // Evita recargar dos veces cuando `clearFilters` ya recargó.
        if (trimmed === (this.filters.name ?? '')) {
          return;
        }
        this.filters = { ...this.filters, name: trimmed || undefined };
        this.loadFirstPage();
      });

    this.loadFirstPage();
  }

  /** Hay algún filtro aplicado. */
  get hasActiveFilters(): boolean {
    return this.nameValue.trim().length > 0 || this.difficultyValue.length > 0;
  }

  /** Catálogo vacío sin filtros (no es «sin resultados»). */
  get isEmptyCatalog(): boolean {
    return this.items.length === 0 && !this.hasActiveFilters;
  }

  onName(value: string): void {
    this.nameValue = value;
    this.name$.next(value);
  }

  onDifficulty(value: string): void {
    this.difficultyValue = value;
    const difficulty = value === '' ? undefined : (Number(value) as ExerciseDifficulty);
    this.filters = { ...this.filters, difficulty };
    this.loadFirstPage();
  }

  clearFilters(): void {
    this.nameValue = '';
    this.difficultyValue = '';
    this.filters = {};
    this.name$.next('');
    this.loadFirstPage();
  }

  retry(): void {
    this.loadFirstPage();
  }

  previousPage(): void {
    if (this.page > 1 && !this.loading) {
      this.loadPage(this.page - 1);
    }
  }

  nextPage(): void {
    if (this.page < this.totalPages && !this.loading) {
      this.loadPage(this.page + 1);
    }
  }

  private loadFirstPage(): void {
    this.loadPage(1);
  }

  private loadPage(page: number): void {
    this.loadSubscription?.unsubscribe();
    this.loading = true;
    this.error = false;

    this.loadSubscription = this.exerciseService
      .getExercises({ page, pageSize: PAGE_SIZE, ...this.filters })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.items = result.items;
          this.page = result.page;
          this.totalPages = Math.max(1, result.totalPages);
          this.totalCount = result.totalCount;
          this.loading = false;
        },
        error: () => {
          this.loading = false;
          this.error = true;
        },
      });
  }
}
