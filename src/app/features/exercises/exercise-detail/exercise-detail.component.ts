import { Location } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import {
  EXERCISE_DIFFICULTY_LABELS,
  Exercise,
} from '../../../core/models/exercise.model';
import { ExerciseAnimationService } from '../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../core/services/exercise.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { ExerciseDemoComponent } from '../../../shared/components/exercise-demo/exercise-demo.component';

/** Póster de reserva cuando el ejercicio no tiene animación publicada (D5). */
const FALLBACK_POSTER = '/assets/mascot/mascot-front-down.png';

/**
 * Detalle de ejercicio — ANG-026.
 *
 * Consume `GET /api/exercises/{id}` y monta la animación del manifiesto
 * (`ExerciseDemoComponent`). Si el `slug` no está publicado, muestra el póster
 * de la mascota (D5). El vídeo se abre en pestaña nueva (D6) cuando la API lo
 * expone.
 */
@Component({
  selector: 'app-exercise-detail',
  standalone: true,
  imports: [
    ButtonComponent,
    EmptyStateComponent,
    ExerciseDemoComponent,
    RouterLink,
    SpinnerComponent,
  ],
  templateUrl: './exercise-detail.component.html',
  styleUrl: './exercise-detail.component.scss',
})
export class ExerciseDetailComponent implements OnInit {
  exercise: Exercise | null = null;
  loading = true;
  error = false;

  /** El manifiesto ya se consultó (evita parpadeo entre demo y póster). */
  animationReady = false;

  /** Hay animación publicada para este `slug`. */
  hasAnimation = false;

  /** Póster de reserva (D5). */
  readonly fallbackPoster = FALLBACK_POSTER;

  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly exerciseService = inject(ExerciseService);
  private readonly animationService = inject(ExerciseAnimationService);
  private readonly destroyRef = inject(DestroyRef);

  private loadSubscription?: Subscription;
  private animationSubscription?: Subscription;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load(id);
  }

  /** Etiqueta de la dificultad. */
  get difficultyLabel(): string {
    return this.exercise === null
      ? ''
      : EXERCISE_DIFFICULTY_LABELS[this.exercise.difficulty];
  }

  /** Músculos secundarios (los que no son el primario). */
  get secondaryMuscles(): string[] {
    if (this.exercise === null) {
      return [];
    }
    return this.exercise.muscles.filter((item) => item.role === 2).map((item) => item.name);
  }

  /** Enlace de vídeo, si la API lo expone. */
  get videoUrl(): string | null {
    return this.exercise?.videoUrl ?? null;
  }

  /** Vuelve al listado conservando su estado de navegación. */
  goBack(): void {
    this.location.back();
  }

  /** Reintenta la carga del detalle. */
  retry(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load(id);
  }

  private load(id: string): void {
    this.loadSubscription?.unsubscribe();
    this.animationSubscription?.unsubscribe();

    this.exercise = null;
    this.hasAnimation = false;
    this.animationReady = false;
    this.loading = true;
    this.error = false;

    this.loadSubscription = this.exerciseService
      .getExerciseById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (exercise) => {
          this.exercise = exercise;
          this.loading = false;
          this.resolveAnimation(exercise.slug);
        },
        error: () => {
          this.loading = false;
          this.error = true;
          this.animationReady = true;
        },
      });
  }

  private resolveAnimation(slug: string): void {
    this.animationSubscription = this.animationService
      .entry(slug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((entry) => {
        this.hasAnimation = entry !== null;
        this.animationReady = true;
      });
  }
}
