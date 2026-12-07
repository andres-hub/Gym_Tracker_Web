import {
  ChangeDetectionStrategy,
  Component,
  Input,
} from '@angular/core';

/**
 * Avatar circular del perfil — ANG-019 (D4(a)).
 *
 * Presentacional y decorativo (`aria-hidden`): el nombre ya está en el campo
 * «Nombre», así que no se duplica el dato. No usa servicios, HTTP ni el
 * correo como fuente. Sin iniciales pinta un icono genérico.
 */
@Component({
  selector: 'app-profile-avatar',
  standalone: true,
  templateUrl: './profile-avatar.component.html',
  styleUrl: './profile-avatar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileAvatarComponent {
  /** Iniciales ya calculadas (`profileInitials`); vacías → icono. */
  @Input() initials = '';
}
