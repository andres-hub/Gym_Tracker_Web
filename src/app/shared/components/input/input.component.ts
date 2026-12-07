import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';

let nextInputId = 0;

/**
 * Icono leading opcional del campo (DS §7.2, variante «con icono leading»:
 * sobre, candado, usuario). Es un **slot visual** con valor por defecto `''`
 * (sin icono → sin efecto, la API pública no cambia para quien no lo pasa).
 *
 * Excepción autorizada por el usuario para ANG-003 (2.ª corrección visual):
 * SVG en línea hechos a mano en la plantilla (sin librerías, sin instalar
 * nada; `package.json` intacto). **D-03/Lucide sigue pendiente** de
 * autorización aparte.
 */
export type InputIcon = '' | 'user' | 'email' | 'lock' | 'search';

/**
 * Campo de texto base (catálogo §7.2): variantes `text`/`email` y `password`
 * con estado de error de validación, más icono leading opcional (`icon`) y
 * acción opcional proyectada dentro del control (`[appInputAction]`).
 * Standalone y con tokens del Design System.
 *
 * Nota (D-03/E6): la acción proyectada permite alojar el ojo de visibilidad
 * de contraseña de ANG-003 dentro del campo; esos SVG en línea están
 * autorizados explícitamente para esa pantalla. La API pública no cambia.
 */
@Component({
  selector: 'app-input',
  standalone: true,
  template: `
    <div class="app-input">
      <label class="app-input__label" [for]="inputId">{{ label }}</label>
      <div class="app-input__control" [class.app-input__control--invalid]="invalid">
        @if (icon !== '' && !multiline) {
          <span class="app-input__icon" aria-hidden="true">
            @switch (icon) {
              @case ('user') {
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.75"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  focusable="false"
                >
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              }
              @case ('email') {
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.75"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  focusable="false"
                >
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m3.6 7 8.4 6 8.4-6" />
                </svg>
              }
              @case ('lock') {
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.75"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  focusable="false"
                >
                  <rect x="4" y="10" width="16" height="11" rx="2" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                </svg>
              }
              @case ('search') {
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.75"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  focusable="false"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
              }
            }
          </span>
        }
        @if (multiline) {
          <textarea
            class="app-input__field app-input__field--multiline"
            [class.app-input__field--invalid]="invalid"
            [id]="inputId"
            [name]="name"
            [placeholder]="placeholder"
            [value]="value"
            [disabled]="disabled"
            [attr.maxlength]="maxlength ?? null"
            [attr.aria-invalid]="invalid ? 'true' : null"
            [attr.aria-describedby]="describedBy"
            rows="3"
            (input)="onInput($event)"
          ></textarea>
        } @else {
          <input
            class="app-input__field"
            [class.app-input__field--invalid]="invalid"
            [class.app-input__field--icon]="icon !== ''"
            [id]="inputId"
            [type]="type"
            [name]="name"
            [placeholder]="placeholder"
            [value]="value"
            [disabled]="disabled"
            [attr.autocomplete]="autocomplete ?? null"
            [attr.inputmode]="inputmode ?? null"
            [attr.maxlength]="maxlength ?? null"
            [attr.step]="step ?? null"
            [attr.aria-invalid]="invalid ? 'true' : null"
            [attr.aria-describedby]="describedBy"
            (input)="onInput($event)"
          />
        }
        <!-- Acción opcional alineada a la derecha dentro del control (p. ej. ojo de contraseña). -->
        <ng-content select="[appInputAction]" />
      </div>
      @if (hint.length > 0) {
        <p class="app-input__hint" [id]="hintId">{{ hint }}</p>
      }
      @if (invalid && errorMessage.length > 0) {
        <p class="app-input__error" [id]="errorId" role="alert">{{ errorMessage }}</p>
      }
    </div>
  `,
  styleUrl: './input.component.scss',
})
export class InputComponent {
  /** Etiqueta visible asociada al campo (§8: la etiqueta visible es obligatoria). */
  @Input() label = '';

  /**
   * Tipo de campo: `text`, `email`, `password`, `number` o `date`.
   * `date` es retrocompatible: usa el control nativo y conserva label, hint,
   * error y ARIA (ANG-017, T1).
   */
  @Input() type: 'text' | 'email' | 'password' | 'number' | 'date' = 'text';

  /** Estrategia `inputmode` nativa (p. ej. `numeric` para intervalos). */
  @Input() inputmode?: 'numeric' | 'decimal' | 'text';

  /** Nombre nativo del campo (formularios). */
  @Input() name = '';

  /** Placeholder del campo (§8: no sustituye a la etiqueta). */
  @Input() placeholder = '';

  /** Valor actual del campo. */
  @Input() value = '';

  /** Texto de ayuda asociado mediante `aria-describedby`. */
  @Input() hint = '';

  /** Estado de error de validación (§7.2). */
  @Input() invalid = false;

  /** Mensaje de error de validación, asociado mediante `aria-describedby`. */
  @Input() errorMessage = '';

  /** Estrategia `autocomplete` nativa (p. ej. `email`, `current-password`). */
  @Input() autocomplete?: string;

  /** Estado deshabilitado. */
  @Input() disabled = false;

  /**
   * Renderiza un `<textarea>` en lugar de un `<input>` (p. ej. descripción de
   * rutina en ANG-012), conservando label, hint, error y ARIA del componente.
   */
  @Input() multiline = false;

  /** `maxlength` nativo opcional (solo si el consumidor lo define). */
  @Input() maxlength?: number;

  /**
   * Paso nativo del control numérico (`step`) — ANG-035/D2(a).
   * Opcional y retrocompatible: `undefined` no renderiza el atributo y el
   * navegador conserva su paso por defecto. Solo afecta al `<input>`.
   */
  @Input() step?: number | 'any';

  /**
   * Icono leading opcional (DS §7.2). Por defecto `''`: sin icono ni cambios
   * visuales ni estructurales en quienes no lo pasan.
   */
  @Input() icon: InputIcon = '';

  /** Emite el valor del campo en cada cambio. */
  @Output() readonly valueChange = new EventEmitter<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly inputId = `app-input-${nextInputId++}`;
  readonly hintId = `${this.inputId}-hint`;
  readonly errorId = `${this.inputId}-error`;

  get describedBy(): string | null {
    const ids = [this.hint.length > 0 ? this.hintId : null, this.invalid && this.errorMessage.length > 0 ? this.errorId : null];
    const visible = ids.filter((id): id is string => id !== null);
    return visible.length > 0 ? visible.join(' ') : null;
  }

  onInput(event: Event): void {
    const field = event.target as HTMLInputElement | HTMLTextAreaElement;
    this.valueChange.emit(field.value);
  }

  /**
   * Enfoca el control nativo. Retrocompatible; lo usa el filtro de fechas del
   * historial para llevar el foco a «Hasta» cuando el rango es inválido.
   */
  focus(): void {
    const field = this.host.nativeElement.querySelector<HTMLElement>(
      'input, textarea',
    );
    field?.focus();
  }
}
