/**
 * Contrato de las animaciones de ejercicio (`/assets/mascot/exercises/manifest.json`).
 *
 * El manifiesto es la **única fuente de verdad**: qué ejercicios tienen animación,
 * cuántos fotogramas, a qué velocidad y en qué archivo. La base de datos no guarda
 * binarios; si algún día guarda algo, serán solo el `slug` y la versión.
 */

/** Nivel de detalle. El nivel C no tiene animación: solo póster. */
export type ExerciseTier = 'A' | 'B' | 'C';

/** Grupo muscular principal (para agrupar el catálogo y partir el manifiesto). */
export type ExerciseGroup =
  | 'legs'
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'full-body';

/** Vista del dibujo. */
export type ExerciseView = 'front' | 'side' | 'back';

/** Entrada del manifiesto para un ejercicio. */
export interface ExerciseAnimationEntry {
  /** Identificador estable. Coincide con la carpeta del ejercicio. */
  readonly slug: string;
  /** Nombre visible. */
  readonly name: string;
  /** Nivel de detalle. */
  readonly tier: ExerciseTier;
  /** Grupo muscular principal. */
  readonly group: ExerciseGroup;
  /** Vista del dibujo. */
  readonly view: ExerciseView;
  /** Músculos que se iluminan (etiquetas cortas: `quads`, `abs`, `glutes`…). */
  readonly muscles: readonly string[];
  /** Número de celdas de la hoja. */
  readonly frames: number;
  /** Velocidad del bucle. */
  readonly fps: number;
  /** Si el bucle es continuo. */
  readonly loop: boolean;
  /** Hoja de sprites relativa a la base de ejercicios. `null` en el nivel C. */
  readonly sheet: string | null;
  /** Imagen fija: fallback de nivel C y de `prefers-reduced-motion`. */
  readonly poster: string;
  /** Tamaño de una celda en píxeles. */
  readonly cell: readonly [number, number];
  /** Hash corto del artefacto, para invalidar caché. */
  readonly hash: string;
  /** Peso de la hoja en bytes. */
  readonly bytes: number;
}

/** Raíz del manifiesto. */
export interface ExerciseManifest {
  readonly version: number;
  /** Fecha ISO del último build. */
  readonly updated: string;
  readonly exercises: Readonly<Record<string, ExerciseAnimationEntry>>;
}

/** Manifiesto vacío: se usa como fallback si el archivo no se puede leer. */
export const EMPTY_EXERCISE_MANIFEST: ExerciseManifest = {
  version: 1,
  updated: '',
  exercises: {},
};
