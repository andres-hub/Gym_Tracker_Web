import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';

import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { muscleGlowLayer } from '../../../../../shared/muscle-glow/muscle-glow';
import { MuscleView, ResolvedZone } from '../muscle-zones';

interface ZoneTooltip {
  readonly text: string;
  readonly left: number;
  readonly top: number;
  readonly below: boolean;
  readonly touch: boolean;
}

let nextMapId = 0;

/**
 * Mapa de la mascota — ANG-036/D5(a)/D6(a)/D7(a)/D12.
 *
 * Muestra las dos vistas apiladas y un overlay SVG con las zonas resueltas.
 * Cada zona es un botón enfocable con nombre accesible, tooltip visual al
 * hover/foco y glow; en reposo no se dibuja ninguna elipse. El botón de giro
 * sigue siendo un control real de 44×44.
 */
@Component({
  selector: 'app-muscle-map',
  standalone: true,
  imports: [ButtonComponent],
  templateUrl: './muscle-map.component.html',
  styleUrl: './muscle-map.component.scss',
})
export class ExerciseMuscleMapComponent implements OnChanges {
  @Input() frontZones: readonly ResolvedZone[] = [];
  @Input() backZones: readonly ResolvedZone[] = [];
  @Input() view: MuscleView = 'front';
  @Input() pinnedMuscleId: string | null = null;
  @Input() previewMuscleId: string | null = null;
  @Input() canFlip = true;
  /** Músculos que deben quedar iluminados a la vez (resumen del entrenamiento). */
  @Input() highlightedMuscleIds: readonly string[] = [];

  @Output() readonly flip = new EventEmitter<void>();
  @Output() readonly zonePreview = new EventEmitter<string | null>();
  @Output() readonly zonePin = new EventEmitter<string>();

  readonly tooltipId = `muscle-map-tooltip-${nextMapId++}`;
  tooltip: ZoneTooltip | null = null;
  focusedZoneId: string | null = null;

  /** Zona previsualizada por toque: el segundo toque selecciona. */
  touchPreviewId: string | null = null;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  get activeZones(): readonly ResolvedZone[] {
    return this.view === 'front' ? this.frontZones : this.backZones;
  }

  get activeViewBox(): string {
    return this.view === 'front' ? '0 0 1024 1536' : '0 0 843 1264';
  }

  get highlightLayers(): readonly {
    readonly src: string;
    readonly width: number;
    readonly height: number;
  }[] {
    if (this.highlightedMuscleIds.length === 0) {
      return [];
    }

    const highlighted = new Set(this.highlightedMuscleIds);
    const seen = new Set<string>();
    const layers: {
      src: string;
      width: number;
      height: number;
    }[] = [];

    for (const zone of this.activeZones) {
      if (!highlighted.has(zone.muscleId) || !this.hasGlow(zone)) {
        continue;
      }

      const layer = muscleGlowLayer(this.view, zone.muscleSlug);
      if (layer === null || seen.has(layer)) {
        continue;
      }

      seen.add(layer);
      layers.push({
        src: `assets/mascot/muscle-glow/${layer}.png`,
        width: this.glowWidth,
        height: this.glowHeight,
      });
    }

    return layers;
  }

  get flipLabel(): string {
    return this.view === 'front'
      ? 'Mostrar la espalda de la mascota'
      : 'Mostrar el frente de la mascota';
  }

  get viewStatus(): string {
    return this.view === 'front'
      ? 'Vista frontal de la mascota'
      : 'Vista trasera de la mascota';
  }

  /** URL de la capa de glow que debe mostrarse, si existe. */
  get glowUrl(): string | null {
    const preview = this.zoneFor(this.previewMuscleId);
    const pinned = this.zoneFor(this.pinnedMuscleId);
    const zone = preview && this.hasGlow(preview)
      ? preview
      : pinned && this.hasGlow(pinned)
        ? pinned
        : null;

    // Si esa zona ya forma parte de las iluminadas en conjunto, el glow se
    // pinta una sola vez desde `highlightLayers`.
    if (
      zone !== null &&
      this.highlightedMuscleIds.includes(zone.muscleId)
    ) {
      return null;
    }

    const layer = zone ? muscleGlowLayer(this.view, zone.muscleSlug) : null;

    return layer ? `assets/mascot/muscle-glow/${layer}.png` : null;
  }

  get glowWidth(): number {
    return this.view === 'front' ? 1024 : 768;
  }

  get glowHeight(): number {
    return this.view === 'front' ? 1536 : 1152;
  }

  hasGlow(zone: ResolvedZone): boolean {
    return muscleGlowLayer(zone.view, zone.muscleSlug) !== null;
  }

  private zoneFor(muscleId: string | null): ResolvedZone | null {
    if (!muscleId) {
      return null;
    }

    const zones = this.view === 'front' ? this.frontZones : this.backZones;
    return zones.find((zone) => zone.muscleId === muscleId) ?? null;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['view']) {
      this.tooltip = null;
      this.focusedZoneId = null;
      this.touchPreviewId = null;
    }
  }

  enterZone(zone: ResolvedZone, event: MouseEvent): void {
    this.zonePreview.emit(zone.muscleId);
    this.showTooltip(zone, event.clientX, event.clientY, false);
  }

  moveZone(event: MouseEvent): void {
    if (this.tooltip !== null) {
      this.positionTooltip(
        this.tooltip.text,
        event.clientX,
        event.clientY,
        this.tooltip.touch,
      );
    }
  }

  leaveZone(): void {
    // En táctil el tooltip es persistente hasta tocar fuera o seleccionar.
    if (this.isCoarsePointer() && this.touchPreviewId !== null) {
      return;
    }

    this.tooltip = null;
    this.zonePreview.emit(null);
  }

  focusZone(zone: ResolvedZone, event: FocusEvent): void {
    this.focusedZoneId = zone.zoneId;
    this.zonePreview.emit(zone.muscleId);
    const target = event.target as Element | null;
    const ellipse = target?.querySelector?.('ellipse');
    const rect = (ellipse ?? target)?.getBoundingClientRect();

    if (rect) {
      this.showTooltip(
        zone,
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
        this.touchPreviewId !== null,
      );
    }
  }

  blurZone(): void {
    this.focusedZoneId = null;

    if (this.isCoarsePointer() && this.touchPreviewId !== null) {
      return;
    }

    this.tooltip = null;
    this.zonePreview.emit(null);
  }

  /** Ratón: selecciona al primer clic. Táctil: primer toque previsualiza. */
  onZoneClick(zone: ResolvedZone, event: MouseEvent): void {
    if (!this.isCoarsePointer()) {
      this.pinZone(zone);
      return;
    }

    if (this.touchPreviewId === zone.muscleId) {
      this.pinZone(zone);
      return;
    }

    this.touchPreviewId = zone.muscleId;
    this.zonePreview.emit(zone.muscleId);
    this.showTooltip(zone, event.clientX, event.clientY, true);
  }

  pinZone(zone: ResolvedZone): void {
    this.tooltip = null;
    this.touchPreviewId = null;
    this.zonePin.emit(zone.muscleId);
  }

  onZoneKeydown(event: KeyboardEvent, zone: ResolvedZone): void {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.pinZone(zone);
  }

  /** Un toque fuera de una zona cierra la previsualización táctil. */
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.isCoarsePointer() || this.touchPreviewId === null) {
      return;
    }

    const target = event.target as Element | null;
    if (target?.closest('.muscle-map__zone')) {
      return;
    }

    this.clearTouchPreview();
  }

  onFlip(): void {
    this.flip.emit();
  }

  private clearTouchPreview(): void {
    this.touchPreviewId = null;
    this.tooltip = null;
    this.focusedZoneId = null;
    this.zonePreview.emit(null);
  }

  private isCoarsePointer(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: none), (pointer: coarse)').matches
    );
  }

  private showTooltip(
    zone: ResolvedZone,
    clientX: number,
    clientY: number,
    touch: boolean,
  ): void {
    this.positionTooltip(zone.muscleName, clientX, clientY, touch);
  }

  private positionTooltip(
    text: string,
    clientX: number,
    clientY: number,
    touch: boolean,
  ): void {
    const rect = this.host.nativeElement.getBoundingClientRect();
    const estimatedWidth = touch
      ? Math.min(200, window.innerWidth - 24)
      : Math.min(220, Math.max(72, text.length * 7.5 + 24));
    let left = clientX - rect.left;
    const top = clientY - rect.top;

    // Mantiene el tooltip dentro del ancho del mapa y evita recortes laterales.
    left = Math.min(Math.max(left, estimatedWidth / 2 + 6), rect.width - estimatedWidth / 2 - 6);
    if (rect.width <= estimatedWidth + 12) {
      left = rect.width / 2;
    }

    this.tooltip = {
      text,
      left,
      top,
      below: top < 54,
      touch,
    };
  }
}
