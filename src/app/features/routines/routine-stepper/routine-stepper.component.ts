import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Paso del flujo de rutinas: 1 = Rutina, 2 = Ejercicios, 3 = Ejercicio (panel). */
export type RoutineStep = 1 | 2 | 3;

/** Estado visual y semántico de un paso. */
export type RoutineStepState = 'current' | 'completed' | 'upcoming';

/** Etapas base del flujo; el paso del panel se añade solo con el panel abierto. */
const BASE_STEPS = ['Rutina', 'Ejercicios'] as const;
const PANEL_STEPS = ['Rutina', 'Ejercicios', 'Ejercicio'] as const;

/**
 * Indicador de progreso del flujo de rutinas — ANG-030 / ANG-031.
 *
 * Muestra «Rutina» → «Ejercicios» y añade «Ejercicio» solo mientras el panel de
 * agregar/editar está abierto (`showExerciseStep`). El paso 3 no es una ruta:
 * representa ese panel y solo existe en el DOM cuando la pantalla lo indica.
 *
 * Navegación (D3(a) + D7(a) + ANG-035/D4(a)): el paso 1 completado se enlaza
 * con `routineLink`; el paso 2 se enlaza con `exercisesLink` cuando no es el
 * actual (avance en edición). Con `exercisesAction`, el paso 2 completado se
 * convierte en un botón que emite `exercisesActivate` (cierra el panel) en
 * lugar de navegar a la misma URL. El paso 3 nunca es enlace. Los pasos
 * actuales, los pendientes sin destino y el paso 1 de creación no son
 * interactivos. El estado se comunica con `aria-current="step"` y con texto
 * oculto, no solo con color.
 */
@Component({
  selector: 'app-routine-stepper',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './routine-stepper.component.html',
  styleUrl: './routine-stepper.component.scss',
})
export class RoutineStepperComponent {
  /** Paso actual de la pantalla; el modo crear/editar no lo altera. */
  @Input() current: RoutineStep = 1;

  /**
   * Destino del paso 1 cuando está completado y existe una ruta válida.
   * `null` en creación (no hay vuelta), en el paso 1 y con el panel abierto.
   */
  @Input() routineLink: string | null = null;

  /**
   * Destino del paso 2 para avanzar desde el paso 1 en edición (D7(a)).
   * `null` en creación, en el paso 2 (ya es el actual) y con el panel abierto.
   */
  @Input() exercisesLink: string | null = null;

  /**
   * Añade el paso 3 «Ejercicio» al DOM. Solo se activa mientras el panel de
   * agregar/editar está abierto; con el panel cerrado el flujo tiene 2 pasos.
   */
  @Input() showExerciseStep = false;

  /**
   * Convierte «Ejercicios» en una acción (cierra el panel) en lugar de un
   * enlace — ANG-035/D4(a). Solo actúa sobre el paso 2 completado.
   */
  @Input() exercisesAction = false;

  /** Deshabilita la acción «Ejercicios» mientras se guarda (ANG-035). */
  @Input() exercisesActionDisabled = false;

  /** Emite al activar «Ejercicios»; la pantalla cierra el panel y enfoca. */
  @Output() readonly exercisesActivate = new EventEmitter<void>();

  /** Pasos visibles: 2 con el panel cerrado y 3 con el panel abierto. */
  get steps(): readonly string[] {
    return this.showExerciseStep ? PANEL_STEPS : BASE_STEPS;
  }

  stateOf(index: number): RoutineStepState {
    const position = index + 1;
    if (position === this.current) {
      return 'current';
    }
    return position < this.current ? 'completed' : 'upcoming';
  }

  /**
   * Destino navegable de cada paso: el 1 completed con `routineLink`, el 2 con
   * `exercisesLink` cuando no es el actual, y el 3 nunca.
   */
  linkFor(index: number): string | null {
    if (index === 0) {
      return this.stateOf(index) === 'completed' ? this.routineLink : null;
    }
    if (index === 1) {
      return this.stateOf(index) === 'current' ? null : this.exercisesLink;
    }
    return null;
  }

  /**
   * «Ejercicios» como acción de estado: solo el paso 2 completado cuando la
   * pantalla lo pide (panel abierto en el paso 3).
   */
  isExercisesAction(index: number): boolean {
    return index === 1 && this.exercisesAction && this.stateOf(index) === 'completed';
  }

  /** Texto accesible: «Paso X de 2/3, actual/completado/pendiente». */
  statusText(index: number): string {
    const state = this.stateOf(index);
    const label =
      state === 'current' ? 'actual' : state === 'completed' ? 'completado' : 'pendiente';
    return `Paso ${index + 1} de ${this.steps.length}, ${label}`;
  }
}
