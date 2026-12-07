import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { distinctUntilChanged, filter, map, startWith } from 'rxjs';

import { ThemeService } from '../../core/services/theme.service';
import { MascotArmsCrossedComponent } from '../../shared/components/mascot-arms-crossed/mascot-arms-crossed.component';
import { authMascotForUrl } from './auth-layout.helpers';

/**
 * Layout de autenticación — ANG-003 (3.ª corrección visual): pantalla dividida
 * fiel a `assets/mockups/desktop/mockupRegisterPCDark.png`,
 * `assets/mockups/mobile/mockupRegisterMovilDark.png` (y variantes del mockup
 * compuesto `assets/mockups/mockupLoginRegister.png`) y §6.2 del Design System.
 *
 * - Panel izquierdo de marca: logotipo (variante por tema), eslogan en dos
 *   líneas (2.ª línea en el azul/cian del DS), **mascota protagonista a cuerpo
 *   entero** y, **superpuestos sobre ella** (esquina inferior-izquierda), los
 *   bullets «Entrena / Progresa / Supera tus límites», cada uno con su icono
 *   SVG en línea en círculo (mancuerna, gráfica, diana).
 * - **Sin conmutador de tema** en las pantallas de autenticación (ANG-024,
 *   D4): el único punto de cambio es Configuración.
 * - Columna derecha: tarjeta con el `<router-outlet>` pegada al panel para que
 *   ambas piezas se lean como una composición integrada.
 * - Móvil (<768 px): marca + lema a la izquierda, mascota recortada arriba a
 *   la derecha, bullets ocultos (§6.4) y tarjeta debajo.
 *
 * La plantilla vive en `auth-layout.component.html`; este archivo conserva solo
 * la configuración, el acceso al `ThemeService` y la derivación de la ruta
 * activa para montar la mascota animada en login (ANG-020) y en registro
 * (ANG-021), y la estática en el resto (D1/D7).
 *
 * Recursos locales de `src/assets/` servidos desde `/assets/` (copias idénticas
 * de los originales, con nombres técnicos en inglés; sin dependencias externas
 * al proyecto). Iconos SVG en línea hechos a mano (`currentColor`,
 * `aria-hidden`): sin librerías (D-03/Lucide sigue pendiente) y solo tokens
 * `--…` del DS (0 hex).
 */
@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [RouterOutlet, AsyncPipe, MascotArmsCrossedComponent],
  templateUrl: './auth-layout.component.html',
  styleUrl: './auth-layout.component.scss',
})
export class AuthLayoutComponent {
  readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);

  /**
   * Mascota según la ruta activa (D1): cruce de brazos en login (ANG-020),
   * pulgar arriba en registro (ANG-021) y estática en el resto. `startWith`
   * evita un primer fotograma estático en navegación directa y
   * `distinctUntilChanged` evita remontar el componente por navegaciones que no
   * cambian de pantalla.
   */
  readonly mascotKind$ = this.router.events.pipe(
    filter((event): event is NavigationEnd => event instanceof NavigationEnd),
    map((event) => authMascotForUrl(event.urlAfterRedirects)),
    startWith(authMascotForUrl(this.router.url)),
    distinctUntilChanged(),
  );

  /** Par y tiempos de ANG-020: brazos abajo → brazos cruzados. */
  readonly loginMascot = {
    downSrc: '/assets/mascot/mascot-front-down.png',
    upSrc: '/assets/mascot/mascot-front-arms-crossed.png',
    delay: '1.54s',
    duration: '0.91s',
  } as const;

  /** Par y tiempos de ANG-021: brazos abajo → pulgar arriba (D6). */
  readonly registerMascot = {
    downSrc: '/assets/mascot/mascot-front-down.png',
    upSrc: '/assets/mascot/mascot-front-thumbs-up.png',
    delay: '0.84s',
    duration: '0.72s',
  } as const;
}
