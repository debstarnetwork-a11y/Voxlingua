import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Headphones,
  Languages,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Sun,
} from 'lucide-react';
import { usePlaybackLifecycle } from '../services/playbackLifecycle';
import {
  BIBLE_BOOKS,
  BIBLE_VERSIONS,
  getDailyVerse,
} from '../data/bibleData';
import {
  AppSettings,
  BibleChapterData,
  BibleTranslationId,
  LanguageOption,
  VoiceRole,
} from '../types';
import {
  loadKjvRedLetterMap,
  resolveVoicePlaybackParams,
  splitBibleVerseIntoVoicePhases,
  splitTranslatedBibleTextIntoVoicePhases,
  type RedLetterMap,
} from '../services/voiceRoles';
import {
  bibleService,
  translationService,
  ttsService,
  type TranslationError,
  type TranslationResult,
} from '../services/voxService';
import { LanguageSelector } from './LanguageSelector';
import { Waveform } from './Waveform';

interface BibleViewProps {
  settings: AppSettings;
  languages: LanguageOption[];
  onUpdateSettings: (next: AppSettings) => void;
  onGoToTranslate: (text: string) => void;
  onGoToSettings: () => void;
}

interface BibleSpeechPhase {
  phaseIndex: number;
  verseIndex: number;
  verseNumber: number;
  chunkIndex: number;
  chunkTotal: number;
  text: string;
  role: VoiceRole;
}

function getNextBibleChapter(
  currentBook: string,
  currentChapter: number
): { book: string; chapter: number } | null {
  const bookIdx = BIBLE_BOOKS.findIndex((b) => b.name === currentBook);
  if (bookIdx === -1) return null;
  const meta = BIBLE_BOOKS[bookIdx];
  if (currentChapter < meta.chapters) {
    return { book: currentBook, chapter: currentChapter + 1 };
  }
  if (bookIdx + 1 < BIBLE_BOOKS.length) {
    return { book: BIBLE_BOOKS[bookIdx + 1].name, chapter: 1 };
  }
  return null;
}

export const BibleView: React.FC<BibleViewProps> = ({
  settings,
  languages,
  onUpdateSettings,
  onGoToTranslate,
  onGoToSettings,
}) => {
  const [translationId, setTranslationId] = useState<BibleTranslationId>(
    settings.bibleTranslation || 'web'
  );
  const [bookName, setBookName] = useState('Psalms');
  const [chapterNum, setChapterNum] = useState(23);
  const [chapterData, setChapterData] = useState<BibleChapterData | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sequential phase-based audio playback state (Auto-advance ON by default)
  const [activePhaseIndex, setActivePhaseIndex] = useState<number | null>(null);
  const [activeVerseNum, setActiveVerseNum] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [continuousPlay, setContinuousPlay] = useState(true);
  const [chapterCompleted, setChapterCompleted] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [redLetterMap, setRedLetterMap] = useState<RedLetterMap>({});

  const playbackRef = useRef(0);
  const autoPlayOnLoadRef = useRef(false);
  const continuousPlayRef = useRef(continuousPlay);
  continuousPlayRef.current = continuousPlay;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const voicesRef = useRef(voices);
  voicesRef.current = voices;
  const redLetterMapRef = useRef(redLetterMap);
  redLetterMapRef.current = redLetterMap;
  const verseRefs = useRef<Record<number, HTMLLIElement | null>>({});

  useEffect(() => {
    void loadKjvRedLetterMap().then((map) => setRedLetterMap(map));
    const refreshVoices = () => setVoices(ttsService.getDeviceVoices());
    refreshVoices();
    if (ttsService.isSupported()) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      return () =>
        window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
    }
  }, []);

  // Inline verse/chapter translation + follow-along prefetch state
  const [targetLangCode, setTargetLangCode] = useState(
    settings.defaultTargetLanguageCode || 'es'
  );
  const [autoTranslate, setAutoTranslate] = useState(false);
  const autoTranslateRef = useRef(autoTranslate);
  autoTranslateRef.current = autoTranslate;

  const [translatedLabel, setTranslatedLabel] = useState<string | null>(null);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  const translationEpochRef = useRef(0);
  const translationPrefetchRef = useRef<
    Map<string, Promise<TranslationResult | TranslationError>>
  >(new Map());

  const handlePrevBibleChapter = () => {
    const idx = BIBLE_BOOKS.findIndex((b) => b.name === bookName);
    if (chapterNum > 1) {
      setChapterNum(chapterNum - 1);
    } else if (idx > 0) {
      const prevBook = BIBLE_BOOKS[idx - 1];
      setBookName(prevBook.name);
      setChapterNum(prevBook.chapters);
    }
  };

  const handleNextBibleChapter = () => {
    const nextRef = getNextBibleChapter(bookName, chapterNum);
    if (nextRef) {
      setBookName(nextRef.book);
      setChapterNum(nextRef.chapter);
    }
  };

  const lifecycle = usePlaybackLifecycle({
    isPlaying,
    isPaused,
    keepScreenAwake: settings.keepScreenAwake ?? true,
    title: `${bookName} ${chapterNum} (${BIBLE_VERSIONS[translationId].shortName})`,
    artist: 'VoxLingua Public-Domain Bible',
    album: BIBLE_VERSIONS[translationId].name,
    artworkUrl: '/pwa-512x512.png',
    onPlay: () => {
      if (isPaused) {
        playFromPhaseIndex(activePhaseIndex ?? 0);
      } else if (!isPlaying) {
        playFromPhaseIndex(0);
      }
    },
    onPause: () => {
      if (isPlaying && !isPaused) {
        playbackRef.current += 1;
        ttsService.stop();
        setIsPaused(true);
      }
    },
    onStop: () => stopAudio(),
    onPrevious: handlePrevBibleChapter,
    onNext: handleNextBibleChapter,
  });

  const selectedBookMeta = useMemo(
    () => BIBLE_BOOKS.find((b) => b.name === bookName) || BIBLE_BOOKS[18],
    [bookName]
  );

  const dailyVerse = useMemo(
    () => getDailyVerse(translationId),
    [translationId]
  );

  const selectedLang = useMemo(
    () => languages.find((l) => l.code === targetLangCode) || languages[0],
    [languages, targetLangCode]
  );

  // Build ordered <=200-char phases across ALL verses (no verse or character cap)
  const phases = useMemo<BibleSpeechPhase[]>(() => {
    if (!chapterData) return [];
    const list: BibleSpeechPhase[] = [];
    chapterData.verses.forEach((v, verseIndex) => {
      const rolePhases = splitBibleVerseIntoVoicePhases(
        chapterData.book,
        chapterData.chapter,
        v.verse,
        v.text,
        chapterData.translationId,
        redLetterMap,
        settings.characterVoicesEnabled,
        200
      );
      rolePhases.forEach((p, chunkIndex) => {
        list.push({
          phaseIndex: list.length,
          verseIndex,
          verseNumber: v.verse,
          chunkIndex,
          chunkTotal: rolePhases.length,
          text: p.text,
          role: p.role,
        });
      });
    });
    return list;
  }, [chapterData, redLetterMap, settings.characterVoicesEnabled]);

  const stopAudio = (preserveCompleted = false) => {
    playbackRef.current += 1;
    ttsService.stop();
    setIsPlaying(false);
    setIsPaused(false);
    if (!preserveCompleted) {
      setActivePhaseIndex(null);
      setActiveVerseNum(null);
      setChapterCompleted(false);
      setTtsNotice(null);
    }
  };

  const getOrPrefetchChapterTranslation = useCallback(
    (
      tr: BibleTranslationId,
      bk: string,
      ch: number,
      lang: LanguageOption,
      knownData?: BibleChapterData
    ): Promise<TranslationResult | TranslationError> => {
      const key = `${tr}:${bk}:${ch}:${lang.code}`;
      const existing = translationPrefetchRef.current.get(key);
      if (existing) return existing;

      const promise = (async (): Promise<TranslationResult | TranslationError> => {
        try {
          const data = knownData ?? (await bibleService.fetchChapter(tr, bk, ch));
          const fullText = data.verses.map((v) => `${v.verse}. ${v.text}`).join('\n');
          const res = await translationService.translateLongText(
            fullText,
            lang,
            `${bk} ${ch} (${BIBLE_VERSIONS[tr].shortName})`
          );
          if (!res.ok) {
            translationPrefetchRef.current.delete(key);
          }
          return res;
        } catch (err) {
          translationPrefetchRef.current.delete(key);
          return {
            ok: false,
            errorCode: 'API_ERROR',
            message:
              err instanceof Error
                ? err.message
                : `Unable to load ${bk} ${ch} for translation.`,
          };
        }
      })();

      translationPrefetchRef.current.set(key, promise);
      return promise;
    },
    []
  );

  const runFollowAlongTranslation = useCallback(
    async (
      tr: BibleTranslationId,
      bk: string,
      ch: number,
      lang: LanguageOption,
      knownData?: BibleChapterData
    ) => {
      const epoch = ++translationEpochRef.current;
      const versionShort = BIBLE_VERSIONS[tr].shortName;
      setTranslating(true);
      setTranslateError(null);
      setTranslatedLabel(`${bk} ${ch} (${versionShort}) → ${lang.name}`);

      // Kick off prefetch for the NEXT chapter in parallel if auto-advance is enabled
      const nextRef = continuousPlayRef.current ? getNextBibleChapter(bk, ch) : null;
      if (nextRef) {
        void getOrPrefetchChapterTranslation(tr, nextRef.book, nextRef.chapter, lang);
      }

      const res = await getOrPrefetchChapterTranslation(tr, bk, ch, lang, knownData);
      if (translationEpochRef.current !== epoch) return;

      setTranslating(false);
      if (res.ok) {
        setTranslatedText(res.translatedText);
        setTranslateError(null);
      } else {
        setTranslatedText(null);
        setTranslateError(`Translation unavailable: ${res.message}`);
      }
    },
    [getOrPrefetchChapterTranslation]
  );

  const advanceToNextChapter = (currentBook: string, currentChapter: number): boolean => {
    const nextRef = getNextBibleChapter(currentBook, currentChapter);
    if (!nextRef) return false;
    autoPlayOnLoadRef.current = true;
    setBookName(nextRef.book);
    setChapterNum(nextRef.chapter);
    return true;
  };

  const playFromPhaseIndex = (
    startPhaseIdx: number,
    overridePhases?: BibleSpeechPhase[],
    overrideChapterData?: BibleChapterData
  ) => {
    const targetPhases = overridePhases ?? phases;
    const targetData = overrideChapterData ?? chapterData;
    if (!targetData || targetPhases.length === 0) return;

    if (!ttsService.isSupported()) {
      setTtsNotice('Speech synthesis is not supported in this browser.');
      return;
    }

    const clampedStart = Math.max(0, Math.min(startPhaseIdx, targetPhases.length - 1));
    const session = ++playbackRef.current;
    setIsPlaying(true);
    setIsPaused(false);
    setChapterCompleted(false);
    setTtsNotice(null);

    // Pre-fetch next chapter translation ahead of time while reading current chapter
    if (autoTranslateRef.current && continuousPlayRef.current) {
      const nextRef = getNextBibleChapter(targetData.book, targetData.chapter);
      if (nextRef && selectedLang) {
        void getOrPrefetchChapterTranslation(
          targetData.translationId,
          nextRef.book,
          nextRef.chapter,
          selectedLang
        );
      }
    }

    const speakPhase = (phaseIdx: number, isFirstInSession: boolean) => {
      if (playbackRef.current !== session) return;

      if (phaseIdx >= targetPhases.length) {
        if (
          continuousPlayRef.current &&
          advanceToNextChapter(targetData.book, targetData.chapter)
        ) {
          return;
        }
        playbackRef.current += 1;
        setIsPlaying(false);
        setIsPaused(false);
        setChapterCompleted(true);
        return;
      }

      const phase = targetPhases[phaseIdx];
      setActivePhaseIndex(phaseIdx);
      setActiveVerseNum(phase.verseNumber);

      const verseEl = verseRefs.current[phase.verseNumber];
      if (verseEl && typeof verseEl.scrollIntoView === 'function') {
        verseEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }

      const voiceParams = resolveVoicePlaybackParams(
        phase.role,
        settingsRef.current,
        voicesRef.current
      );

      ttsService.speakText(phase.text, {
        voiceURI: voiceParams.voiceURI,
        rate: voiceParams.rate,
        pitch: voiceParams.pitch,
        cancelPrevious: isFirstInSession,
        onEnd: () => {
          if (playbackRef.current === session) {
            speakPhase(phaseIdx + 1, false);
          }
        },
        onError: (reason) => {
          console.warn(
            `[VoxLingua Bible TTS] Phase ${phaseIdx + 1}/${targetPhases.length} (v.${phase.verseNumber}) error:`,
            reason
          );
          if (playbackRef.current === session) {
            setTtsNotice(
              `Speech notice at verse ${phase.verseNumber} (${reason}) — continuing to next phase.`
            );
            speakPhase(phaseIdx + 1, false);
          }
        },
      });
    };

    speakPhase(clampedStart, true);
  };

  const playFromVerseIndex = (verseIdx: number) => {
    const firstPhase = phases.find((p) => p.verseIndex === verseIdx);
    playFromPhaseIndex(firstPhase ? firstPhase.phaseIndex : 0);
  };

  const loadChapter = async (
    tr: BibleTranslationId,
    bk: string,
    ch: number
  ) => {
    const shouldAutoPlay = autoPlayOnLoadRef.current;
    autoPlayOnLoadRef.current = false;
    setLoading(true);
    setErrorMsg(null);
    stopAudio();
    try {
      const data = await bibleService.fetchChapter(tr, bk, ch);
      setChapterData(data);

      if (autoTranslateRef.current && selectedLang) {
        void runFollowAlongTranslation(tr, bk, ch, selectedLang, data);
      } else {
        translationEpochRef.current += 1;
        setTranslatedText(null);
        setTranslatedLabel(null);
        setTranslateError(null);
      }

      if (shouldAutoPlay && data.verses.length > 0) {
        const nextPhases: BibleSpeechPhase[] = [];
        data.verses.forEach((v, verseIndex) => {
          const rolePhases = splitBibleVerseIntoVoicePhases(
            data.book,
            data.chapter,
            v.verse,
            v.text,
            data.translationId,
            redLetterMapRef.current,
            settingsRef.current.characterVoicesEnabled,
            200
          );
          rolePhases.forEach((p, chunkIndex) => {
            nextPhases.push({
              phaseIndex: nextPhases.length,
              verseIndex,
              verseNumber: v.verse,
              chunkIndex,
              chunkTotal: rolePhases.length,
              text: p.text,
              role: p.role,
            });
          });
        });
        setTimeout(() => playFromPhaseIndex(0, nextPhases, data), 40);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load Bible chapter.'
      );
      setChapterData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChapter(translationId, bookName, chapterNum);
    return () => {
      playbackRef.current += 1;
      ttsService.stop();
    };
  }, [translationId, bookName, chapterNum]);

  // Cancel active/pending phases if default voice changes
  useEffect(() => {
    if (isPlaying || isPaused) {
      stopAudio();
    }
  }, [settings.defaultVoiceURI]);

  const handleTogglePlay = () => {
    if (isPlaying && !isPaused) {
      playbackRef.current += 1;
      ttsService.stop();
      setIsPaused(true);
    } else if (isPlaying && isPaused) {
      playFromPhaseIndex(activePhaseIndex ?? 0);
    } else {
      playFromPhaseIndex(0);
    }
  };

  const handleTranslateContent = async (label: string, text: string) => {
    const epoch = ++translationEpochRef.current;
    setTranslating(true);
    setTranslateError(null);
    setTranslatedLabel(`${label} → ${selectedLang.name}`);
    const res = await translationService.translateLongText(text, selectedLang, label);
    if (translationEpochRef.current !== epoch) return;
    setTranslating(false);
    if (res.ok) {
      setTranslatedText(res.translatedText);
    } else {
      setTranslatedText(null);
      setTranslateError(`Translation unavailable: ${res.message}`);
    }
  };

  const versionMeta = BIBLE_VERSIONS[translationId];
  const totalVerses = chapterData?.verses.length ?? 0;
  const activePhase =
    activePhaseIndex !== null ? phases[activePhaseIndex] ?? null : null;
  const currentVersePos = activePhase ? activePhase.verseIndex + 1 : 0;
  const progressPct =
    phases.length > 0 && activePhaseIndex !== null
      ? Math.round(((activePhaseIndex + 1) / phases.length) * 100)
      : 0;

  return (
    <div className="animate-page-enter mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Header & Public Domain Statement */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Public-Domain Bible Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span>
              <strong>{versionMeta.name}</strong> · {versionMeta.publicDomainNotice}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap sm:inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start max-w-full">
          {(['web', 'kjv'] as BibleTranslationId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                stopAudio();
                setTranslationId(id);
                onUpdateSettings({ ...settings, bibleTranslation: id });
              }}
              className={`rounded-md px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                translationId === id
                  ? 'bg-white text-blue-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {BIBLE_VERSIONS[id].name}
            </button>
          ))}
        </div>
      </div>

      {/* Daily Verse Card */}
      <section className="rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 p-6 text-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">
              Daily Verse · {dailyVerse.reference} ({versionMeta.shortName})
            </p>
            <p className="font-serif-reader text-lg sm:text-xl leading-relaxed">
              “{dailyVerse.text}”
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                stopAudio();
                ttsService.speakText(dailyVerse.text, {
                  voiceURI: settings.defaultVoiceURI,
                  rate: settings.speechRate,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              <Headphones className="h-3.5 w-3.5" /> Listen
            </button>
            <button
              type="button"
              onClick={() =>
                void handleTranslateContent(dailyVerse.reference, dailyVerse.text)
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25"
            >
              <Languages className="h-3.5 w-3.5" /> Translate
            </button>
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setBookName(dailyVerse.book);
                setChapterNum(dailyVerse.chapter);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/10"
            >
              <BookOpen className="h-3.5 w-3.5" /> Open Chapter
            </button>
          </div>
        </div>
      </section>

      {/* Navigation, Audio & Translation Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-4 flex flex-wrap items-center gap-3">
            <select
              value={bookName}
              onChange={(e) => {
                stopAudio();
                setBookName(e.target.value);
                setChapterNum(1);
              }}
              aria-label="Select Bible book"
              className="flex-1 min-w-[150px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
            >
              <optgroup label="Old Testament (39 Books)">
                {BIBLE_BOOKS.filter((b) => b.testament === 'OT').map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="New Testament (27 Books)">
                {BIBLE_BOOKS.filter((b) => b.testament === 'NT').map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
            </select>

            <select
              value={chapterNum}
              onChange={(e) => {
                stopAudio();
                setChapterNum(parseInt(e.target.value, 10));
              }}
              aria-label="Select chapter"
              className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono-tabular font-semibold text-slate-900"
            >
              {Array.from({ length: selectedBookMeta.chapters }, (_, i) => i + 1).map(
                (num) => (
                  <option key={num} value={num}>
                    Ch. {num}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="xl:col-span-8 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!chapterData || loading}
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-40 whitespace-nowrap"
              >
                {isPlaying && !isPaused ? (
                  <>
                    <Pause className="h-3.5 w-3.5 fill-current" /> Pause
                  </>
                ) : isPaused ? (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" /> Resume
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" /> Listen Chapter
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!isPlaying && !isPaused && !chapterCompleted}
                onClick={() => stopAudio()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current" /> Stop
              </button>
              <Waveform isPlaying={isPlaying && !isPaused} bars={8} />

              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer ml-1">
                <input
                  type="checkbox"
                  checked={continuousPlay}
                  onChange={(e) => setContinuousPlay(e.target.checked)}
                  className="h-3.5 w-3.5 accent-blue-700"
                />
                <span className="whitespace-nowrap">Auto-next chapter</span>
              </label>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    characterVoicesEnabled: !settings.characterVoicesEnabled,
                  })
                }
                aria-pressed={settings.characterVoicesEnabled}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  settings.characterVoicesEnabled
                    ? 'border-purple-300 bg-purple-50 text-purple-800'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                Character voices: {settings.characterVoicesEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    keepScreenAwake: !(settings.keepScreenAwake ?? true),
                  })
                }
                aria-pressed={settings.keepScreenAwake ?? true}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  (settings.keepScreenAwake ?? true)
                    ? lifecycle.wakeLockActive
                      ? 'border-orange-400 bg-orange-50 text-orange-800'
                      : 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Wake Lock:{' '}
                  {(settings.keepScreenAwake ?? true)
                    ? lifecycle.wakeLockActive
                      ? 'Active'
                      : 'On'
                    : 'Off'}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <LanguageSelector
                languages={languages}
                value={targetLangCode}
                onChange={(nextCode) => {
                  setTargetLangCode(nextCode);
                  if (autoTranslate && chapterData) {
                    const nextLang =
                      languages.find((l) => l.code === nextCode) || selectedLang;
                    if (nextLang) {
                      void runFollowAlongTranslation(
                        translationId,
                        chapterData.book,
                        chapterData.chapter,
                        nextLang,
                        chapterData
                      );
                    }
                  }
                }}
                id="bible-translate-lang"
                className="w-40 sm:w-44"
              />
              <button
                type="button"
                disabled={!chapterData || translating}
                onClick={() => {
                  if (!chapterData) return;
                  void runFollowAlongTranslation(
                    translationId,
                    chapterData.book,
                    chapterData.chapter,
                    selectedLang,
                    chapterData
                  );
                }}
                className="rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-40 whitespace-nowrap"
              >
                {translating ? 'Translating...' : 'Translate Chapter'}
              </button>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoTranslate}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    setAutoTranslate(enabled);
                    if (enabled && chapterData) {
                      void runFollowAlongTranslation(
                        translationId,
                        chapterData.book,
                        chapterData.chapter,
                        selectedLang,
                        chapterData
                      );
                    }
                  }}
                  className="h-3.5 w-3.5 accent-purple-700"
                />
                <span className="whitespace-nowrap">Follow-along</span>
              </label>
            </div>
          </div>
        </div>

        {/* Live Chapter Reading Progress Bar */}
        {chapterData && totalVerses > 0 && (isPlaying || isPaused || chapterCompleted) && (
          <div
            aria-live="polite"
            className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2 text-slate-700">
              <span className="font-mono-tabular font-semibold text-blue-800">
                {chapterData.book} {chapterData.chapter} · Verse {currentVersePos} of {totalVerses}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-mono-tabular text-slate-500">
                Phase {(activePhaseIndex ?? 0) + 1} of {phases.length} ({progressPct}%)
              </span>
              {activePhase && (
                <span
                  className={`rounded px-2 py-0.5 font-semibold ${
                    settings.characterVoicesEnabled && activePhase.role === 'jesus'
                      ? 'bg-purple-100 text-purple-900'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {settings.characterVoicesEnabled && activePhase.role === 'jesus'
                    ? translationId === 'kjv'
                      ? 'Jesus voice (Red-letter KJV)'
                      : 'Jesus voice (Best-effort WEB)'
                    : 'Narrator voice'}
                </span>
              )}
              {isPaused && (
                <span className="rounded bg-orange-100 px-2 py-0.5 font-semibold text-orange-800">
                  Paused
                </span>
              )}
              {chapterCompleted && (
                <span className="rounded bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
                  Chapter complete ({totalVerses} of {totalVerses} verses read)
                </span>
              )}
            </div>
            <div className="w-full sm:w-48 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-600 to-orange-500 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {lifecycle.backgroundPauseNote && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-slate-800">
            <span>{lifecycle.backgroundPauseNote}</span>
            <button
              type="button"
              onClick={() => {
                lifecycle.clearBackgroundPauseNote();
                playFromPhaseIndex(activePhaseIndex ?? 0);
              }}
              className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
            >
              Resume exact verse
            </button>
          </div>
        )}

        <p className="text-[11px] text-slate-500">
          {lifecycle.mediaSessionSupported ? 'Lock-screen Media Session enabled · ' : ''}
          {(settings.keepScreenAwake ?? true)
            ? lifecycle.wakeLockSupported
              ? 'Wake Lock keeps screen awake while playing (some mobile OS browsers still pause speech on manual lock; exact verse stays saved for Resume).'
              : 'Wake Lock unsupported on this browser; exact verse stays saved for Resume.'
            : 'Wake Lock off · exact verse stays saved for Resume.'}
          {' · '}Chapter translation is online-only (requires internet + your API key).
        </p>

        {ttsNotice && (
          <p role="status" className="text-xs text-orange-700">
            {ttsNotice}
          </p>
        )}
      </div>

      {/* Inline Translation Result */}
      {(translatedText || translateError || translating) && (
        <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-5">
          {translating ? (
            <div className="flex items-center gap-2 text-sm text-purple-900">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Translating {translatedLabel}...</span>
            </div>
          ) : translateError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-900">
              <span>{translateError}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onGoToSettings}
                  className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Settings / API Key
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoTranslate(false);
                    setTranslateError(null);
                  }}
                  className="text-xs text-slate-600 hover:text-slate-900"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-purple-900">
                  {translatedLabel}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!translatedText || !chapterData) return;
                      stopAudio();
                      const transPhases = splitTranslatedBibleTextIntoVoicePhases(
                        translatedText,
                        chapterData.book,
                        chapterData.chapter,
                        redLetterMapRef.current,
                        settingsRef.current.characterVoicesEnabled
                      );
                      if (transPhases.length === 0) return;
                      const session = ++playbackRef.current;
                      const speakTrans = (idx: number, isFirst: boolean) => {
                        if (playbackRef.current !== session || idx >= transPhases.length) return;
                        const p = transPhases[idx];
                        const voiceParams = resolveVoicePlaybackParams(
                          p.role,
                          settingsRef.current,
                          voicesRef.current,
                          selectedLang?.bcp47
                        );
                        ttsService.speakText(p.text, {
                          voiceURI: voiceParams.voiceURI,
                          lang: voiceParams.lang,
                          rate: voiceParams.rate,
                          pitch: voiceParams.pitch,
                          cancelPrevious: isFirst,
                          onEnd: () => speakTrans(idx + 1, false),
                          onError: () => speakTrans(idx + 1, false),
                        });
                      };
                      speakTrans(0, true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200"
                  >
                    <Headphones className="h-3 w-3" /> Listen
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAutoTranslate(false);
                      setTranslatedText(null);
                      setTranslatedLabel(null);
                    }}
                    className="text-xs text-slate-600 hover:text-slate-900"
                  >
                    Close
                  </button>
                </div>
              </div>
              <p className="font-serif-reader text-base text-slate-900 whitespace-pre-line leading-relaxed">
                {translatedText}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Chapter Verses Surface */}
      <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
            <span>
              Loading {bookName} {chapterNum} ({versionMeta.shortName})...
            </span>
          </div>
        ) : errorMsg ? (
          <div className="rounded-lg border border-orange-300 bg-orange-50 p-5 text-sm text-slate-900 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Unable to load chapter</p>
                <p className="mt-1 text-slate-700">{errorMsg}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadChapter(translationId, bookName, chapterNum)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        ) : chapterData ? (
          <>
            <header className="mb-6 pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  {chapterData.book} {chapterData.chapter}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {chapterData.translationName} · Public Domain · {totalVerses} verses · Source:{' '}
                  {chapterData.source === 'bundled'
                    ? 'Bundled offline scripture'
                    : chapterData.source === 'cached'
                    ? 'Offline browser cache'
                    : 'Public Bible API (cached for offline reuse)'}
                </p>
              </div>
            </header>

            <ol className="space-y-3">
              {chapterData.verses.map((v, idx) => {
                const isActive = activeVerseNum === v.verse;
                const rlKey = `${chapterData.book}|${chapterData.chapter}|${v.verse}`;
                const hasJesusWords =
                  settings.characterVoicesEnabled && Boolean(redLetterMap[rlKey]);
                return (
                  <li
                    key={v.verse}
                    ref={(el) => {
                      verseRefs.current[v.verse] = el;
                    }}
                    data-jesus-verse={hasJesusWords ? 'true' : 'false'}
                    className={`group flex items-start justify-between gap-4 rounded-lg p-3 transition-colors ${
                      isActive
                        ? 'bg-orange-50 ring-1 ring-orange-300'
                        : hasJesusWords
                        ? 'hover:bg-purple-50/50 border-l-2 border-purple-300'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-serif-reader text-base sm:text-lg text-slate-900 leading-relaxed">
                      <span className="font-mono-tabular text-xs font-bold text-blue-700 mr-2.5 align-super">
                        {v.verse}
                      </span>
                      {v.text}
                    </p>
                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 shrink-0">
                      <button
                        type="button"
                        onClick={() => playFromVerseIndex(idx)}
                        title={`Listen from verse ${v.verse}`}
                        aria-label={`Listen to ${chapterData.book} ${chapterData.chapter}:${v.verse}`}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Headphones className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onGoToTranslate(v.text)}
                        title={`Open verse ${v.verse} in Translator`}
                        aria-label={`Translate ${chapterData.book} ${chapterData.chapter}:${v.verse}`}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-purple-50 hover:text-purple-700"
                      >
                        <Languages className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        ) : null}
      </article>
    </div>
  );
};
