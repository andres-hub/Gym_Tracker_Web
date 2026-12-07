import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';

/**
 * Registra los datos del locale `es-CO` para `formatNumber`/pipes locales
 * (ANG-007, D9). No cambia el `LOCALE_ID` global de la aplicación.
 *
 * Se importa como efecto secundario desde el Home para que el formato español
 * esté disponible tanto en la app como en las pruebas del componente.
 */
registerLocaleData(localeEsCo);
