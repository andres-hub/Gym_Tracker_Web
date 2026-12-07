import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
  isDevMode,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Observable,
  Subject,
  catchError,
  map,
  of,
  switchMap,
} from 'rxjs';

import { ExerciseAnimationEntry } from '../../../../core/models/exercise-animation.model';
import { ExerciseAnimationService } from '../../../../core/services/exercise-animation.service';
import { ExerciseService } from '../../../../core/services/exercise.service';
import { ExerciseDemoComponent } from '../../../../shared/components/exercise-demo/exercise-demo.component';
import { MascotAnimationComponent } from '../../../../shared/components/mascot-animation/mascot-animation.component';

/** Contenido resuelto para el ejercicio de un slide: demo o mascota de respaldo. */
type AnimationDisplay =
  | {
      readonly kind: 'demo';
      readonly exerciseId: string;
      readonly slug: string;
      readonly entry: ExerciseAnimationEntry;
    }
  | { readonly kind: 'fallback'; readonly exerciseId: string };

/** Resultado interno de resolver `slug` + entrada del manifiesto. */
interface SlugResolution {
  readonly exerciseId: string;
  readonly token: number;
  readonly slug: string;
  readonly entry: ExerciseAnimationEntry | null;
}

/** Petición de resolución de un ejercicio concreto. */
interface AnimationRequest {
  readonly exerciseId: string;
  readonly token: number;
}

/**
 * Animación del ejercicio dentro de un slide del carrusel — ANG-037 (D6).
 *
 * - Se monta **una instancia por slide**, encima de la tarjeta. Viaja con el
 *   carrusel; no hay una zona fija superior.
 * - Solo el slide **activo** resuelve `slug` + entrada con
 *   `ExerciseService.getSlug` (caché) y `ExerciseAnimationService` (manifiesto
 *   cacheado). Los slides inactivos muestran la mascota y no hacen peticiones.
 * - Al activarse un slide resuelve y sustituye la mascota por la demo; al
 *   desactivarse vuelve a la mascota e invalida cualquier respuesta pendiente.
 * - `switchMap` cancela la resolución anterior y un token descarta respuestas
 *   obsoletas.
 * - Renderiza **una sola** pieza: demo si hay hoja o póster, o mascota. Nunca
 *   ambas.
 * - El movimiento lo aporta el carrusel; este componente no anima la entrada
 *   del contenido. La altura del slot es fija por viewport para que demo y
 *   mascota ocupen lo mismo.
 * - El host no añade controles ni paradas de tabulación; el nombre del
 *   ejercicio sigue en el encabezado de la tarjeta.
 */
@Component({
  selector: 'app-workout-exercise-animation',
  standalone: true,
  imports: [ExerciseDemoComponent, MascotAnimationComponent],
  templateUrl: './workout-exercise-animation.component.html',
  styleUrl: './workout-exercise-animation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutExerciseAnimationComponent implements OnChanges {
  /** `exerciseId` del slide; `null` si no hay ejercicio. */
  @Input() exerciseId: string | null = null;

  /** Clave estable del slide (`routineExerciseId`). */
  @Input() slideKey: string | null = null;

  /** Solo el slide activo resuelve y muestra la demo. */
  @Input() active = false;

  /** Contenido resuelto; `null` mientras el slide está inactivo o sin ejercicio. */
  private display: AnimationDisplay | null = null;

  /** Emite al activarse un slide; cada emisión sustituye la resolución anterior. */
  private readonly requests$ = new Subject<AnimationRequest>();

  private readonly exerciseService = inject(ExerciseService);
  private readonly animationService = inject(ExerciseAnimationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  /** Token de la resolución vigente; las emisiones con otro token se descartan. */
  private requestToken = 0;
  /** Hay una resolución en vuelo para `lastRequestedExerciseId`. */
  private pending = false;
  private lastRequestedExerciseId: string | null = null;

  /** Slugs ya avisados en desarrollo para no repetir el warning. */
  private readonly warnedSlugs = new Set<string>();

  constructor() {
    this.requests$
      .pipe(
        switchMap(({ exerciseId, token }) =>
          this.exerciseService.getSlug(exerciseId).pipe(
            switchMap(
              (slug): Observable<{ slug: string; entry: ExerciseAnimationEntry | null }> => {
                const clean = typeof slug === 'string' ? slug.trim() : '';
                if (clean.length === 0) {
                  return of({ slug: '', entry: null });
                }
                return this.animationService
                  .entry(clean)
                  .pipe(map((entry) => ({ slug: clean, entry })));
              },
            ),
            catchError(() => of({ slug: '', entry: null })),
            map(
              (resolution): SlugResolution => ({
                ...resolution,
                exerciseId,
                token,
              }),
            ),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resolution) => {
        if (!this.active || resolution.token !== this.requestToken) {
          return; // Slide inactivo o respuesta obsoleta.
        }
        this.pending = false;
        this.applyResolution(resolution);
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    const activeChanged = changes['active'] !== undefined;
    const slideChanged = changes['slideKey'] !== undefined;
    const exerciseChanged = changes['exerciseId'] !== undefined;

    if (!activeChanged && !slideChanged && !exerciseChanged) {
      return;
    }

    // Un slide inactivo nunca resuelve: solo muestra la mascota.
    if (!this.active) {
      this.cancelPending();
      this.display = null;
      this.cdr.markForCheck();
      return;
    }

    const exerciseId = this.normalizeExerciseId();

    if (exerciseId === null) {
      this.cancelPending();
      this.display = { kind: 'fallback', exerciseId: '' };
      this.cdr.markForCheck();
      return;
    }

    // Si ya hay una resolución para este mismo ejercicio, no se repite.
    if (this.display !== null && this.display.exerciseId === exerciseId) {
      this.cdr.markForCheck();
      return;
    }

    if (this.pending && this.lastRequestedExerciseId === exerciseId) {
      return; // Ya se está resolviendo este mismo ejercicio.
    }

    this.requestToken += 1;
    this.pending = true;
    this.lastRequestedExerciseId = exerciseId;
    this.requests$.next({ exerciseId, token: this.requestToken });
  }

  /** Hay una demostración resoluble y el slide está activo. */
  get hasDemo(): boolean {
    return this.active && this.display?.kind === 'demo';
  }

  /** `slug` de la demo; cadena vacía mientras no hay demo. */
  get demoSlug(): string {
    return this.display?.kind === 'demo' ? this.display.slug : '';
  }

  /** Entrada del manifiesto de la demo; `null` mientras no hay demo. */
  get demoEntry(): ExerciseAnimationEntry | null {
    return this.display?.kind === 'demo' ? this.display.entry : null;
  }

  /**
   * Ancho máximo de la demo derivado de la celda de la hoja.
   *
   * - Retrato (alto > ancho): el ancho se reduce para que la **altura** ocupe el
   *   slot (factor `ancho/alto`).
   * - Panorámica (ancho > alto): el ancho ocupa el slot (factor 1).
   * - Celda inválida: `100%` del contenedor.
   *
   * Así la dimensión mayor queda dentro de 180–220 px sin deformar ni recortar.
   */
  demoMaxWidth(entry: ExerciseAnimationEntry | null): string {
    const cell = entry?.cell;
    const width = cell?.[0];
    const height = cell?.[1];

    if (
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      !(width > 0) ||
      !(height > 0)
    ) {
      return '100%';
    }

    const factor = Math.round(Math.min(1, width / height) * 1000) / 1000;
    return `calc(var(--workout-animation-slot, 13.75rem) * ${factor})`;
  }

  /** Aplica la resolución vigente del slide activo. */
  private applyResolution(resolution: SlugResolution): void {
    const { exerciseId, slug, entry } = resolution;

    if (slug.length > 0 && this.hasRenderableEntry(entry)) {
      this.display = { kind: 'demo', exerciseId, slug, entry };
    } else {
      this.display = { kind: 'fallback', exerciseId };
      if (slug.length > 0 && isDevMode()) {
        this.warnMissingAnimation(slug);
      }
    }

    this.cdr.markForCheck();
  }

  /** Una entrada sin hoja ni póster no puede renderizar nada útil. */
  private hasRenderableEntry(
    entry: ExerciseAnimationEntry | null,
  ): entry is ExerciseAnimationEntry {
    if (entry === null) {
      return false;
    }
    return (
      entry.sheet !== null ||
      (typeof entry.poster === 'string' && entry.poster.trim().length > 0)
    );
  }

  /** Invalida la resolución en vuelo y permite volver a pedir el ejercicio. */
  private cancelPending(): void {
    this.requestToken += 1;
    this.pending = false;
    this.lastRequestedExerciseId = null;
  }

  private normalizeExerciseId(): string | null {
    const value = typeof this.exerciseId === 'string' ? this.exerciseId.trim() : '';
    return value.length > 0 ? value : null;
  }

  private warnMissingAnimation(slug: string): void {
    if (this.warnedSlugs.has(slug)) {
      return;
    }
    this.warnedSlugs.add(slug);
    console.warn(`[ANG-037] No hay animación publicada para el slug "${slug}".`);
  }
}
