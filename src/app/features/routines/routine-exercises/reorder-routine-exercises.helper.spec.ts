import { ReorderRoutineExercisesRequest, RoutineExercise } from '../../../core/models/routine.model';
import {
  applyPayloadOrder,
  buildReorderPayload,
  moveExercise,
  normalizeExerciseOrder,
  resolveDropIndex,
  sameOrder,
} from './reorder-routine-exercises.helper';

function exercise(id: string, order: number): RoutineExercise {
  return {
    id,
    routineId: 'routine-1',
    routine: 'Empuje',
    exerciseId: `exercise-${id}`,
    exercise: `Ejercicio ${id}`,
    videoLink: null,
    animationLink: null,
    sets: 3,
    repetitions: 10,
    weight: 50,
    restTimeSeconds: 90,
    order,
  };
}

describe('reorder-routine-exercises.helper', () => {
  describe('buildReorderPayload', () => {
    it('incluye todos los ids en orden visual con order 1..n', () => {
      const payload = buildReorderPayload([exercise('c', 1), exercise('a', 2), exercise('b', 3)]);

      expect(payload).toEqual({
        items: [
          { routineExerciseId: 'c', order: 1 },
          { routineExerciseId: 'a', order: 2 },
          { routineExerciseId: 'b', order: 3 },
        ],
      });
    });

    it('no muta la entrada ni los objetos', () => {
      const items = [exercise('a', 1), exercise('b', 2)];
      const snapshot = JSON.parse(JSON.stringify(items));

      buildReorderPayload(items);

      expect(items as unknown).toEqual(snapshot);
    });

    it('devuelve items vacío para una lista vacía', () => {
      expect(buildReorderPayload([])).toEqual({ items: [] });
    });

    it('emite order 1 para un único ejercicio', () => {
      expect(buildReorderPayload([exercise('a', 7)])).toEqual({
        items: [{ routineExerciseId: 'a', order: 1 }],
      });
    });
  });

  describe('normalizeExerciseOrder', () => {
    it('ordena por order ascendente y reasigna 1..n', () => {
      const result = normalizeExerciseOrder([exercise('b', 5), exercise('a', 2), exercise('c', 9)]);

      expect(result.map((item) => item.id)).toEqual(['a', 'b', 'c']);
      expect(result.map((item) => item.order)).toEqual([1, 2, 3]);
    });

    it('desempata por id cuando order coincide', () => {
      const result = normalizeExerciseOrder([exercise('c', 1), exercise('a', 1), exercise('b', 1)]);

      expect(result.map((item) => item.id)).toEqual(['a', 'b', 'c']);
      expect(result.map((item) => item.order)).toEqual([1, 2, 3]);
    });

    it('no muta la entrada', () => {
      const input = [exercise('b', 2), exercise('a', 1)];
      const snapshot = JSON.parse(JSON.stringify(input));

      normalizeExerciseOrder(input);

      expect(input as unknown).toEqual(snapshot);
    });

    it('devuelve copias nuevas de los objetos', () => {
      const input = [exercise('a', 1)];
      const result = normalizeExerciseOrder(input);

      expect(result[0]).not.toBe(input[0]);
      expect(result[0]).toEqual(input[0]);
    });

    it('admite listas vacías y de un elemento', () => {
      expect(normalizeExerciseOrder([])).toEqual([]);
      expect(normalizeExerciseOrder([exercise('a', 4)])[0].order).toBe(1);
    });
  });

  describe('moveExercise', () => {
    const items = ['a', 'b', 'c'];

    it('mueve un elemento hacia delante', () => {
      expect(moveExercise(items, 0, 2)).toEqual(['b', 'c', 'a']);
    });

    it('mueve un elemento hacia atrás', () => {
      expect(moveExercise(items, 2, 0)).toEqual(['c', 'a', 'b']);
    });

    it('no muta la entrada', () => {
      const input = ['a', 'b', 'c'];

      moveExercise(input, 0, 2);

      expect(input).toEqual(['a', 'b', 'c']);
    });

    it('recorta índices fuera de rango y devuelve copia si no cambia', () => {
      expect(moveExercise(items, -5, 99)).toEqual(['b', 'c', 'a']);
      expect(moveExercise(items, 1, 1)).toEqual(['a', 'b', 'c']);
      expect(moveExercise(items, 5, 5)).toEqual(['a', 'b', 'c']);
      expect(moveExercise([], 0, 1)).toEqual([]);
    });
  });

  describe('sameOrder', () => {
    it('compara la secuencia de ids', () => {
      expect(sameOrder([exercise('a', 1), exercise('b', 2)], [exercise('a', 2), exercise('b', 1)]))
        .toBeTrue();
      expect(sameOrder([exercise('a', 1), exercise('b', 2)], [exercise('b', 1), exercise('a', 2)]))
        .toBeFalse();
    });

    it('detecta diferencias de longitud', () => {
      expect(sameOrder([exercise('a', 1)], [exercise('a', 1), exercise('b', 2)])).toBeFalse();
      expect(sameOrder([], [])).toBeTrue();
    });
  });

  describe('applyPayloadOrder', () => {
    const items = [exercise('a', 1), exercise('b', 2), exercise('c', 3)];

    function payload(ids: readonly string[]): ReorderRoutineExercisesRequest {
      return {
        items: ids.map((id, index) => ({ routineExerciseId: id, order: index + 1 })),
      };
    }

    it('ordena la lista actual según los ids del payload conservando los objetos', () => {
      const result = applyPayloadOrder(items, payload(['c', 'a', 'b']));

      expect(result.map((item) => item.id)).toEqual(['c', 'a', 'b']);
      expect(result[0]).toBe(items[2]);
      expect(result[1]).toBe(items[0]);
      expect(result[2]).toBe(items[1]);
    });

    it('coloca al final los ids ausentes del payload', () => {
      const result = applyPayloadOrder(items, payload(['c']));

      expect(result.map((item) => item.id)).toEqual(['c', 'a', 'b']);
    });

    it('ignora ids desconocidos del payload', () => {
      const result = applyPayloadOrder(items, payload(['x', 'b', 'a']));

      expect(result.map((item) => item.id)).toEqual(['b', 'a', 'c']);
    });

    it('no duplica ids repetidos en el payload', () => {
      const result = applyPayloadOrder(items, payload(['b', 'b', 'a']));

      expect(result.map((item) => item.id)).toEqual(['b', 'a', 'c']);
    });

    it('admite payload vacío y listas vacías', () => {
      expect(applyPayloadOrder(items, payload([])).map((item) => item.id)).toEqual(['a', 'b', 'c']);
      expect(applyPayloadOrder([], payload(['a']))).toEqual([]);
    });
  });

  describe('resolveDropIndex', () => {
    const midpoints = [100, 200, 300];

    it('cuenta los puntos medios por encima del puntero', () => {
      expect(resolveDropIndex(50, midpoints)).toBe(0);
      expect(resolveDropIndex(150, midpoints)).toBe(1);
      expect(resolveDropIndex(250, midpoints)).toBe(2);
      expect(resolveDropIndex(350, midpoints)).toBe(3);
    });

    it('un puntero exactamente en el punto medio no cuenta ese punto', () => {
      expect(resolveDropIndex(200, midpoints)).toBe(1);
    });

    it('sin puntos medios devuelve 0', () => {
      expect(resolveDropIndex(150, [])).toBe(0);
    });
  });
});
