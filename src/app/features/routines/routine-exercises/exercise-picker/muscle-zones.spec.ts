import { Muscle } from '../../../../core/models/muscle.model';
import { normalizeMuscleKey, resolveAllZones, resolveZones } from './muscle-zones';

function muscle(id: string, slug: string, name: string): Muscle {
  return { id, slug, name, isActive: true };
}

describe('muscle-zones', () => {
  describe('normalizeMuscleKey', () => {
    it('quita acentos, unifica mayúsculas y convierte espacios/guiones bajos', () => {
      expect(normalizeMuscleKey('Cuádriceps_Femoral')).toBe('cuadriceps-femoral');
      expect(normalizeMuscleKey('  Glúteo  Mayor ')).toBe('gluteo-mayor');
    });

    it('colapsa y recorta guiones sin alterar el valor original', () => {
      expect(normalizeMuscleKey('--Bíceps---Braquial--')).toBe('biceps-braquial');
      expect(normalizeMuscleKey('Sóleo')).toBe('soleo');
    });
  });

  describe('resolveZones', () => {
    it('resuelve una zona frontal por slug y otra por nombre con acentos', () => {
      const zones = resolveZones(
        [
          muscle('m1', 'pectoral-mayor', 'Pectoral mayor'),
          muscle('m2', 'cuadriceps', 'Cuádriceps'),
        ],
        'front',
      );

      expect(zones.map((zone) => zone.zoneId)).toEqual([
        'front-pectorales',
        'front-cuadriceps',
      ]);
      expect(zones[1].muscleId).toBe('m2');
      expect(zones[1].muscleName).toBe('Cuádriceps');
    });

    it('resuelve las zonas traseras de glúteos, dorsales y lumbares', () => {
      const zones = resolveZones(
        [
          muscle('g', 'gluteos', 'Glúteos'),
          muscle('d', 'dorsales', 'Dorsales'),
          muscle('l', 'lumbares', 'Lumbares'),
        ],
        'back',
      );

      expect(zones.map((zone) => zone.zoneId)).toEqual([
        'back-dorsales',
        'back-lumbares',
        'back-gluteos',
      ]);
    });

    it('asigna biceps-femoral a isquiotibiales y no a bíceps', () => {
      const muscles = [
        muscle('b', 'biceps', 'Bíceps'),
        muscle('bf', 'biceps-femoral', 'Bíceps femoral'),
      ];

      const front = resolveZones(muscles, 'front');
      const back = resolveZones(muscles, 'back');

      expect(front.find((zone) => zone.zoneId === 'front-biceps')?.muscleId).toBe('b');
      expect(front.some((zone) => zone.muscleId === 'bf')).toBeFalse();
      expect(back.find((zone) => zone.zoneId === 'back-isquiotibiales')?.muscleId).toBe('bf');
    });

    it('omite las zonas sin correspondencia y no inventa músculos', () => {
      const zones = resolveZones([muscle('x', 'desconocido', 'Músculo raro')], 'front');

      expect(zones).toEqual([]);
    });

    it('permite que un mismo músculo tenga zona frontal y trasera', () => {
      const muscles = [muscle('h', 'deltoides', 'Deltoides')];
      const all = resolveAllZones(muscles);

      expect(all.front.map((zone) => zone.zoneId)).toEqual(['front-hombros']);
      expect(all.back.map((zone) => zone.zoneId)).toEqual(['back-hombros']);
    });

    it('respeta la prioridad y no asigna un músculo a dos zonas de la misma vista', () => {
      const zones = resolveZones(
        [
          muscle('t', 'trapecio', 'Trapecio'),
          muscle('d', 'dorsales', 'Dorsales'),
          muscle('e', 'espalda', 'Espalda'),
        ],
        'back',
      );

      expect(zones.find((zone) => zone.zoneId === 'back-trapecio')?.muscleId).toBe('t');
      // `espalda` casa solo con dorsales; no se duplica ni roba la zona de trapecio.
      expect(zones.find((zone) => zone.zoneId === 'back-dorsales')?.muscleId).toBe('d');
      expect(zones.filter((zone) => zone.muscleId === 'e')).toEqual([]);
    });

    it('no duplica una zona cuando dos músculos comparten alias', () => {
      const zones = resolveZones(
        [
          muscle('p1', 'pecho', 'Pecho'),
          muscle('p2', 'pectorales', 'Pectorales'),
        ],
        'front',
      );

      expect(zones.filter((zone) => zone.zoneId === 'front-pectorales').length).toBe(1);
      expect(zones[0].muscleId).toBe('p1');
    });

    it('devuelve las formas declaradas con sus coordenadas', () => {
      const zones = resolveZones([muscle('g', 'gluteos', 'Glúteos')], 'back');

      expect(zones[0].shapes.length).toBe(1);
      expect(zones[0].shapes[0]).toEqual({
        kind: 'ellipse',
        cx: 421,
        cy: 603,
        rx: 95,
        ry: 65,
      });
    });

    it('resuelve los slugs actuales de ListMuscles en sus zonas', () => {
      const muscles = [
        muscle('p', 'pectoral', 'Pectoral'),
        muscle('ha', 'hombro-anterior', 'Hombro anterior'),
        muscle('sd', 'side-delts', 'Deltoides lateral'),
        muscle('b', 'biceps', 'Bíceps'),
        muscle('t', 'triceps', 'Tríceps'),
        muscle('a', 'antebrazo', 'Antebrazo'),
        muscle('q', 'quads', 'Cuádriceps'),
        muscle('c', 'calves', 'Pantorrillas'),
        muscle('back', 'back', 'Espalda'),
        muscle('g', 'glutes', 'Glúteos'),
        muscle('h', 'hamstrings', 'Isquiotibiales'),
        muscle('r', 'rear-delts', 'Deltoides posterior'),
      ];

      const all = resolveAllZones(muscles);

      expect(all.front.map((zone) => zone.zoneId)).toEqual([
        'front-pectorales',
        'front-hombros',
        'front-deltoides-lateral',
        'front-biceps',
        'front-antebrazos',
        'front-cuadriceps',
        'front-pantorrillas',
      ]);
      expect(all.back.map((zone) => zone.zoneId)).toEqual([
        'back-dorsales',
        'back-hombros',
        'back-triceps',
        'back-antebrazos',
        'back-gluteos',
        'back-isquiotibiales',
        'back-pantorrillas',
      ]);
    });
  });
});
