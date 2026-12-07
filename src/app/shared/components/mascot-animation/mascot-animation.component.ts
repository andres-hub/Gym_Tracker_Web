import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  NgZone,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';

/** Estados del ciclo decorativo de la mascota. */
export type MascotAnimationState =
  | 'idle'
  | 'greeting'
  | 'transformation'
  | 'celebration'
  | 'workout';

/** Orden del ciclo de cinco estados. */
export const MASCOT_ANIMATION_STATES: readonly MascotAnimationState[] = [
  'idle',
  'greeting',
  'transformation',
  'celebration',
  'workout',
];

/** Duración de cada estado (≈ 4 s). */
export const MASCOT_STATE_DURATION_MS = 4000;

const POSES = {
  standing: '/assets/mascot/mascot-standing.png',
  armsCrossed: '/assets/mascot/mascot-arms-crossed.png',
  thumbsUp: '/assets/mascot/mascot-thumbs-up.png',
} as const;

/**
 * Mascota animada decorativa — ANG-015.
 *
 * Reutiliza **solo** las cuatro poses runtime existentes (`standing`,
 * `arms-crossed`, `thumbs-up`; `not-found` no se usa aquí) y CSS, sin assets ni
 * dependencias nuevas. Ciclo de cinco estados cada ≈ 4 s:
 *
 * 1. `idle`: de pie, respiración sutil.
 * 2. `greeting`: brazos cruzados → pulgar arriba con crossfade.
 * 3. `transformation`: de pie con pulso de energía y crossfade a pulgar arriba.
 * 4. `celebration`: pulgar arriba con rebote y destellos CSS.
 * 5. `workout`: de pie con movimiento aproximado de sentadilla (no hay
 *    fotogramas reales de sentadilla entre los assets disponibles; se aproxima
 *    con traslación y escala).
 *
 * Es puramente decorativa (`aria-hidden`), no hace peticiones y respeta
 * `prefers-reduced-motion`: sin ciclo ni animación, pose `idle` estática.
 */
@Component({
  selector: 'app-mascot-animation',
  standalone: true,
  templateUrl: './mascot-animation.component.html',
  styleUrl: './mascot-animation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MascotAnimationComponent implements OnInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private timer: ReturnType<typeof setInterval> | null = null;

  /** Estado actual del ciclo. */
  state: MascotAnimationState = 'idle';

  /** El usuario prefiere movimiento reducido: no se inicia el ciclo. */
  reducedMotion = false;

  ngOnInit(): void {
    this.reducedMotion = this.prefersReducedMotion();
    if (this.reducedMotion) {
      return;
    }

    // Fuera de la zona de Angular: el ciclo decorativo no debe impedir que
    // `whenStable`/las pruebas de la pantalla consideren la vista estable.
    this.zone.runOutsideAngular(() => {
      this.timer = setInterval(
        () => this.zone.run(() => this.advance()),
        MASCOT_STATE_DURATION_MS,
      );
    });
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  /** Avanza un estado del ciclo (método público para pruebas). */
  advance(): void {
    if (this.reducedMotion) {
      this.state = 'idle';
      this.cdr.markForCheck();
      return;
    }

    const current = MASCOT_ANIMATION_STATES.indexOf(this.state);
    this.state =
      MASCOT_ANIMATION_STATES[(current + 1) % MASCOT_ANIMATION_STATES.length];
    this.cdr.markForCheck();
  }

  /** Pose de la capa base del estado actual. */
  get basePose(): string {
    switch (this.state) {
      case 'greeting':
        return POSES.armsCrossed;
      case 'celebration':
        return POSES.thumbsUp;
      case 'idle':
      case 'transformation':
      case 'workout':
      default:
        return POSES.standing;
    }
  }

  /** Pose de la capa superpuesta para el crossfade, si el estado lo usa. */
  get overlayPose(): string | null {
    return this.state === 'greeting' || this.state === 'transformation'
      ? POSES.thumbsUp
      : null;
  }

  private prefersReducedMotion(): boolean {
    return (
      this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    );
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
