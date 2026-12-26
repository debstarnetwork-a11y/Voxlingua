import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark as BookmarkIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Headphones,
  Languages,
  List,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Sun,
  Trash2,
  Volume2,
} from 'lucide-react';
import { BookCover } from './BookCover';
import { usePlaybackLifecycle } from '../services/playbackLifecycle';
import {
  AppSettings,
  Book,
  Bookmark,
  LanguageOption,
  ReaderTheme,
  ReadingProgress,
  SpeechPhase,
} from '../types';
import {
  resolveVoicePlaybackParams,
  splitBookTextIntoVoicePhases,
} from '../services/voiceRoles';
import {
  settingsService,
  translationService,
  ttsService,
  type TranslationError,
  type TranslationResult,
} from '../services/voxService';
import { LanguageSelector } from './LanguageSelector';
import { Waveform } from './Waveform';

interface ReaderViewProps {
  books: Book[];
  activeBookId: string | null;
  progressMap: Record<string, ReadingProgress>;
  bookmarks: Bookmark[];
  settings: AppSettings;
  languages: LanguageOption[];
  onSelectBook: (bookId: string) => void;
  onSaveProgress: (progress: ReadingProgress) => void;
  onAddBookmark: (bm: Omit<Bookmark, 'id' | 'createdAt'>) => void;
  onRemoveBookmark: (id: string) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onGoToTranslate: (text: string) => void;
  onGoToSettings: () => void;
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  books,
  activeBookId,
  progressMap,
  bookmarks,
  settings,
  languages,
  onSelectBook,
  onSaveProgress,
  onAddBookmark,
  onRemoveBookmark,
  onUpdateSettings,
  onGoToTranslate,
  onGoToSettings,
}) => {
  const book = useMemo(
    () =>
      books.find((b) => b.id === activeBookId || (b.slug && b.slug === activeBookId)) ||
      books[0] ||
      null,
    [books, activeBookId]
  );

  const initialProg = book ? progressMap[book.id] : undefined;
  const [chapterIndex, setChapterIndex] = useState<number>(
    initialProg?.chapterIndex ?? 0
  );
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number>(
    initialProg?.sentenceIndex ?? 0
  );

  // Sync chapter index when book changes
  useEffect(() => {
    if (!book) return;
    const p = progressMap[book.id];
    const safeCh =
      p && p.chapterIndex < book.chapters.length ? p.chapterIndex : 0;
    setChapterIndex(safeCh);
    setActiveSentenceIdx(p?.sentenceIndex ?? 0);
    stopAudio();
    translationEpochRef.current += 1;
    setInlineTranslation(null);
    setInlineError(null);
  }, [book?.id]);

  // Sidebar drawer state on mobile
  const [showSidebar, setShowSidebar] = useState(false);

  // TTS state (Auto-advance ON by default)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>(
    settings.defaultVoiceURI
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0); // 0 = off, -1 = end of chapter
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // Highlight / inline translation + follow-along prefetch state
  const [selectedText, setSelectedText] = useState('');
  const [inlineLangCode, setInlineLangCode] = useState(
    settings.defaultTargetLanguageCode || 'es'
  );
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [inlineTranslation, setInlineTranslation] = useState<string | null>(null);
  const [inlineTranslating, setInlineTranslating] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const playbackSessionRef = useRef(0);
  const playStartTimestampRef = useRef<number | null>(null);
  const phasesRef = useRef<SpeechPhase[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  voicesRef.current = voices;
  const sleepMinutesRef = useRef(sleepMinutes);
  sleepMinutesRef.current = sleepMinutes;
  const autoAdvanceRef = useRef(autoAdvance);
  autoAdvanceRef.current = autoAdvance;
  const autoTranslateRef = useRef(autoTranslate);
  autoTranslateRef.current = autoTranslate;
  const translationEpochRef = useRef(0);
  const translationPrefetchRef = useRef<
    Map<string, Promise<TranslationResult | TranslationError>>
  >(new Map());

  // Load real device voices
  const refreshVoices = () => {
    if (!ttsService.isSupported()) return;
    const list = ttsService.getDeviceVoices();
    setVoices(list);
    if (!selectedVoiceURI && list.length > 0) {
      const englishOrFirst =
        list.find((v) => v.lang.startsWith('en')) || list[0];
      setSelectedVoiceURI(englishOrFirst.voiceURI);
    }
  };

  useEffect(() => {
    refreshVoices();
    if (ttsService.isSupported()) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      return () => {
        window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
      };
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      playbackSessionRef.current += 1;
      ttsService.stop();
    };
  }, []);

  const currentChapter = book?.chapters[chapterIndex] || book?.chapters[0];
  const phases = useMemo<SpeechPhase[]>(
    () =>
      currentChapter
        ? splitBookTextIntoVoicePhases(
            currentChapter.content,
            settings.characterVoicesEnabled
          )
        : [],
    [currentChapter?.id, currentChapter?.content, settings.characterVoicesEnabled]
  );
  const sentences = useMemo(() => phases.map((p) => p.text), [phases]);
  phasesRef.current = phases;

  const persistCurrentReadingPosition = useCallback(() => {
    if (!book || !currentChapter) return;
    const totalChapters = Math.max(1, book.chapters.length);
    const chProgress =
      sentences.length > 0 ? (activeSentenceIdx + 1) / sentences.length : 1;
    const overall = Math.min(
      100,
      Math.round(((chapterIndex + chProgress) / totalChapters) * 100)
    );

    onSaveProgress({
      bookId: book.id,
      chapterIndex,
      sentenceIndex: activeSentenceIdx,
      scrollPercent: Math.round(chProgress * 100),
      overallPercent: overall,
      updatedAt: new Date().toISOString(),
    });
  }, [book, currentChapter, chapterIndex, activeSentenceIdx, sentences.length, onSaveProgress]);

  const lifecycle = usePlaybackLifecycle({
    isPlaying,
    isPaused,
    keepScreenAwake: settings.keepScreenAwake ?? true,
    title: currentChapter ? `${book?.title || 'Book'} · ${currentChapter.title}` : book?.title || 'VoxLingua',
    artist: book?.author || 'VoxLingua Reader',
    album: book?.title || 'VoxLingua Library',
    artworkUrl: book?.coverImageUrl,
    onPlay: () => {
      if (isPaused) {
        speakFromIndex(activeSentenceIdx, chapterIndex);
      } else if (!isPlaying) {
        speakFromIndex(activeSentenceIdx, chapterIndex);
      }
    },
    onPause: () => {
      if (isPlaying && !isPaused) {
        playbackSessionRef.current += 1;
        ttsService.stop();
        setIsPaused(true);
        recordElapsedAudio();
        persistCurrentReadingPosition();
      }
    },
    onStop: () => stopAudio(),
    onPrevious:
      book && chapterIndex > 0
        ? () => handleSelectChapter(chapterIndex - 1)
        : undefined,
    onNext:
      book && chapterIndex + 1 < book.chapters.length
        ? () => handleSelectChapter(chapterIndex + 1)
        : undefined,
    onPersistPosition: persistCurrentReadingPosition,
  });

  // Save reading progress whenever chapter or sentence advances
  useEffect(() => {
    persistCurrentReadingPosition();
  }, [persistCurrentReadingPosition]);

  // Sleep timer countdown (pauses while user is paused)
  useEffect(() => {
    if (!isPlaying || isPaused || sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      stopAudio();
      setSleepMinutes(0);
      setSleepRemainingSec(null);
      return;
    }
    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, isPaused, sleepRemainingSec]);

  const recordElapsedAudio = () => {
    if (playStartTimestampRef.current) {
      const elapsedSec = (Date.now() - playStartTimestampRef.current) / 1000;
      if (elapsedSec > 2) {
        settingsService.recordListeningSeconds(elapsedSec);
      }
      playStartTimestampRef.current = null;
    }
  };

  const stopAudio = () => {
    playbackSessionRef.current += 1;
    ttsService.stop();
    setIsPlaying(false);
    setIsPaused(false);
    recordElapsedAudio();
  };

  const getOrPrefetchChapterTranslation = useCallback(
    (chIdx: number, lang: LanguageOption): Promise<TranslationResult | TranslationError> => {
      if (!book || !book.chapters[chIdx]) {
        return Promise.resolve({
          ok: false,
          errorCode: 'EMPTY_INPUT',
          message: 'No chapter text available.',
        });
      }
      const ch = book.chapters[chIdx];
      const key = `${book.id}:${chIdx}:${lang.code}`;
      const existing = translationPrefetchRef.current.get(key);
      if (existing) return existing;

      const promise = translationService
        .translateLongText(ch.content, lang, `${book.title} — ${ch.title}`)
        .then((res) => {
          if (!res.ok) translationPrefetchRef.current.delete(key);
          return res;
        });

      translationPrefetchRef.current.set(key, promise);
      return promise;
    },
    [book]
  );

  const runFollowAlongChapterTranslation = useCallback(
    async (chIdx: number, langCode: string) => {
      if (!book || !book.chapters[chIdx]) return;
      const targetLang = languages.find((l) => l.code === langCode) || languages[0];
      if (!targetLang) return;
      const epoch = ++translationEpochRef.current;
      setInlineTranslating(true);
      setInlineError(null);

      // Prefetch the next chapter in the background if auto-advance is on
      if (autoAdvanceRef.current && chIdx + 1 < book.chapters.length) {
        void getOrPrefetchChapterTranslation(chIdx + 1, targetLang);
      }

      const res = await getOrPrefetchChapterTranslation(chIdx, targetLang);
      if (translationEpochRef.current !== epoch) return;
      setInlineTranslating(false);
      if (res.ok) {
        setInlineTranslation(res.translatedText);
        setInlineError(null);
      } else {
        setInlineTranslation(null);
        setInlineError(`Translation unavailable: ${res.message}`);
      }
    },
    [book, languages, getOrPrefetchChapterTranslation]
  );

  const speakFromIndex = (startIdx: number, targetChIdx = chapterIndex) => {
    if (!ttsService.isSupported()) {
      setTtsError('Speech synthesis is not supported in this browser.');
      return;
    }
    const targetChapter = book?.chapters[targetChIdx];
    const targetPhases = targetChapter
      ? splitBookTextIntoVoicePhases(
          targetChapter.content,
          settingsRef.current.characterVoicesEnabled
        )
      : [];

    if (targetPhases.length === 0) {
      stopAudio();
      return;
    }

    const safeStartIdx =
      startIdx >= targetPhases.length ? 0 : Math.max(0, startIdx);

    setTtsError(null);
    const sessionId = ++playbackSessionRef.current;
    setIsPlaying(true);
    setIsPaused(false);
    if (!playStartTimestampRef.current) {
      playStartTimestampRef.current = Date.now();
    }

    // Trigger or prefetch chapter translation without blocking TTS playback
    if (autoTranslateRef.current) {
      void runFollowAlongChapterTranslation(targetChIdx, inlineLangCode);
    }

    const playNext = (idx: number, isFirstInSession: boolean) => {
      if (playbackSessionRef.current !== sessionId) return;
      if (idx >= targetPhases.length) {
        // Sleep timer ("End of chapter") overrides auto-advance
        if (sleepMinutesRef.current === -1) {
          stopAudio();
          setSleepMinutes(0);
          return;
        }
        if (autoAdvanceRef.current && book && targetChIdx + 1 < book.chapters.length) {
          const nextCh = targetChIdx + 1;
          setChapterIndex(nextCh);
          setActiveSentenceIdx(0);
          speakFromIndex(0, nextCh);
        } else {
          stopAudio();
          setActiveSentenceIdx(0);
        }
        return;
      }

      const phase = targetPhases[idx];
      const liveSettings = settingsRef.current;
      const effectiveSettings: AppSettings = selectedVoiceURI
        ? {
            ...liveSettings,
            defaultVoiceURI: selectedVoiceURI,
            voiceRoles: {
              ...(liveSettings.voiceRoles || { narratorURI: '', jesusURI: '', dialogueURI: '' }),
              narratorURI: selectedVoiceURI,
            },
          }
        : liveSettings;
      const voiceParams = resolveVoicePlaybackParams(
        phase.role,
        effectiveSettings,
        voicesRef.current
      );

      setActiveSentenceIdx(idx);
      ttsService.speakText(phase.text, {
        voiceURI: voiceParams.voiceURI,
        rate: voiceParams.rate,
        pitch: voiceParams.pitch,
        cancelPrevious: isFirstInSession,
        onEnd: () => {
          if (playbackSessionRef.current === sessionId) {
            playNext(idx + 1, false);
          }
        },
        onError: (reason) => {
          console.warn(
            `[VoxLingua Reader TTS] Phase ${idx + 1}/${targetPhases.length} error:`,
            reason
          );
          if (playbackSessionRef.current === sessionId) {
            setTtsError(`${reason} — skipped to next phase.`);
            playNext(idx + 1, false);
          }
        },
      });
    };

    playNext(safeStartIdx, true);
  };

  const handlePlayPause = () => {
    if (isPlaying && !isPaused) {
      playbackSessionRef.current += 1;
      ttsService.stop();
      setIsPaused(true);
      recordElapsedAudio();
    } else if (isPlaying && isPaused) {
      speakFromIndex(activeSentenceIdx, chapterIndex);
    } else {
      speakFromIndex(activeSentenceIdx, chapterIndex);
    }
  };

  const handleSelectChapter = (idx: number) => {
    const wasPlaying = isPlaying && !isPaused;
    stopAudio();
    setChapterIndex(idx);
    setActiveSentenceIdx(0);
    setShowSidebar(false);
    if (autoTranslateRef.current) {
      void runFollowAlongChapterTranslation(idx, inlineLangCode);
    } else {
      translationEpochRef.current += 1;
      setInlineTranslation(null);
      setInlineError(null);
    }
    if (wasPlaying) {
      setTimeout(() => speakFromIndex(0, idx), 60);
    }
  };

  const handleTextSelection = () => {
    const sel = window.getSelection()?.toString().trim() || '';
    if (sel.length > 1) {
      setSelectedText(sel.slice(0, 1500));
      setInlineTranslation(null);
      setInlineError(null);
    }
  };

  const runInlineTranslation = async (textToTranslate: string) => {
    const targetLang =
      languages.find((l) => l.code === inlineLangCode) || languages[0];
    const epoch = ++translationEpochRef.current;
    setInlineTranslating(true);
    setInlineError(null);
    const res = await translationService.translateLongText(
      textToTranslate,
      targetLang,
      book ? `${book.title} — ${currentChapter?.title}` : undefined
    );
    if (translationEpochRef.current !== epoch) return;
    setInlineTranslating(false);
    if (res.ok) {
      setInlineTranslation(res.translatedText);
    } else {
      setInlineError(`Translation unavailable: ${res.message}`);
    }
  };

  const handleAddBookmark = () => {
    if (!book || !currentChapter) return;
    const excerpt =
      selectedText ||
      sentences[activeSentenceIdx] ||
      currentChapter.content.slice(0, 140);
    onAddBookmark({
      bookId: book.id,
      chapterIndex,
      chapterTitle: currentChapter.title,
      excerpt: excerpt.slice(0, 180),
    });
  };

  const bookBookmarks = useMemo(
    () => (book ? bookmarks.filter((bm) => bm.bookId === book.id) : []),
    [bookmarks, book?.id]
  );

  if (!book) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">No book selected</h1>
        <p className="mt-2 text-sm text-slate-600">
          Add or select a book from your Library to start reading and listening.
        </p>
      </div>
    );
  }

  if (book.chapters.length === 0 && book.epubUrl) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 flex flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-700" aria-hidden="true" />
        <h1 className="text-lg font-bold text-slate-900">Loading {book.title}...</h1>
        <p className="text-sm text-slate-600">
          Parsing complete chapters from the bundled EPUB.
        </p>
      </div>
    );
  }

  const themeClasses: Record<ReaderTheme, string> = {
    light: 'bg-white text-slate-900 border-slate-200',
    dark: 'bg-slate-950 text-slate-100 border-slate-800',
    sepia: 'bg-[#FBF5E9] text-[#3B2F23] border-[#E5D7BE]',
  };

  const mutedTextClass =
    settings.readerTheme === 'dark' ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="animate-page-enter mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
      {/* Top Book & Controls Strip */}
      <div className="mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setShowSidebar(!showSidebar)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <List className="h-4 w-4" aria-hidden="true" />
            Chapters
          </button>
          <BookCover book={book} size="sm" />
          <div className="min-w-0">
            <select
              value={book.id}
              onChange={(e) => onSelectBook(e.target.value)}
              aria-label="Switch book"
              className="max-w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-base font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} — {b.author}
                </option>
              ))}
            </select>
            <p className="mt-0.5 text-xs text-slate-500 truncate px-1">
              {currentChapter?.title} · Chapter {chapterIndex + 1} of {book.chapters.length}
            </p>
          </div>
        </div>

        {/* Typography & Theme Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1">
            {(['light', 'sepia', 'dark'] as ReaderTheme[]).map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, readerTheme: theme })
                }
                className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                  settings.readerTheme === theme
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {theme}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  readerFontSize: Math.max(14, settings.readerFontSize - 2),
                })
              }
              aria-label="Decrease font size"
              className="px-2 py-0.5 text-xs font-bold text-slate-700 hover:text-blue-700"
            >
              A-
            </button>
            <span className="font-mono-tabular text-xs text-slate-500 px-1">
              {settings.readerFontSize}px
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  readerFontSize: Math.min(26, settings.readerFontSize + 2),
                })
              }
              aria-label="Increase font size"
              className="px-2 py-0.5 text-xs font-bold text-slate-700 hover:text-blue-700"
            >
              A+
            </button>
          </div>

          <button
            type="button"
            onClick={handleAddBookmark}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-orange-400 hover:text-orange-600"
          >
            <BookmarkIcon className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
            Bookmark
          </button>
        </div>
      </div>

      {/* LISTEN AUDIO STUDIO BAR (Web Speech API) */}
      <section
        aria-label="Audio playback controls"
        className="mb-6 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 via-white to-purple-50 p-4 sm:p-5"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handlePlayPause}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 px-4 py-2.5 text-sm font-semibold text-white hover:from-blue-800 hover:to-purple-800 transition-all"
            >
              {isPlaying && !isPaused ? (
                <>
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  Pause
                </>
              ) : isPaused ? (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  Resume
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  Listen Aloud
                </>
              )}
            </button>

            <button
              type="button"
              onClick={stopAudio}
              disabled={!isPlaying && !isPaused}
              aria-label="Stop audio"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop
            </button>

            <Waveform isPlaying={isPlaying && !isPaused} bars={10} className="px-1" />

            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">
                {settings.characterVoicesEnabled
                  ? phases[activeSentenceIdx]?.role === 'dialogue'
                    ? 'Dialogue voice (best-effort)'
                    : 'Narrator voice'
                  : 'Single Narrator voice'}
              </span>
              <span className="block text-[11px] text-slate-500">
                Browser speech synthesis · Phase {activeSentenceIdx + 1} of{' '}
                {Math.max(1, sentences.length)}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  characterVoicesEnabled: !settings.characterVoicesEnabled,
                })
              }
              aria-pressed={settings.characterVoicesEnabled}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                settings.characterVoicesEnabled
                  ? 'border-purple-300 bg-purple-50 text-purple-800'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              Character voices: {settings.characterVoicesEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Device Voice Picker */}
            <div className="flex items-center gap-1.5 min-w-[200px]">
              <Volume2 className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
              <select
                value={selectedVoiceURI}
                onChange={(e) => {
                  stopAudio();
                  setSelectedVoiceURI(e.target.value);
                  onUpdateSettings({
                    ...settings,
                    defaultVoiceURI: e.target.value,
                  });
                }}
                aria-label="Choose device voice"
                className="w-full max-w-[220px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {voices.length === 0 ? (
                  <option value="">Default browser voice</option>
                ) : (
                  voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Speed */}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <span>Speed</span>
              <select
                value={settings.speechRate}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    speechRate: parseFloat(e.target.value),
                  })
                }
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono-tabular"
              >
                {[0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0].map((r) => (
                  <option key={r} value={r}>
                    {r}x
                  </option>
                ))}
              </select>
            </label>

            {/* Pitch */}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <span>Pitch</span>
              <select
                value={settings.speechPitch}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    speechPitch: parseFloat(e.target.value),
                  })
                }
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono-tabular"
              >
                {[0.7, 0.85, 1.0, 1.15, 1.3].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
                className="h-3.5 w-3.5 accent-blue-700"
              />
              <span className="whitespace-nowrap">Auto-next chapter</span>
            </label>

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
                Keep screen awake:{' '}
                {(settings.keepScreenAwake ?? true)
                  ? lifecycle.wakeLockActive
                    ? 'Active'
                    : 'On'
                  : 'Off'}
              </span>
            </button>

            {/* Sleep Timer */}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <Clock className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
              <select
                value={sleepMinutes}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setSleepMinutes(val);
                  setSleepRemainingSec(val > 0 ? val * 60 : null);
                }}
                aria-label="Sleep timer"
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value={0}>Sleep: Off</option>
                <option value={10}>Sleep: 10 min</option>
                <option value={15}>Sleep: 15 min</option>
                <option value={30}>Sleep: 30 min</option>
                <option value={-1}>End of chapter</option>
              </select>
            </label>

            {sleepRemainingSec !== null && sleepRemainingSec > 0 && (
              <span className="font-mono-tabular text-xs font-semibold text-orange-600">
                {Math.floor(sleepRemainingSec / 60)}:
                {String(sleepRemainingSec % 60).padStart(2, '0')}
              </span>
            )}
          </div>
        </div>

        {(lifecycle.backgroundPauseNote || lifecycle.wakeLockNotice || !lifecycle.wakeLockSupported) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] text-slate-700">
            <span>
              {lifecycle.backgroundPauseNote ||
                lifecycle.wakeLockNotice ||
                'Wake Lock API is unavailable in this browser; exact reading spot stays saved for Resume if your screen locks.'}
            </span>
            {lifecycle.backgroundPauseNote && (
              <button
                type="button"
                onClick={() => {
                  lifecycle.clearBackgroundPauseNote();
                  speakFromIndex(activeSentenceIdx, chapterIndex);
                }}
                className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Resume from phase {activeSentenceIdx + 1}
              </button>
            )}
          </div>
        )}

        <p className="mt-2 text-[11px] text-slate-500">
          Screen-off &amp; lock controls: {lifecycle.mediaSessionSupported ? 'Media Session lock-screen controls active · ' : ''}
          {(settings.keepScreenAwake ?? true)
            ? 'Wake Lock keeps screen awake while listening when supported; if your mobile browser pauses speech on manual screen lock, exact position is saved for instant Resume.'
            : 'Wake Lock off — your device may sleep during playback; exact position stays saved for Resume.'}
          {' · '}Follow-along translation is online-only (requires internet + your API key).
        </p>

        {ttsError && (
          <div
            role="alert"
            className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs text-slate-900"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-orange-600" aria-hidden="true" />
              {ttsError}
            </span>
            <button
              type="button"
              onClick={() => speakFromIndex(activeSentenceIdx, chapterIndex)}
              className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
            >
              <RotateCcw className="h-3 w-3" /> Retry
            </button>
          </div>
        )}
      </section>

      {/* Main Reader Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Chapters & Bookmarks Sidebar */}
        <aside
          className={`lg:col-span-3 space-y-6 ${
            showSidebar ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Chapters ({book.chapters.length})
            </h2>
            <ul className="space-y-1 max-h-80 overflow-y-auto pr-1">
              {book.chapters.map((ch, idx) => (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectChapter(idx)}
                    className={`w-full text-left rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      idx === chapterIndex
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-mono-tabular opacity-75 mr-1.5">
                      {idx + 1}.
                    </span>
                    {ch.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Bookmarks ({bookBookmarks.length})
            </h2>
            {bookBookmarks.length === 0 ? (
              <p className="text-xs text-slate-500">
                Tap Bookmark above while reading to save a passage.
              </p>
            ) : (
              <ul className="space-y-2.5 max-h-64 overflow-y-auto">
                {bookBookmarks.map((bm) => (
                  <li
                    key={bm.id}
                    className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectChapter(bm.chapterIndex)}
                        className="font-semibold text-blue-700 hover:underline truncate"
                      >
                        {bm.chapterTitle}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(bm.id)}
                        aria-label="Remove bookmark"
                        className="text-slate-400 hover:text-orange-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 text-slate-600 line-clamp-2">
                      “{bm.excerpt}”
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Chapter Reading Surface */}
        <div className="lg:col-span-9 space-y-4">
          {/* Highlight-to-Translate / Chapter Translate Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Languages className="h-4 w-4 text-purple-700 shrink-0" aria-hidden="true" />
              {selectedText ? (
                <span className="truncate max-w-xs sm:max-w-md font-medium text-slate-900">
                  Selected: “{selectedText.slice(0, 70)}
                  {selectedText.length > 70 ? '...' : ''}”
                </span>
              ) : (
                <span>Highlight any text below to translate, or translate the full chapter</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <LanguageSelector
                languages={languages}
                value={inlineLangCode}
                onChange={(nextCode) => {
                  setInlineLangCode(nextCode);
                  if (autoTranslate) {
                    void runFollowAlongChapterTranslation(chapterIndex, nextCode);
                  }
                }}
                id="reader-inline-lang"
                className="w-44"
              />
              <button
                type="button"
                onClick={() =>
                  selectedText
                    ? void runInlineTranslation(selectedText)
                    : void runFollowAlongChapterTranslation(chapterIndex, inlineLangCode)
                }
                disabled={inlineTranslating}
                className="rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50 whitespace-nowrap"
              >
                {inlineTranslating
                  ? 'Translating...'
                  : selectedText
                  ? 'Translate Selection'
                  : 'Translate Chapter'}
              </button>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoTranslate}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    setAutoTranslate(enabled);
                    if (enabled) {
                      void runFollowAlongChapterTranslation(chapterIndex, inlineLangCode);
                    }
                  }}
                  className="h-3.5 w-3.5 accent-purple-700"
                />
                <span className="whitespace-nowrap">Follow-along</span>
              </label>
              {selectedText && (
                <button
                  type="button"
                  onClick={() => onGoToTranslate(selectedText)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Open Side-by-Side
                </button>
              )}
            </div>
          </div>

          {/* Inline Translation Result Drawer */}
          {(inlineTranslation || inlineError || inlineTranslating) && (
            <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-4">
              {inlineTranslating ? (
                <div className="flex items-center gap-2 text-xs text-purple-900">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    Translating {currentChapter?.title} into{' '}
                    {languages.find((l) => l.code === inlineLangCode)?.name}...
                  </span>
                </div>
              ) : inlineError ? (
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-900">
                  <span>{inlineError}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onGoToSettings}
                      className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                    >
                      Add Gemini Key in Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoTranslate(false);
                        setInlineError(null);
                      }}
                      className="text-slate-600 hover:text-slate-900"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="text-xs font-bold text-purple-900">
                      Translation ({languages.find((l) => l.code === inlineLangCode)?.name})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const langObj = languages.find((l) => l.code === inlineLangCode);
                          if (!inlineTranslation) return;
                          const transPhases = splitBookTextIntoVoicePhases(
                            inlineTranslation,
                            settings.characterVoicesEnabled
                          );
                          if (transPhases.length === 0) return;
                          stopAudio();
                          const sessionId = ++playbackSessionRef.current;
                          const speakTrans = (tIdx: number, isFirst: boolean) => {
                            if (playbackSessionRef.current !== sessionId || tIdx >= transPhases.length) {
                              return;
                            }
                            const p = transPhases[tIdx];
                            const voiceParams = resolveVoicePlaybackParams(
                              p.role,
                              settingsRef.current,
                              voicesRef.current,
                              langObj?.bcp47
                            );
                            ttsService.speakText(p.text, {
                              voiceURI: voiceParams.voiceURI,
                              lang: voiceParams.lang,
                              rate: voiceParams.rate,
                              pitch: voiceParams.pitch,
                              cancelPrevious: isFirst,
                              onEnd: () => speakTrans(tIdx + 1, false),
                              onError: () => speakTrans(tIdx + 1, false),
                            });
                          };
                          speakTrans(0, true);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200 hover:bg-blue-50"
                      >
                        <Headphones className="h-3 w-3" /> Listen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAutoTranslate(false);
                          setInlineTranslation(null);
                        }}
                        className="text-xs text-slate-600 hover:text-slate-900"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  <p className="font-serif-reader text-sm sm:text-base text-slate-900 whitespace-pre-line leading-relaxed">
                    {inlineTranslation}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Main Book Typography Container */}
          <article
            onMouseUp={handleTextSelection}
            onTouchEnd={handleTextSelection}
            className={`rounded-xl border p-6 sm:p-10 transition-colors ${
              themeClasses[settings.readerTheme]
            }`}
          >
            <header className="mb-6 pb-4 border-b border-current/10">
              <p className={`text-xs font-semibold ${mutedTextClass}`}>
                {book.title} · Chapter {chapterIndex + 1} of {book.chapters.length}
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">
                {currentChapter?.title}
              </h1>
              {book.creditLine && (
                <p className={`mt-1.5 text-xs ${mutedTextClass}`}>{book.creditLine}</p>
              )}
            </header>

            <div
              className="font-serif-reader leading-[1.8] space-y-4 max-w-[70ch]"
              style={{ fontSize: `${settings.readerFontSize}px` }}
            >
              <p>
                {phases.map((phase, idx) => {
                  const isActive = idx === activeSentenceIdx && (isPlaying || isPaused);
                  const isSavedPos = idx === activeSentenceIdx && !isPlaying && !isPaused;
                  const isDialogue =
                    settings.characterVoicesEnabled && phase.role === 'dialogue';
                  return (
                    <span
                      key={idx}
                      data-voice-role={phase.role}
                      onClick={() => speakFromIndex(idx, chapterIndex)}
                      title={
                        isDialogue
                          ? 'Dialogue (Dialogue voice) — click to listen from here'
                          : 'Click sentence to listen from here'
                      }
                      className={`cursor-pointer rounded px-0.5 transition-colors ${
                        isActive
                          ? settings.readerTheme === 'dark'
                            ? 'bg-orange-500/30 text-white'
                            : 'bg-orange-100 text-slate-950 underline decoration-orange-500 decoration-2 underline-offset-4'
                          : isSavedPos
                          ? settings.readerTheme === 'dark'
                            ? 'bg-blue-500/20'
                            : 'bg-blue-50/70'
                          : isDialogue
                          ? settings.readerTheme === 'dark'
                            ? 'text-purple-200 hover:bg-blue-500/10'
                            : 'text-purple-900 hover:bg-blue-500/10'
                          : 'hover:bg-blue-500/10'
                      }`}
                    >
                      {phase.text}{' '}
                    </span>
                  );
                })}
              </p>
            </div>

            {/* Chapter Pagination */}
            <footer className="mt-10 pt-6 border-t border-current/10 flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={chapterIndex === 0}
                onClick={() => handleSelectChapter(chapterIndex - 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-4 py-2 text-xs font-semibold disabled:opacity-35 hover:bg-blue-500/10"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous Chapter
              </button>

              <button
                type="button"
                disabled={chapterIndex >= book.chapters.length - 1}
                onClick={() => handleSelectChapter(chapterIndex + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-35 hover:bg-purple-700"
              >
                Next Chapter
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
};
