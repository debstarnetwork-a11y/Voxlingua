import {
  AppSettings,
  BibleTranslationId,
  SpeechPhase,
  VoiceRole,
} from '../types';
import { chunkTextForSpeech } from './voxService';

export type RedLetterSegment = [0 | 1, string];
export type RedLetterEntry = 1 | RedLetterSegment[];
export type RedLetterMap = Record<string, RedLetterEntry>;

let redLetterCache: RedLetterMap | null = null;
let redLetterPromise: Promise<RedLetterMap> | null = null;

/**
 * Loads the CC0-1.0 Pure Cambridge Edition KJV words-of-Jesus map
 * bundled under /bible/kjv-red-letter.json (precached offline).
 */
export async function loadKjvRedLetterMap(): Promise<RedLetterMap> {
  if (redLetterCache) return redLetterCache;
  if (!redLetterPromise) {
    redLetterPromise = (async () => {
      try {
        const res = await fetch('/bible/kjv-red-letter.json');
        if (!res.ok) return {};
        const parsed = (await res.json()) as RedLetterMap;
        redLetterCache = parsed && typeof parsed === 'object' ? parsed : {};
        return redLetterCache;
      } catch {
        return {};
      }
    })();
  }
  return redLetterPromise;
}

function clampSpeechValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(value.toFixed(2))));
}

/**
 * Best-effort quoted dialogue splitter for books (default + user uploads).
 * Only matches explicit double-quote pairs ("..." or “...”) so apostrophes
 * (don't, Marcus's) are never mistaken for dialogue.
 */
export function splitBookTextIntoVoicePhases(
  text: string,
  characterVoicesEnabled: boolean,
  maxChars = 200
): SpeechPhase[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  if (!characterVoicesEnabled) {
    return chunkTextForSpeech(cleaned, maxChars).map((t) => ({
      text: t,
      role: 'narrator' as const,
    }));
  }

  const rawSpans: Array<{ text: string; role: VoiceRole }> = [];
  const quoteRegex = /(“[^”]{2,}”|"[^"\n]{2,}")/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = quoteRegex.exec(cleaned)) !== null) {
    const start = match.index;
    if (start > lastIndex) {
      const pre = cleaned.slice(lastIndex, start).trim();
      if (pre) rawSpans.push({ text: pre, role: 'narrator' });
    }
    const quoted = match[0].trim();
    if (quoted) rawSpans.push({ text: quoted, role: 'dialogue' });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    const tail = cleaned.slice(lastIndex).trim();
    if (tail) rawSpans.push({ text: tail, role: 'narrator' });
  }

  if (rawSpans.length === 0) {
    rawSpans.push({ text: cleaned, role: 'narrator' });
  }

  const phases: SpeechPhase[] = [];
  for (const span of rawSpans) {
    const chunks = chunkTextForSpeech(span.text, maxChars);
    const safeChunks = chunks.length > 0 ? chunks : [span.text];
    for (const chunk of safeChunks) {
      if (chunk.trim()) {
        phases.push({ text: chunk.trim(), role: span.role });
      }
    }
  }
  return phases;
}

/**
 * Splits a Bible verse into sequential phases with Narrator vs Jesus role.
 * - KJV uses the bundled CC0-1.0 Pure Cambridge Edition red-letter span dataset.
 * - WEB has no native <wj> markup in the bundled JSON, so it uses canonical red-letter
 *   verse membership + best-effort quote splitting for mixed verses.
 */
export function splitBibleVerseIntoVoicePhases(
  bookName: string,
  chapter: number,
  verse: number,
  text: string,
  translation: BibleTranslationId,
  redLetterMap: RedLetterMap,
  characterVoicesEnabled: boolean,
  maxChars = 200
): SpeechPhase[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  if (!characterVoicesEnabled) {
    return chunkTextForSpeech(cleaned, maxChars).map((t) => ({
      text: t,
      role: 'narrator' as const,
    }));
  }

  const key = `${bookName}|${chapter}|${verse}`;
  const entry = redLetterMap[key];

  if (!entry) {
    return chunkTextForSpeech(cleaned, maxChars).map((t) => ({
      text: t,
      role: 'narrator' as const,
    }));
  }

  // Whole verse spoken by Jesus
  if (entry === 1) {
    return chunkTextForSpeech(cleaned, maxChars).map((t) => ({
      text: t,
      role: 'jesus' as const,
    }));
  }

  // KJV exact inline red-letter segments [0=narrator, 1=jesus]
  if (translation === 'kjv' && Array.isArray(entry)) {
    const phases: SpeechPhase[] = [];
    for (const [isJesus, segText] of entry) {
      const role: VoiceRole = isJesus === 1 ? 'jesus' : 'narrator';
      const chunks = chunkTextForSpeech(segText, maxChars);
      const safe = chunks.length > 0 ? chunks : [segText];
      for (const c of safe) {
        if (c.trim()) phases.push({ text: c.trim(), role });
      }
    }
    if (phases.length > 0) return phases;
  }

  // WEB best-effort fallback on canonical mixed red-letter verses:
  // detect opening/closed quotation marks or speech attribution split
  const quoteRegex = /(“[^”]+”|"[^"]+"|“[^”]+$)/g;
  const spans: Array<{ text: string; role: VoiceRole }> = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = quoteRegex.exec(cleaned)) !== null) {
    const start = m.index;
    if (start > lastIndex) {
      const pre = cleaned.slice(lastIndex, start).trim();
      if (pre) spans.push({ text: pre, role: 'narrator' });
    }
    const speech = m[0].trim();
    if (speech) spans.push({ text: speech, role: 'jesus' });
    lastIndex = start + m[0].length;
  }

  if (lastIndex < cleaned.length) {
    const tail = cleaned.slice(lastIndex).trim();
    if (tail) spans.push({ text: tail, role: spans.length > 0 ? 'narrator' : 'jesus' });
  }

  if (spans.length === 0) {
    spans.push({ text: cleaned, role: 'jesus' });
  }

  const phases: SpeechPhase[] = [];
  for (const s of spans) {
    const chunks = chunkTextForSpeech(s.text, maxChars);
    const safe = chunks.length > 0 ? chunks : [s.text];
    for (const c of safe) {
      if (c.trim()) phases.push({ text: c.trim(), role: s.role });
    }
  }
  return phases;
}

/**
 * Splits translated Bible chapter text (which may preserve "[v] ..." verse prefixes)
 * into role-aware phases using canonical red-letter verse membership + quote fallback.
 */
export function splitTranslatedBibleTextIntoVoicePhases(
  translatedText: string,
  bookName: string,
  chapter: number,
  redLetterMap: RedLetterMap,
  characterVoicesEnabled: boolean,
  maxChars = 200
): SpeechPhase[] {
  const lines = translatedText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!characterVoicesEnabled) {
    return chunkTextForSpeech(translatedText, maxChars).map((t) => ({
      text: t,
      role: 'narrator' as const,
    }));
  }

  const phases: SpeechPhase[] = [];
  for (const line of lines) {
    const match = line.match(/^\[(\d+)\]\s*(.+)$/);
    if (match) {
      const verseNum = parseInt(match[1], 10);
      const body = match[2].trim();
      const sub = splitBibleVerseIntoVoicePhases(
        bookName,
        chapter,
        verseNum,
        body,
        'web',
        redLetterMap,
        true,
        maxChars
      );
      phases.push(...sub);
    } else {
      const chunks = chunkTextForSpeech(line, maxChars);
      for (const c of chunks) {
        if (c.trim()) phases.push({ text: c.trim(), role: 'narrator' });
      }
    }
  }
  return phases.length > 0
    ? phases
    : chunkTextForSpeech(translatedText, maxChars).map((t) => ({
        text: t,
        role: 'narrator' as const,
      }));
}

export interface ResolvedVoicePlayback {
  voiceURI?: string;
  lang?: string;
  rate: number;
  pitch: number;
  usedSingleVoiceFallback: boolean;
}

function findVoiceByURI(
  voices: SpeechSynthesisVoice[],
  uri?: string
): SpeechSynthesisVoice | undefined {
  if (!uri) return undefined;
  return voices.find((v) => v.voiceURI === uri);
}

/**
 * Resolves Web Speech API parameters for a given role.
 * - When characterVoicesEnabled is false: strictly uses Narrator voice unchanged.
 * - When translated playback (targetLangBcp47) is active: keeps role voice if a voice
 *   matching that language exists, else falls back cleanly to the target language's
 *   narrator voice.
 * - If device has <= 1 usable voice (or roles resolve to the same voice URI): applies
 *   subtle pitch/rate offsets so speakers still remain subtly distinct.
 */
export function resolveVoicePlaybackParams(
  role: VoiceRole,
  settings: AppSettings,
  availableVoices: SpeechSynthesisVoice[],
  targetLangBcp47?: string
): ResolvedVoicePlayback {
  const baseRate = settings.speechRate || 1.0;
  const basePitch = settings.speechPitch || 1.0;
  const narratorURI =
    settings.voiceRoles?.narratorURI || settings.defaultVoiceURI || '';
  const usableVoices = availableVoices.filter((v) => Boolean(v.voiceURI));

  // Toggle OFF -> everything in Narrator voice, identical to single-voice mode
  if (!settings.characterVoicesEnabled) {
    if (targetLangBcp47) {
      const prefix = targetLangBcp47.split('-')[0].toLowerCase();
      const targetVoices = usableVoices.filter((v) =>
        v.lang.toLowerCase().startsWith(prefix)
      );
      return {
        voiceURI: targetVoices[0]?.voiceURI,
        lang: targetLangBcp47,
        rate: baseRate,
        pitch: basePitch,
        usedSingleVoiceFallback: false,
      };
    }
    return {
      voiceURI: narratorURI || undefined,
      rate: baseRate,
      pitch: basePitch,
      usedSingleVoiceFallback: false,
    };
  }

  const narratorVoice =
    findVoiceByURI(usableVoices, narratorURI) ||
    usableVoices.find((v) => v.default) ||
    usableVoices[0];

  const desiredRoleURI =
    role === 'jesus'
      ? settings.voiceRoles?.jesusURI || narratorURI
      : role === 'dialogue'
      ? settings.voiceRoles?.dialogueURI || narratorURI
      : narratorURI;

  const chosenRoleVoice =
    findVoiceByURI(usableVoices, desiredRoleURI) || narratorVoice;

  // Translated playback branch
  if (targetLangBcp47) {
    const prefix = targetLangBcp47.split('-')[0].toLowerCase();
    const targetVoices = usableVoices.filter((v) =>
      v.lang.toLowerCase().startsWith(prefix)
    );

    if (
      chosenRoleVoice &&
      chosenRoleVoice.lang.toLowerCase().startsWith(prefix)
    ) {
      return {
        voiceURI: chosenRoleVoice.voiceURI,
        lang: targetLangBcp47,
        rate: baseRate,
        pitch: basePitch,
        usedSingleVoiceFallback: false,
      };
    }

    if (targetVoices.length >= 2 && role !== 'narrator') {
      const idx = role === 'jesus' ? 1 : Math.min(2, targetVoices.length - 1);
      return {
        voiceURI: targetVoices[idx].voiceURI,
        lang: targetLangBcp47,
        rate: baseRate,
        pitch: basePitch,
        usedSingleVoiceFallback: false,
      };
    }

    // Fallback to target language's narrator voice (+ gentle pitch/rate offset if 0 or 1 target voice)
    const fallbackPitch =
      role === 'jesus'
        ? clampSpeechValue(basePitch - 0.08, 0.5, 2.0)
        : role === 'dialogue'
        ? clampSpeechValue(basePitch + 0.08, 0.5, 2.0)
        : basePitch;
    const fallbackRate =
      role === 'jesus'
        ? clampSpeechValue(baseRate - 0.04, 0.5, 2.0)
        : role === 'dialogue'
        ? clampSpeechValue(baseRate + 0.04, 0.5, 2.0)
        : baseRate;

    return {
      voiceURI: targetVoices[0]?.voiceURI,
      lang: targetLangBcp47,
      rate: fallbackRate,
      pitch: fallbackPitch,
      usedSingleVoiceFallback: targetVoices.length <= 1,
    };
  }

  // Original-language playback branch
  const sharesSameVoice =
    usableVoices.length <= 1 ||
    !chosenRoleVoice ||
    (narratorVoice && chosenRoleVoice.voiceURI === narratorVoice.voiceURI);

  if (role !== 'narrator' && sharesSameVoice) {
    const pitchOffset = role === 'jesus' ? -0.1 : 0.1;
    const rateOffset = role === 'jesus' ? -0.05 : 0.05;
    return {
      voiceURI: chosenRoleVoice?.voiceURI || narratorURI || undefined,
      rate: clampSpeechValue(baseRate + rateOffset, 0.5, 2.0),
      pitch: clampSpeechValue(basePitch + pitchOffset, 0.5, 2.0),
      usedSingleVoiceFallback: true,
    };
  }

  return {
    voiceURI: chosenRoleVoice?.voiceURI || desiredRoleURI || narratorURI || undefined,
    rate: baseRate,
    pitch: basePitch,
    usedSingleVoiceFallback: false,
  };
}
