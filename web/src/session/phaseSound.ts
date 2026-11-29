// Short tone on each phase change (BR9.3, Q2, NFR1.21). The file is the app's own
// `/sounds/phase.ogg`, fetched from the same origin (connect-src 'self') on the first user
// interaction, as browsers require, and played with Web Audio. The sound only accompanies the
// text; when the browser blocks it or it fails to load, the text alone is enough.

export const PHASE_SOUND_URL = '/sounds/phase.ogg';

type AudioContextLike = Pick<
  AudioContext,
  'decodeAudioData' | 'createBufferSource' | 'destination' | 'resume' | 'state'
>;

export interface PhaseSound {
  /** Fetches and decodes the tone once; later calls do nothing. */
  prime(): Promise<void>;
  play(): void;
}

export interface PhaseSoundOptions {
  fetchFn?: typeof fetch;
  createContext?: () => AudioContextLike | null;
}

function defaultContext(): AudioContextLike | null {
  const Ctor = typeof window === 'undefined' ? undefined : window.AudioContext;
  return Ctor ? new Ctor() : null;
}

export function createPhaseSound(options: PhaseSoundOptions = {}): PhaseSound {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const createContext = options.createContext ?? defaultContext;
  let context: AudioContextLike | null = null;
  let buffer: AudioBuffer | null = null;
  let loading: Promise<void> | null = null;

  async function load() {
    try {
      context = createContext();
      if (!context) return;
      const response = await fetchFn(PHASE_SOUND_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      buffer = await context.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      // BR9.3: without sound the text still announces the phase.
      console.error('Phase sound unavailable', error instanceof Error ? error.name : 'Unknown');
    }
  }

  return {
    prime() {
      loading ??= load();
      return loading;
    },
    play() {
      if (!context || !buffer) return;
      try {
        if (context.state === 'suspended') void context.resume();
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.start();
      } catch (error) {
        console.error('Phase sound blocked', error instanceof Error ? error.name : 'Unknown');
      }
    },
  };
}
