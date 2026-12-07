import { Muscle } from '../../../../core/models/muscle.model';

/** Vista de la mascota (ANG-036/D7(a)). */
export type MuscleView = 'front' | 'back';

/** Forma de una zona sobre la imagen de origen. */
export type ZoneShape = {
  readonly kind: 'ellipse';
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly rotate?: number;
};

/** Zona declarada, con sus alias normalizados. */
export interface MuscleZone {
  readonly id: string;
  readonly view: MuscleView;
  readonly aliases: readonly string[];
  readonly shapes: readonly ZoneShape[];
}

/** Zona resuelta contra los músculos reales de `/api/muscles`. */
export interface ResolvedZone {
  readonly zoneId: string;
  readonly view: MuscleView;
  readonly muscleId: string;
  readonly muscleName: string;
  readonly muscleSlug: string;
  readonly shapes: readonly ZoneShape[];
}

export interface ResolvedMuscleZones {
  readonly front: readonly ResolvedZone[];
  readonly back: readonly ResolvedZone[];
}

const ellipse = (cx: number, cy: number, rx: number, ry: number): ZoneShape => ({
  kind: 'ellipse',
  cx,
  cy,
  rx,
  ry,
});

/**
 * Zonas frontales — coordenadas del viewBox `0 0 1024 1536` de
 * `mascot-loading-base.png`. Las zonas más específicas van primero: un músculo
 * se asigna como máximo a una zona por vista.
 */
const FRONT_ZONES: readonly MuscleZone[] = [
  {
    id: 'front-pectorales',
    view: 'front',
    aliases: [
      'pecho',
      'pectoral',
      'pectorales',
      'pectoral-mayor',
      'pectoral-menor',
      'pectorales-mayores',
      'chest',
    ],
    shapes: [ellipse(512, 330, 150, 70)],
  },
  {
    id: 'front-abdomen',
    view: 'front',
    aliases: [
      'abdomen',
      'abdominales',
      'recto-abdominal',
      'recto-abdominal-anterior',
      'core',
      'abs',
    ],
    shapes: [ellipse(512, 505, 70, 115)],
  },
  {
    id: 'front-oblicuos',
    view: 'front',
    aliases: ['oblicuo', 'oblicuos', 'serrato', 'serratus', 'serrato-anterior'],
    shapes: [ellipse(405, 520, 40, 85), ellipse(619, 520, 40, 85)],
  },
  {
    id: 'front-hombros',
    view: 'front',
    aliases: [
      'hombro',
      'hombros',
      'hombro-anterior',
      'deltoides',
      'deltoide',
      'deltoides-anterior',
    ],
    shapes: [ellipse(330, 320, 60, 70), ellipse(694, 320, 60, 70)],
  },
  {
    id: 'front-deltoides-lateral',
    view: 'front',
    aliases: [
      'side-delts',
      'deltoides-lateral',
      'deltoides-medio',
      'deltoides-externo',
    ],
    shapes: [ellipse(290, 320, 32, 55), ellipse(734, 320, 32, 55)],
  },
  {
    id: 'front-biceps',
    view: 'front',
    aliases: ['biceps', 'biceps-braquial'],
    shapes: [ellipse(320, 445, 45, 70), ellipse(704, 445, 45, 70)],
  },
  {
    id: 'front-antebrazos',
    view: 'front',
    aliases: [
      'antebrazo',
      'antebrazos',
      'braquiorradial',
      'flexores-del-antebrazo',
      'extensores-del-antebrazo',
    ],
    shapes: [ellipse(270, 620, 40, 85), ellipse(750, 620, 40, 85)],
  },
  {
    id: 'front-cuadriceps',
    view: 'front',
    aliases: [
      'cuadriceps',
      'cuadriceps-femoral',
      'quads',
      'vasto-lateral',
      'vasto-medial',
      'vasto-intermedio',
      'recto-femoral',
      'vastos',
    ],
    shapes: [ellipse(425, 890, 65, 130), ellipse(599, 890, 65, 130)],
  },
  {
    id: 'front-aductores',
    view: 'front',
    aliases: ['aductor', 'aductores', 'aductor-mayor', 'aductor-medio', 'aductor-menor', 'gracilis'],
    shapes: [ellipse(485, 915, 28, 80), ellipse(539, 915, 28, 80)],
  },
  {
    id: 'front-pantorrillas',
    view: 'front',
    aliases: [
      'pantorrilla',
      'pantorrillas',
      'calves',
      'gemelos',
      'soleo',
      'gastrocnemio',
      'gastrocnemio-medial',
      'gastrocnemio-lateral',
      'tibial-anterior',
    ],
    shapes: [ellipse(350, 1180, 55, 120), ellipse(674, 1180, 55, 120)],
  },
];

/**
 * Zonas traseras — coordenadas del viewBox `0 0 843 1264` de la imagen de
 * origen de `mascot-muscles-back.png`.
 */
const BACK_ZONES: readonly MuscleZone[] = [
  {
    id: 'back-trapecio',
    view: 'back',
    aliases: [
      'trapecio',
      'trapecios',
      'trapecio-superior',
      'trapecio-medio',
      'trapecio-inferior',
      'romboides',
      'romboide',
    ],
    shapes: [ellipse(421, 215, 95, 60)],
  },
  {
    id: 'back-dorsales',
    view: 'back',
    aliases: [
      'dorsales',
      'dorsal',
      'dorsal-ancho',
      'lats',
      'latissimo',
      'latissimus-dorsi',
      'espalda',
      'espalda-alta',
      'back',
    ],
    shapes: [ellipse(362, 417, 90, 140), ellipse(483, 417, 90, 140)],
  },
  {
    id: 'back-hombros',
    view: 'back',
    aliases: [
      'hombro',
      'hombros',
      'deltoides',
      'deltoide',
      'deltoides-posterior',
      'deltoides-medio',
      'rear-delts',
    ],
    shapes: [ellipse(274, 307, 62, 68), ellipse(570, 307, 62, 68)],
  },
  {
    id: 'back-triceps',
    view: 'back',
    aliases: ['triceps', 'triceps-braquial', 'triceps-braquial-posterior'],
    shapes: [ellipse(235, 395, 40, 75), ellipse(608, 395, 40, 75)],
  },
  {
    id: 'back-antebrazos',
    view: 'back',
    aliases: [
      'antebrazo',
      'antebrazos',
      'braquiorradial',
      'flexores-del-antebrazo',
      'extensores-del-antebrazo',
    ],
    shapes: [ellipse(175, 603, 45, 95), ellipse(675, 603, 45, 95)],
  },
  {
    id: 'back-lumbares',
    view: 'back',
    aliases: [
      'lumbares',
      'lumbar',
      'erectores-espinales',
      'erector-espinal',
      'cuadrado-lumbar',
      'espalda-baja',
    ],
    shapes: [ellipse(421, 455, 55, 55)],
  },
  {
    id: 'back-gluteos',
    view: 'back',
    aliases: [
      'gluteo',
      'gluteos',
      'gluteo-mayor',
      'gluteo-medio',
      'gluteo-menor',
      'gluteos-mayores',
      'gluteos-medios',
      'gluteo-maximo',
      'glutes',
    ],
    shapes: [ellipse(421, 603, 95, 65)],
  },
  {
    id: 'back-isquiotibiales',
    view: 'back',
    aliases: [
      'isquiotibiales',
      'isquiotibial',
      'isquios',
      'biceps-femoral',
      'semitendinoso',
      'semimembranoso',
      'femorales',
      'hamstrings',
    ],
    shapes: [ellipse(351, 790, 55, 105), ellipse(505, 790, 55, 105)],
  },
  {
    id: 'back-pantorrillas',
    view: 'back',
    aliases: [
      'pantorrilla',
      'pantorrillas',
      'calves',
      'gemelos',
      'soleo',
      'gastrocnemio',
      'gastrocnemio-medial',
      'gastrocnemio-lateral',
    ],
    shapes: [ellipse(307, 987, 55, 110), ellipse(535, 987, 55, 110)],
  },
];

/** Todas las zonas declaradas (frontal y trasera). */
export const MUSCLE_ZONES: readonly MuscleZone[] = [...FRONT_ZONES, ...BACK_ZONES];

/**
 * Normaliza `slug`/`name` para comparar localmente: minúsculas, sin
 * diacríticos, `_`/espacios como guion y guiones colapsados. No altera el valor
 * enviado a la API.
 */
export function normalizeMuscleKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Resuelve las zonas de una vista contra los músculos reales. Coincidencia
 * exacta por alias (nunca por prefijo), una asignación como máximo por músculo
 * y vista, y las zonas sin correspondencia se omiten.
 */
export function resolveZones(
  muscles: readonly Muscle[],
  view: MuscleView,
): ResolvedZone[] {
  const entries = muscles.map((muscle) => ({
    muscle,
    keys: [normalizeMuscleKey(muscle.slug), normalizeMuscleKey(muscle.name)],
  }));
  const assigned = new Set<string>();
  const resolved: ResolvedZone[] = [];

  for (const zone of MUSCLE_ZONES) {
    if (zone.view !== view) {
      continue;
    }

    const match = entries.find(
      (entry) =>
        !assigned.has(entry.muscle.id) &&
        zone.aliases.some((alias) => entry.keys.includes(normalizeMuscleKey(alias))),
    );

    if (!match) {
      continue;
    }

    assigned.add(match.muscle.id);
    resolved.push({
      zoneId: zone.id,
      view: zone.view,
      muscleId: match.muscle.id,
      muscleName: match.muscle.name,
      muscleSlug: match.muscle.slug,
      shapes: zone.shapes,
    });
  }

  return resolved;
}

/** Resuelve ambas vistas en una sola pasada sobre los músculos. */
export function resolveAllZones(muscles: readonly Muscle[]): ResolvedMuscleZones {
  return {
    front: resolveZones(muscles, 'front'),
    back: resolveZones(muscles, 'back'),
  };
}
