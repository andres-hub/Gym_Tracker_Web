import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  OnInit,
  Renderer2,
  ViewChild,
  inject,
} from '@angular/core';

import { ExerciseAnimationEntry } from '../../../core/models/exercise-animation.model';
import { ExerciseAnimationService } from '../../../core/services/exercise-animation.service';

/**
 * Demostración animada de un ejercicio.
 *
 * - Lee el manifiesto una sola vez (servicio con caché) y busca su `slug`.
 * - Si el ejercicio es de **nivel C** o no existe, muestra el póster.
 * - Si tiene hoja de sprites, la reproduce con `steps()` sobre `background-position`.
 * - La hoja **no se descarga hasta que el componente entra en pantalla**
 *   (`IntersectionObserver`); si el observador no existe (SSR, pruebas), se
 *   considera visible.
 * - Respeta `prefers-reduced-motion`: muestra el póster, sin animación.
 *
 * El fondo se aplica con `Renderer2` y no con `[style.background-image]`: el
 * saneador de Angular descarta los `url()` enlazados desde plantilla.
 *
 * La mascota es decorativa (`aria-hidden`); el nombre del ejercicio y los
 * músculos deben existir como texto real en la pantalla que lo use.
 */
@Component({
  selector: 'app-exercise-demo',
  standalone: true,
  templateUrl: './exercise-demo.component.html',
  styleUrl: './exercise-demo.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExerciseDemoComponent implements OnInit, AfterViewInit, OnDestroy {
  /** Identificador del ejercicio (`barbell-squat`, `bench-press`…). */
  @Input({ required: true }) slug!: string;

  /** Ancho máximo del componente; el alto lo marca la celda de la hoja. */
  @Input() maxWidth = '320px';

  /** Carga la hoja en cuanto existe el demo, sin esperar a IntersectionObserver. */
  @Input() eager = false;

  /** Entrada del manifiesto; `null` mientras carga o si no existe. */
  entry: ExerciseAnimationEntry | null = null;

  /** El usuario prefiere movimiento reducido. */
  reducedMotion = false;

  private readonly service = inject(ExerciseAnimationService);
  private readonly document = inject(DOCUMENT);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly renderer = inject(Renderer2);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('sheet') private sheetRef?: ElementRef<HTMLElement>;

  private observer: IntersectionObserver | null = null;
  private isVisible = false;
  private sheetApplied = false;

  ngOnInit(): void {
    this.reducedMotion = this.prefersReducedMotion();

    this.service.entry(this.slug).subscribe((entry) => {
      this.entry = entry;
      this.applySheet();
      this.cdr.markForCheck();
    });

    if (this.eager) {
      this.isVisible = true;
    } else {
      this.observeVisibility();
    }
  }

  ngAfterViewInit(): void {
    this.applySheet();
  }

  /**
   * Reaplica la hoja cuando el elemento ya existe.
   *
   * El `div` de la hoja se crea dentro de `@if (entry)`, así que en el momento
   * en que llega el manifiesto todavía no está en el DOM y `sheetRef` es
   * `undefined`. Este hook cierra ese hueco: se ejecuta después de cada
   * actualización de la vista y aplica el fondo en cuanto el nodo existe.
   */
  ngAfterViewChecked(): void {
    if (!this.sheetApplied && this.sheetRef && this.isVisible && this.playable) {
      this.applySheet();
    }
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  /** El componente está en pantalla: a partir de aquí se pide la hoja. */
  get visible(): boolean {
    return this.isVisible;
  }

  set visible(value: boolean) {
    if (this.isVisible === value) {
      return;
    }
    this.isVisible = value;
    this.applySheet();
  }

  /** ¿Se puede reproducir la hoja? (hay hoja y no hay movimiento reducido). */
  get playable(): boolean {
    return this.entry !== null && this.entry.sheet !== null && !this.reducedMotion;
  }

  /** Ancho total de la hoja (nº de celdas × 100 %). */
  get sheetSize(): string | null {
    return this.entry === null ? null : `${this.entry.frames * 100}% 100%`;
  }

  /** Duración del bucle: `frames / fps`. */
  get duration(): string {
    if (!this.entry || this.entry.fps <= 0) {
      return '0s';
    }
    return `${(this.entry.frames / this.entry.fps).toFixed(2)}s`;
  }

  /** Función de temporización que salta de celda en celda. */
  get timingFunction(): string | null {
    return this.entry === null ? null : `steps(${this.entry.frames}, jump-none)`;
  }

  /** Proporción de la celda, para que el contenedor no cambie de alto. */
  get aspectRatio(): string | null {
    return this.entry === null ? null : `${this.entry.cell[0]} / ${this.entry.cell[1]}`;
  }

  /** URL del póster (fallback). */
  get posterUrl(): string | null {
    return this.entry === null ? null : this.service.posterUrl(this.entry);
  }

  /** Aplica la hoja al elemento cuando ya existe, es visible y hay datos. */
  private applySheet(): void {
    const element = this.sheetRef?.nativeElement;
    const entry = this.entry;

    if (!element || !entry || !this.isVisible || !this.playable) {
      return;
    }

    const url = this.service.sheetUrl(entry);
    if (url === null) {
      return;
    }

    this.renderer.setStyle(element, 'background-image', `url("${url}")`);
    this.renderer.setStyle(element, 'background-size', `${entry.frames * 100}% 100%`);
    this.renderer.setStyle(element, 'animation-duration', this.duration);
    this.renderer.setStyle(
      element,
      'animation-timing-function',
      `steps(${entry.frames}, jump-none)`,
    );
    this.sheetApplied = true;
  }

  private observeVisibility(): void {
    const view = this.document.defaultView;
    const Observer = view?.IntersectionObserver;

    // Sin observador (SSR, pruebas) se considera visible.
    if (!Observer) {
      this.visible = true;
      return;
    }

    this.observer = new Observer(
      (entries) => {
        if (entries.some((item) => item.isIntersecting)) {
          this.visible = true;
          this.observer?.disconnect();
          this.cdr.markForCheck();
        }
      },
      { rootMargin: '120px' },
    );
    this.observer.observe(this.host.nativeElement);
  }

  private prefersReducedMotion(): boolean {
    return (
      this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')
        .matches ?? false
    );
  }
}
