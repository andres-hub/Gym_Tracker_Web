/**
 * Campana de fin de descanso — ANG-015.
 *
 * Web Audio API pura: sin archivos de audio, sin dependencias y sin red.
 * Sintetiza una campana metálica de dos golpes (estilo campana de boxeo), con
 * más presencia que el antiguo beep de 880 Hz. El contexto se crea o reanuda
 * dentro de un gesto del usuario (check o botones del temporizador). Si el
 * navegador bloquea el audio o no existe `AudioContext`, `play()` degrada en
 * silencio y la UI mantiene el mensaje visible; nunca lanza.
 */

type AudioContextConstructor = new () => AudioContext;

interface AudioWindow {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
}

/** Parcial de la campana: frecuencia, ganancia relativa y duración. */
interface BellPartial {
  readonly frequency: number;
  readonly gain: number;
  readonly decay: number;
  readonly type: OscillatorType;
}

/**
 * Parciales armónicos e inarmónicos que dan el timbre metálico de campana.
 * La suma de ganancias queda por debajo de 1 para no saturar la salida.
 */
const BELL_PARTIALS: readonly BellPartial[] = [
  { frequency: 880, gain: 0.38, decay: 1.25, type: 'sine' },
  { frequency: 1320, gain: 0.26, decay: 1.05, type: 'sine' },
  { frequency: 1760, gain: 0.18, decay: 0.9, type: 'triangle' },
  { frequency: 2640, gain: 0.12, decay: 0.7, type: 'sine' },
  { frequency: 3520, gain: 0.07, decay: 0.5, type: 'sine' },
];

/** Ganancia maestra de cada golpe (el beep anterior usaba 0,22). */
const BELL_MASTER_GAIN = 0.75;

/** Separación entre los dos golpes de la campana. */
const BELL_STRIKE_GAP_SECONDS = 0.26;

/** Intensidad del segundo golpe respecto al primero. */
const BELL_SECOND_STRIKE_INTENSITY = 0.65;

/** Ventana del navegador o `null` fuera de un entorno DOM. */
function defaultWindow(): Window | null {
  try {
    return typeof window === 'undefined' ? null : window;
  } catch {
    return null;
  }
}

function resolveAudioContextConstructor(
  win: Window | null,
): AudioContextConstructor | null {
  if (win === null) {
    return null;
  }

  const candidates = win as unknown as AudioWindow;
  const constructor = candidates.AudioContext ?? candidates.webkitAudioContext;
  return typeof constructor === 'function' ? constructor : null;
}

/** Campana sintética de dos golpes para el fin de descanso. */
export class RestBeep {
  private context: AudioContext | null = null;
  private disposed = false;

  constructor(private readonly win: Window | null = defaultWindow()) {}

  /** Crea o reanuda el contexto dentro de un gesto del usuario. */
  unlock(): void {
    const context = this.ensureContext();
    if (context === null || context.state !== 'suspended') {
      return;
    }

    try {
      void context.resume().catch(() => undefined);
    } catch {
      // Algunos navegadores bloquean la reanudación sin gesto: se ignora.
    }
  }

  /** Intenta reproducir la campana; si el audio está bloqueado no hace nada. */
  play(): void {
    const context = this.ensureContext();
    if (context === null) {
      return;
    }

    const start = (): void => {
      try {
        const now = context.currentTime;
        this.strike(context, now, 1);
        this.strike(
          context,
          now + BELL_STRIKE_GAP_SECONDS,
          BELL_SECOND_STRIKE_INTENSITY,
        );
      } catch {
        // Audio bloqueado o nodo no disponible: se mantiene el mensaje visual.
      }
    };

    if (context.state === 'suspended') {
      try {
        void context.resume().then(start).catch(() => undefined);
      } catch {
        start();
      }
      return;
    }

    start();
  }

  /** Cierra el contexto y deja el helper inerte (idempotente). */
  dispose(): void {
    this.disposed = true;
    const context = this.context;
    this.context = null;

    if (context === null) {
      return;
    }

    try {
      void context.close().catch(() => undefined);
    } catch {
      // Algunos navegadores lanzan si el contexto ya está cerrado.
    }
  }

  /**
   * Un golpe de campana: una ganancia maestra y varios parciales con ataque
   * rápido y caída exponencial. El segundo golpe reutiliza el mismo timbre con
   * menor intensidad para el "ding-ding" de boxeo.
   */
  private strike(
    context: AudioContext,
    at: number,
    intensity: number,
  ): void {
    const master = context.createGain();
    master.gain.setValueAtTime(BELL_MASTER_GAIN * intensity, at);
    master.connect(context.destination);

    for (const partial of BELL_PARTIALS) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = partial.type;
      oscillator.frequency.setValueAtTime(partial.frequency, at);

      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(
        partial.gain * intensity,
        at + 0.008,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, at + partial.decay);

      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(at);
      oscillator.stop(at + partial.decay + 0.05);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) {
      return null;
    }

    if (this.context !== null) {
      return this.context;
    }

    const constructor = resolveAudioContextConstructor(this.win);
    if (constructor === null) {
      return null;
    }

    try {
      this.context = new constructor();
      return this.context;
    } catch {
      return null;
    }
  }
}
