import { Component, Input } from '@angular/core';

/** Variantes del botón (docs/design/design-system.md §7.1). */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

/**
 * Botón base (catálogo §7.1). Standalone, con tokens del Design System,
 * sin iconos (D-03/E6: la iconografía queda pendiente de autorización).
 */
@Component({
  selector: 'app-button',
  standalone: true,
  template: `
    <button
      class="app-button"
      [class.app-button--primary]="variant === 'primary'"
      [class.app-button--secondary]="variant === 'secondary'"
      [class.app-button--ghost]="variant === 'ghost'"
      [class.app-button--danger]="variant === 'danger'"
      [class.app-button--icon-only]="iconOnly"
      [class.app-button--circular]="circular"
      [class.app-button--loading]="loading"
      [type]="type"
      [disabled]="disabled || loading"
      [attr.aria-busy]="loading ? 'true' : null"
      [attr.aria-pressed]="pressed === undefined ? null : pressed"
      [attr.aria-label]="ariaLabel || null"
      [attr.title]="tooltip || null"
    >
      @if (loading) {
        <span class="app-button__spinner" aria-hidden="true"></span>
      }
      <ng-content />
    </button>
  `,
  styleUrl: './button.component.scss',
})
export class ButtonComponent {
  /** Variante visual (§7.1): `primary`, `secondary` (outline) o `ghost`. */
  @Input() variant: ButtonVariant = 'primary';

  /** Tipo nativo del botón. */
  @Input() type: 'button' | 'submit' | 'reset' = 'button';

  /** Estado deshabilitado (`aria-disabled` implícito por el elemento nativo). */
  @Input() disabled = false;

  /** Estado de carga: muestra indicador y `aria-busy` (§7.1). */
  @Input() loading = false;

  /**
   * Estado pulsado de un botón conmutable.
   * Solo renderiza `aria-pressed` cuando se define; el resto de botones no
   * cambian (retrocompatible, ANG-017).
   */
  @Input() pressed?: boolean;

  /**
   * Variante solo-icono (ANG-017): cuadrada de 44×44 sin relleno lateral.
   * El consumidor debe aportar una etiqueta accesible (texto visualmente
   * oculto o `ariaLabel`, añadido en ANG-035).
   */
  @Input() iconOnly = false;

  /**
   * Nombre accesible del botón nativo — ANG-035/D3(a). Vacío = sin atributo,
   * por lo que los consumidores existentes no cambian (retrocompatible).
   */
  @Input() ariaLabel = '';

  /** Tooltip nativo (`title`) del botón — ANG-035/D3(a). Vacío = sin atributo. */
  @Input() tooltip = '';

  /** Forma circular; su efecto visual se aprecia con `iconOnly` (ANG-035/D3(a)). */
  @Input() circular = false;
}
