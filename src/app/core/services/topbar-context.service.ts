import { Injectable, Signal, signal } from '@angular/core';

/** Acción contextual de la franja superior (D7). */
export interface TopbarContextAction {
  /** Texto visible del botón. */
  readonly label: string;
  /** Nombre accesible del botón. */
  readonly ariaLabel: string;
  /** Estado deshabilitado; por defecto habilitado. */
  readonly disabled?: boolean;
  /** Acción que ejecuta el botón. */
  readonly run: () => void;
}

/**
 * Contexto opcional de la franja superior global — ANG-030 / ANG-037 (D7).
 *
 * Las pantallas publican aquí su título y su acción de volver; la franja del
 * shell los muestra a la izquierda y conserva a la derecha el cierre de sesión.
 * La sesión de entrenamiento añade subtítulo, acción propia y ocultación de las
 * acciones globales.
 */
export interface TopbarContext {
  /** Título contextual; es el `h1` único de la pantalla. */
  readonly title: string;
  /** Destino opcional del enlace de volver. */
  readonly backLink?: string;
  /** Nombre accesible opcional del enlace de volver. */
  readonly backLabel?: string;
  /**
   * Acción de volver para pantallas que necesitan navegar con estado propio.
   * Si se informa, la franja pinta un botón y ejecuta esta función.
   */
  readonly backAction?: () => void;
  /** Subtítulo bajo el título (p. ej. «Ejercicio 1 de N»). */
  readonly subtitle?: string;
  /** Acción contextual a la derecha del título. */
  readonly action?: TopbarContextAction;
  /** Oculta campana y cierre de sesión mientras esta pantalla está activa. */
  readonly hideGlobalActions?: boolean;
}

/**
 * Estado contextual de la franja — ANG-030 (T-ANG030-01).
 *
 * Un único estado global en `core`, sin dependencias entre features. Cada
 * pantalla recibe un token de propiedad al publicar y solo puede actualizar o
 * limpiar si sigue siendo la propietaria: así una destrucción tardía no borra
 * el contexto de la pantalla nueva en navegaciones rápidas.
 */
@Injectable({ providedIn: 'root' })
export class TopbarContextService {
  private readonly state = signal<TopbarContext | null>(null);
  private owner: symbol | null = null;

  /** Contexto vigente, de solo lectura para los consumidores. */
  readonly context: Signal<TopbarContext | null> = this.state.asReadonly();

  /** Publica el contexto y devuelve el token de propiedad. */
  setContext(context: TopbarContext): symbol {
    const token = Symbol('topbar-context');
    this.owner = token;
    this.state.set(context);
    return token;
  }

  /**
   * Actualiza el contexto conservando el token y la propiedad. Permite cambiar
   * subtítulo o estado de la acción sin recrear el contexto ni mover el foco.
   */
  update(token: symbol, context: TopbarContext): void {
    if (this.owner !== token) {
      return;
    }
    this.state.set(context);
  }

  /** Limpia solo si el token sigue siendo el propietario del contexto. */
  clear(token: symbol): void {
    if (this.owner !== token) {
      return;
    }

    this.reset();
  }

  /** Limpia el contexto incondicionalmente (logout/recarga). */
  reset(): void {
    this.owner = null;
    this.state.set(null);
  }
}
