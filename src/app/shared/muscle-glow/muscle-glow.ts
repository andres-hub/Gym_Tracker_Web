/**
 * Capas de glow muscular compartidas por el mapa interactivo (ANG-036) y la
 * mascota de las tarjetas de rutina.
 *
 * Cada vista usa su propia base y sus propias capas: el frente (1024×1536) y
 * la espalda (768×1152). Las claves son los `slug` de `ListMuscles`.
 */

export type MuscleGlowView = 'front' | 'back';

/** Archivo de glow por vista y slug. `null` implícito = sin capa propia. */
export const MUSCLE_GLOW_LAYERS: Readonly<
  Record<MuscleGlowView, Readonly<Record<string, string>>>
> = {
  front: {
    abs: 'abs',
    quads: 'quads',
    biceps: 'biceps',
    antebrazo: 'forearms',
    calves: 'calves',
    pectoral: 'pectoral',
    'hombro-anterior': 'shoulders',
    'side-delts': 'shoulders',
  },
  back: {
    back: 'back/back',
    glutes: 'back/glutes',
    hamstrings: 'back/hamstrings',
    triceps: 'back/triceps',
    calves: 'back/calves',
    'rear-delts': 'back/rear-delts',
    antebrazo: 'back/forearms',
  },
};

/** Base de la mascota por vista (misma proporción 2:3). */
export const MUSCLE_GLOW_BASES: Readonly<
  Record<MuscleGlowView, { readonly src: string; readonly width: number; readonly height: number }>
> = {
  front: {
    src: 'assets/mascot/mascot-loading-base.png',
    width: 1024,
    height: 1536,
  },
  back: {
    src: 'assets/mascot/mascot-muscles-back.png',
    width: 768,
    height: 1152,
  },
};

/** Capa de glow de un músculo en una vista, o `null` si no tiene. */
export function muscleGlowLayer(view: MuscleGlowView, muscleSlug: string): string | null {
  const direct = MUSCLE_GLOW_LAYERS[view][muscleSlug];
  if (direct !== undefined) {
    return direct;
  }

  const alias = GLOW_SLUG_ALIASES[view][muscleSlug];
  return alias === undefined
    ? null
    : (MUSCLE_GLOW_LAYERS[view][alias] ?? null);
}

/**
 * Alias habituales del catálogo (español) hacia las claves de las capas.
 * Permite que `pecho`, `espalda` o `pantorrillas` iluminen igualmente aunque
 * el `slug` persistido no coincida con el nombre interno del asset.
 */
const GLOW_SLUG_ALIASES: Readonly<
  Record<MuscleGlowView, Readonly<Record<string, string>>>
> = {
  front: {
    pecho: 'pectoral',
    pectorales: 'pectoral',
    'pectoral-mayor': 'pectoral',
    'pectoral-menor': 'pectoral',
    'pectorales-mayores': 'pectoral',
    chest: 'pectoral',
    abdomen: 'abs',
    abdominales: 'abs',
    'recto-abdominal': 'abs',
    core: 'abs',
    cuadriceps: 'quads',
    'cuadriceps-femoral': 'quads',
    'vasto-lateral': 'quads',
    'vasto-medial': 'quads',
    'vasto-intermedio': 'quads',
    'recto-femoral': 'quads',
    'biceps-braquial': 'biceps',
    antebrazos: 'antebrazo',
    braquiorradial: 'antebrazo',
    pantorrilla: 'calves',
    pantorrillas: 'calves',
    hombro: 'hombro-anterior',
    hombros: 'hombro-anterior',
    deltoides: 'hombro-anterior',
    'deltoides-anterior': 'hombro-anterior',
    'deltoides-lateral': 'side-delts',
    'deltoides-medio': 'side-delts',
  },
  back: {
    dorsales: 'back',
    dorsal: 'back',
    'dorsal-ancho': 'back',
    'latissimus-dorsi': 'back',
    espalda: 'back',
    'espalda-alta': 'back',
    lats: 'back',
    gluteo: 'glutes',
    gluteos: 'glutes',
    isquiotibiales: 'hamstrings',
    isquiotibial: 'hamstrings',
    'triceps-braquial': 'triceps',
    'triceps-braquial-posterior': 'triceps',
    pantorrilla: 'calves',
    pantorrillas: 'calves',
    'deltoides-posterior': 'rear-delts',
    antebrazos: 'antebrazo',
  },
};

/** Capas únicas de la lista de músculos para una vista (sin duplicar shoulders). */
export function muscleGlowLayers(
  view: MuscleGlowView,
  muscles: readonly string[],
): readonly string[] {
  const layers = new Set<string>();

  for (const slug of muscles) {
    const layer = muscleGlowLayer(view, slug);
    if (layer !== null) {
      layers.add(layer);
    }
  }

  return [...layers];
}

/**
 * Vista que muestra más músculos de la rutina. En empate gana el frente, que
 * es la vista de marca; sin capas en ninguna vista también gana el frente.
 */
export function bestMuscleGlowView(muscles: readonly string[]): MuscleGlowView {
  return muscleGlowLayers('back', muscles).length > muscleGlowLayers('front', muscles).length
    ? 'back'
    : 'front';
}

/** URL pública de una capa de glow. */
export function muscleGlowUrl(layer: string): string {
  return `assets/mascot/muscle-glow/${layer}.png`;
}
