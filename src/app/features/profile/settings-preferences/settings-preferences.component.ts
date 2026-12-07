import { ChangeDetectionStrategy, Component } from '@angular/core';

import { CardComponent } from '../../../shared/components/card/card.component';
import { ThemeToggleComponent } from '../../../shared/components/theme-toggle/theme-toggle.component';

/**
 * Sección «Preferencias» — ANG-019 (D6(a)).
 *
 * Presentacional: reutiliza `app-theme-toggle` y el `ThemeService` compartido
 * (root). No inyecta ni duplica lógica de tema, no persiste nada propio y no
 * depende del perfil: se mantiene disponible en todos los estados.
 */
@Component({
  selector: 'app-settings-preferences',
  standalone: true,
  imports: [CardComponent, ThemeToggleComponent],
  templateUrl: './settings-preferences.component.html',
  styleUrl: './settings-preferences.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPreferencesComponent {}
