/**
 * Spanish Text-to-Speech (Web Speech API) service for route guidance.
 * Handles voice selection, natural Spanish pronunciation of road abbreviations
 * and distances, mobile unlock, and Chrome GC/pause workarounds.
 */

export interface SpeakOptions {
  /** Speech rate (default 1.02 for clear driving instructions) */
  rate?: number;
  /** Cancel any ongoing speech before speaking (default true) */
  interrupt?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

const PREFERRED_LANGS = ['es-co', 'es-419', 'es-mx', 'es-us', 'es-ar', 'es-es', 'es'];

let cachedSpanishVoice: SpeechSynthesisVoice | null = null;
let voicesInitialized = false;
// Keep a strong reference to prevent Chrome from garbage-collecting active utterances
let activeUtterance: SpeechSynthesisUtterance | null = null;
let speakSessionId = 0;

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function pickBestSpanishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const spanishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
  if (!spanishVoices.length) return null;

  const scoreVoice = (voice: SpeechSynthesisVoice): number => {
    const lang = voice.lang.toLowerCase().replace('_', '-');
    const name = voice.name.toLowerCase();
    let score = 0;

    const langRank = PREFERRED_LANGS.findIndex((prefix) =>
      prefix === 'es' ? lang.startsWith('es') : lang === prefix || lang.startsWith(`${prefix}-`)
    );
    if (langRank >= 0) {
      score += (PREFERRED_LANGS.length - langRank) * 20;
    }

    if (name.includes('google') || name.includes('natural') || name.includes('online')) {
      score += 12;
    }
    if (name.includes('microsoft') || name.includes('sabina') || name.includes('salome') || name.includes('gonzalo')) {
      score += 8;
    }
    if (voice.localService) {
      score += 4;
    }

    return score;
  };

  let best = spanishVoices[0];
  let bestScore = scoreVoice(best);
  for (let i = 1; i < spanishVoices.length; i++) {
    const candidate = spanishVoices[i];
    const score = scoreVoice(candidate);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function ensureVoicesLoaded(): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported()) return null;

  if (!voicesInitialized) {
    voicesInitialized = true;
    const load = () => {
      try {
        cachedSpanishVoice = pickBestSpanishVoice(window.speechSynthesis.getVoices());
      } catch {
        cachedSpanishVoice = null;
      }
    };
    load();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', load);
    } else {
      window.speechSynthesis.onvoiceschanged = load;
    }
  } else if (!cachedSpanishVoice) {
    try {
      cachedSpanishVoice = pickBestSpanishVoice(window.speechSynthesis.getVoices());
    } catch {
      cachedSpanishVoice = null;
    }
  }

  return cachedSpanishVoice;
}

const ORDINAL_FEMININE: Record<string, string> = {
  '1': 'primera',
  '2': 'segunda',
  '3': 'tercera',
  '4': 'cuarta',
  '5': 'quinta',
  '6': 'sexta',
  '7': 'séptima',
  '8': 'octava',
  '9': 'novena',
  '10': 'décima',
};

/**
 * Normalizes written route instructions so Spanish TTS pronounces them naturally.
 */
export function formatInstructionForSpeech(raw: string): string {
  return raw
    .replace(/(\d+)\.ª/g, (_, num: string) => ORDINAL_FEMININE[num] ?? `${num}ª`)
    .replace(/\bAv\.\s*/gi, 'Avenida ')
    .replace(/\b(?:Cra|Kr|Cr)\.\s*/gi, 'Carrera ')
    .replace(/\bCl\.\s*/gi, 'Calle ')
    .replace(/\bDiag\.\s*/gi, 'Diagonal ')
    .replace(/\bTransv\.\s*/gi, 'Transversal ')
    .replace(/\bAutop\.\s*/gi, 'Autopista ')
    .replace(/\bN\.º\s*/gi, 'número ')
    .replace(/\bNo\.\s*/gi, 'número ')
    .replace(/\s*\(([^)]+)\)/g, ', $1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats a distance in meters into clear spoken Spanish.
 */
export function formatDistanceForSpeech(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return 'pocos metros';

  if (meters < 45) {
    const rounded = Math.max(10, Math.round(meters / 10) * 10);
    return `${rounded} metros`;
  }

  if (meters < 200) {
    const rounded = Math.round(meters / 10) * 10;
    return `${rounded} metros`;
  }

  if (meters < 950) {
    const rounded = Math.round(meters / 50) * 50;
    return `${rounded} metros`;
  }

  const km = meters / 1000;
  if (km < 1.15) {
    return 'un kilómetro';
  }
  if (km < 10) {
    const roundedTenths = Math.round(km * 2) / 2; // round to nearest 0.5 km for concise speech
    if (Number.isInteger(roundedTenths)) {
      return roundedTenths === 1 ? 'un kilómetro' : `${roundedTenths} kilómetros`;
    }
    const whole = Math.floor(roundedTenths);
    return whole === 1 ? 'un kilómetro y medio' : `${whole} kilómetros y medio`;
  }

  const wholeKm = Math.round(km);
  return `${wholeKm} kilómetros`;
}

/**
 * Formats duration in seconds into natural spoken Spanish.
 */
export function formatDurationForSpeech(seconds: number): string {
  const totalMin = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;

  if (hours === 0) {
    return mins === 1 ? 'un minuto' : `${mins} minutos`;
  }
  const hourText = hours === 1 ? 'una hora' : `${hours} horas`;
  if (mins === 0) return hourText;
  const minText = mins === 1 ? 'un minuto' : `${mins} minutos`;
  return `${hourText} y ${minText}`;
}

/**
 * Lowercases the initial letter of an instruction when appending it after a prefix
 * like "En 200 metros, ...".
 */
export function lowerFirstForClause(text: string): string {
  if (!text) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Stops any ongoing or queued speech immediately.
 */
export function stopSpeech(): void {
  speakSessionId += 1;
  activeUtterance = null;
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore cancel errors in restricted environments
  }
}

/**
 * Speaks a Spanish text string via Web Speech API.
 * Returns true if speech was queued successfully.
 */
export function speakText(text: string, options: SpeakOptions = {}): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  const clean = text.trim();
  if (!clean) return false;

  const { rate = 1.02, interrupt = true, onStart, onEnd, onError } = options;

  try {
    const synth = window.speechSynthesis;
    if (interrupt) {
      speakSessionId += 1;
      synth.cancel();
    }
    if (synth.paused) {
      synth.resume();
    }

    const sessionId = speakSessionId;
    const utterance = new SpeechSynthesisUtterance(clean);
    const voice = ensureVoicesLoaded();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'es-CO';
    }
    utterance.rate = rate;
    utterance.pitch = 1;
    utterance.volume = 1;

    utterance.onstart = () => {
      if (sessionId !== speakSessionId) return;
      onStart?.();
    };

    utterance.onend = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      if (sessionId !== speakSessionId) return;
      onEnd?.();
    };

    utterance.onerror = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      if (sessionId !== speakSessionId) return;
      onError?.();
    };

    activeUtterance = utterance;
    synth.speak(utterance);
    return true;
  } catch {
    activeUtterance = null;
    onError?.();
    return false;
  }
}
