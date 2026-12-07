import { RestBeep } from './rest-beep';

/**
 * Spec de la campana de fin de descanso — ANG-015.
 *
 * Usa un `AudioContext` falso: no reproduce audio real ni depende de permisos
 * del navegador. Cubre el timbre de campana (dos golpes y parciales), el
 * arranque del contexto suspendido, la degradación silenciosa y el cierre
 * idempotente.
 */

class FakeAudioParam {
  readonly values: number[] = [];

  setValueAtTime(value: number): void {
    this.values.push(value);
  }

  exponentialRampToValueAtTime(value: number): void {
    this.values.push(value);
  }
}

class FakeOscillator {
  type = 'sine';
  readonly frequency = new FakeAudioParam();
  readonly started: number[] = [];
  readonly stopped: number[] = [];
  readonly connected: unknown[] = [];

  connect(node: unknown): unknown {
    this.connected.push(node);
    return node;
  }

  start(when: number): void {
    this.started.push(when);
  }

  stop(when: number): void {
    this.stopped.push(when);
  }
}

class FakeGain {
  readonly gain = new FakeAudioParam();
  readonly connected: unknown[] = [];

  connect(node: unknown): unknown {
    this.connected.push(node);
    return node;
  }
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 10;
  readonly destination = { name: 'destination' };
  readonly oscillators: FakeOscillator[] = [];
  readonly gains: FakeGain[] = [];
  readonly resumeCalls: number[] = [];
  readonly closeCalls: number[] = [];

  createOscillator(): FakeOscillator {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }

  createGain(): FakeGain {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }

  resume(): Promise<void> {
    this.resumeCalls.push(this.currentTime);
    this.state = 'running';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closeCalls.push(this.currentTime);
    this.state = 'closed';
    return Promise.resolve();
  }
}

function makeWindow(context: FakeAudioContext | null): Window {
  const candidates: Record<string, unknown> = {};

  if (context !== null) {
    candidates['AudioContext'] = function AudioContextConstructor(): FakeAudioContext {
      return context;
    };
  }

  return candidates as unknown as Window;
}

describe('RestBeep', () => {
  it('reproduce una campana de dos golpes con más volumen', () => {
    const context = new FakeAudioContext();
    const beep = new RestBeep(makeWindow(context));

    beep.play();

    // Cinco parciales por cada uno de los dos golpes.
    expect(context.oscillators.length).toBe(10);

    const frequencies = context.oscillators.map(
      (oscillator) => oscillator.frequency.values[0],
    );
    expect(frequencies.slice(0, 5)).toEqual([880, 1320, 1760, 2640, 3520]);
    expect(frequencies.slice(5)).toEqual([880, 1320, 1760, 2640, 3520]);

    expect(context.oscillators[0].started).toEqual([10]);
    expect(context.oscillators[5].started).toEqual([10.26]);
    expect(
      context.oscillators.some((oscillator) => oscillator.type === 'triangle'),
    ).toBeTrue();

    const masters = context.gains.filter((gain) =>
      gain.connected.includes(context.destination),
    );
    expect(masters.length).toBe(2);
    expect(masters[0].gain.values).toEqual([0.75]);
    expect(masters[1].gain.values[0]).toBeCloseTo(0.4875, 5);

    // La campana se mantiene sonando y la ganancia supera al beep anterior.
    expect(context.oscillators[0].stopped[0]).toBeGreaterThan(11);
    const loudest = Math.max(
      ...context.gains.flatMap((gain) => gain.gain.values),
    );
    expect(loudest).toBeGreaterThan(0.22);

    expect(context.oscillators[0].connected[0]).toBeInstanceOf(FakeGain);
    expect(context.gains[1].connected[0]).toBe(masters[0]);
  });

  it('reanuda el contexto suspendido antes de sonar', async () => {
    const context = new FakeAudioContext();
    context.state = 'suspended';
    const beep = new RestBeep(makeWindow(context));

    beep.unlock();
    beep.play();
    await Promise.resolve();

    expect(context.resumeCalls.length).toBeGreaterThan(0);
    expect(context.oscillators.length).toBeGreaterThan(0);
  });

  it('degrada en silencio si no existe AudioContext', () => {
    const beep = new RestBeep(makeWindow(null));

    expect(() => beep.play()).not.toThrow();
    expect(() => beep.unlock()).not.toThrow();
  });

  it('degrada en silencio si crear el contexto lanza', () => {
    const win = {
      AudioContext: function Broken(): never {
        throw new Error('bloqueado');
      },
    } as unknown as Window;
    const beep = new RestBeep(win);

    expect(() => beep.play()).not.toThrow();
  });

  it('dispose cierra el contexto y deja el helper inerte', () => {
    const context = new FakeAudioContext();
    const beep = new RestBeep(makeWindow(context));

    beep.play();
    beep.dispose();
    beep.dispose();
    beep.play();

    expect(context.closeCalls.length).toBe(1);
    expect(context.oscillators.length).toBeGreaterThan(0);
    expect(context.oscillators.length).toBe(10);
  });
});
