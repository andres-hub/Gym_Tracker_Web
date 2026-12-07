import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';

let nextModalId = 0;

/**
 * Modal base (catálogo §7.10): overlay propio, sin CDK ni paquetes externos.
 * Accesibilidad (§8): `role="dialog"`, `aria-modal`, cierre con `Esc`,
 * foco inicial en el diálogo y retorno de foco al elemento disparador.
 *
 * Uso: `<app-modal [open]="visible" (closed)="visible = false">…</app-modal>`.
 */
@Component({
  selector: 'app-modal',
  standalone: true,
  template: `
    @if (open) {
      <div
        class="app-modal__overlay"
        [class.app-modal__overlay--alert]="variant === 'alert'"
        (click)="requestClose()"
      >
        <div
          #dialog
          class="app-modal__dialog"
          [class.app-modal__dialog--alert]="variant === 'alert'"
          [attr.role]="role"
          aria-modal="true"
          [attr.aria-labelledby]="ariaLabelledBy ?? (title.length > 0 ? titleId : null)"
          [attr.aria-label]="ariaLabelledBy === null && title.length === 0 ? 'Diálogo' : null"
          [attr.aria-describedby]="ariaDescribedBy"
          tabindex="-1"
          (click)="$event.stopPropagation()"
        >
          @if (title.length > 0) {
            <h2 class="app-modal__title" [id]="titleId">{{ title }}</h2>
          }
          <div class="app-modal__body">
            <ng-content />
          </div>
          <div class="app-modal__footer" [class.app-modal__footer--alert]="variant === 'alert'">
            <ng-content select="[appModalFooter]" />
          </div>
        </div>
      </div>
    }
  `,
  styleUrl: './modal.component.scss',
})
export class ModalComponent implements OnDestroy {
  private readonly document = inject(DOCUMENT);

  @ViewChild('dialog') private dialog?: ElementRef<HTMLElement>;

  /** Título del diálogo (asociado mediante `aria-labelledby`). */
  @Input() title = '';

  /** Rol semántico del diálogo; `alertdialog` para errores que requieren atención. */
  @Input() role: 'dialog' | 'alertdialog' = 'dialog';

  /** Id del elemento que rotula el diálogo cuando el título no se renderiza aquí. */
  @Input() ariaLabelledBy: string | null = null;

  /** Id del elemento que describe el diálogo. */
  @Input() ariaDescribedBy: string | null = null;

  /** Variante visual: `alert` añade animación y prioridad de apilado. */
  @Input() variant: 'default' | 'alert' = 'default';

  /** Se emite al solicitar el cierre (clic en overlay o tecla `Esc`). */
  @Output() readonly closed = new EventEmitter<void>();

  readonly titleId = `app-modal-${nextModalId++}-title`;

  private isOpen = false;
  private trigger: HTMLElement | null = null;
  private focusTimer: ReturnType<typeof setTimeout> | null = null;

  /** Controla la apertura: gestiona el foco inicial y el retorno de foco. */
  @Input()
  set open(value: boolean) {
    const wasOpen = this.isOpen;
    this.isOpen = value;
    if (value && !wasOpen) {
      this.trigger = this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
      this.focusTimer = setTimeout(() => this.dialog?.nativeElement.focus());
    } else if (!value && wasOpen) {
      this.cancelPendingFocus();
      this.trigger?.focus();
      this.trigger = null;
    }
  }

  get open(): boolean {
    return this.isOpen;
  }

  /** Cierre con `Esc` (§7.10). */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.requestClose();
  }

  /** Mantiene el foco dentro del diálogo mientras está abierto (§7.10/§8). */
  @HostListener('document:keydown.tab', ['$event'])
  onTab(event: KeyboardEvent): void {
    if (!this.isOpen || this.dialog === undefined) {
      return;
    }

    const dialog = this.dialog.nativeElement;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
          'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);

    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.document.activeElement;
    const inside = active instanceof Node && dialog.contains(active);

    if (event.shiftKey && (!inside || active === first || active === dialog)) {
      event.preventDefault();
      last.focus();
      return;
    }

    if (!event.shiftKey && (!inside || active === last)) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Solicita el cierre; la decisión de cerrar corresponde a la vista contenedora. */
  requestClose(): void {
    if (this.isOpen) {
      this.closed.emit();
    }
  }

  ngOnDestroy(): void {
    this.cancelPendingFocus();
    if (this.isOpen) {
      this.trigger?.focus();
      this.trigger = null;
    }
  }

  private cancelPendingFocus(): void {
    if (this.focusTimer !== null) {
      clearTimeout(this.focusTimer);
      this.focusTimer = null;
    }
  }
}
