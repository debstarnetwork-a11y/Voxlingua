import React, { useEffect, useMemo, useRef, useState } from 'react';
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
} from 'lucide-react';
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
} from '../types';
import { bibleService, translationService, ttsService } from '../services/voxService';
import { LanguageSelector } from './LanguageSelector';
import { Waveform } from './Waveform';

interface BibleViewProps {
  settings: AppSettings;
  languages: LanguageOption[];
  onUpdateSettings: (next: AppSettings) => void;
  onGoToTranslate: (text: string) => void;
  onGoToSettings: () => void;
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

  // Audio playback state
  const [activeVerseNum, setActiveVerseNum] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const playbackRef = useRef(0);

  // Inline verse/chapter translation
  const [targetLangCode, setTargetLangCode] = useState(
    settings.defaultTargetLanguageCode || 'es'
  );
  const [translatedLabel, setTranslatedLabel] = useState<string | null>(null);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  const selectedBookMeta = useMemo(
    () => BIBLE_BOOKS.find((b) => b.name === bookName) || BIBLE_BOOKS[18],
    [bookName]
  );

  const dailyVerse = useMemo(
    () => getDailyVerse(translationId),
    [translationId]
  );

  const loadChapter = async (
    tr: BibleTranslationId,
    bk: string,
    ch: number
  ) => {
    setLoading(true);
    setErrorMsg(null);
    stopAudio();
    try {
      const data = await bibleService.fetchChapter(tr, bk, ch);
      setChapterData(data);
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

  const stopAudio = () => {
    playbackRef.current += 1;
    ttsService.stop();
    setIsPlaying(false);
    setIsPaused(false);
    setActiveVerseNum(null);
  };

  const playFromVerseIndex = (startIdx: number) => {
    if (!chapterData || chapterData.verses.length === 0) return;
    const session = ++playbackRef.current;
    setIsPlaying(true);
    setIsPaused(false);

    const speakIdx = (idx: number) => {
      if (playbackRef.current !== session) return;
      if (idx >= chapterData.verses.length) {
        stopAudio();
        return;
      }
      const v = chapterData.verses[idx];
      setActiveVerseNum(v.verse);
      ttsService.speakText(v.text, {
        voiceURI: settings.defaultVoiceURI,
        rate: settings.speechRate,
        pitch: settings.speechPitch,
        onEnd: () => {
          if (playbackRef.current === session) {
            speakIdx(idx + 1);
          }
        },
        onError: () => stopAudio(),
      });
    };

    speakIdx(startIdx);
  };

  const handleTogglePlay = () => {
    if (isPlaying && !isPaused) {
      ttsService.pause();
      setIsPaused(true);
    } else if (isPlaying && isPaused) {
      ttsService.resume();
      setIsPaused(false);
    } else {
      playFromVerseIndex(0);
    }
  };

  const handleTranslateContent = async (label: string, text: string) => {
    const lang = languages.find((l) => l.code === targetLangCode) || languages[0];
    setTranslating(true);
    setTranslateError(null);
    setTranslatedLabel(`${label} → ${lang.name}`);
    const res = await translationService.translateText(text, lang, label);
    setTranslating(false);
    if (res.ok) {
      setTranslatedText(res.translatedText);
    } else {
      setTranslatedText(null);
      setTranslateError(res.message);
    }
  };

  const versionMeta = BIBLE_VERSIONS[translationId];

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

        <div className="inline-flex items-center rounded-lg bg-slate-100 p-1 self-start">
          {(['web', 'kjv'] as BibleTranslationId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTranslationId(id);
                onUpdateSettings({ ...settings, bibleTranslation: id });
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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
              onClick={() =>
                ttsService.speakText(dailyVerse.text, {
                  voiceURI: settings.defaultVoiceURI,
                  rate: settings.speechRate,
                })
              }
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
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="xl:col-span-5 flex flex-wrap items-center gap-3">
          <select
            value={bookName}
            onChange={(e) => {
              setBookName(e.target.value);
              setChapterNum(1);
            }}
            aria-label="Select Bible book"
            className="flex-1 min-w-[160px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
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
            onChange={(e) => setChapterNum(parseInt(e.target.value, 10))}
            aria-label="Select chapter"
            className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono-tabular font-semibold text-slate-900"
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

        <div className="xl:col-span-7 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!chapterData || loading}
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-40"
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
              disabled={!isPlaying && !isPaused}
              onClick={stopAudio}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5 fill-current" /> Stop
            </button>
            <Waveform isPlaying={isPlaying && !isPaused} bars={8} />
          </div>

          <div className="flex items-center gap-2">
            <LanguageSelector
              languages={languages}
              value={targetLangCode}
              onChange={setTargetLangCode}
              id="bible-translate-lang"
              className="w-44"
            />
            <button
              type="button"
              disabled={!chapterData || translating}
              onClick={() => {
                if (!chapterData) return;
                const fullText = chapterData.verses
                  .map((v) => `${v.verse}. ${v.text}`)
                  .join('\n');
                void handleTranslateContent(
                  `${chapterData.book} ${chapterData.chapter} (${versionMeta.shortName})`,
                  fullText.slice(0, 3500)
                );
              }}
              className="rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-40 whitespace-nowrap"
            >
              {translating ? 'Translating...' : 'Translate Chapter'}
            </button>
          </div>
        </div>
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
              <button
                type="button"
                onClick={onGoToSettings}
                className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Add Gemini Key in Settings
              </button>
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
                      const langObj = languages.find((l) => l.code === targetLangCode);
                      if (translatedText) {
                        ttsService.speakText(translatedText, {
                          lang: langObj?.bcp47,
                          rate: settings.speechRate,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200"
                  >
                    <Headphones className="h-3 w-3" /> Listen
                  </button>
                  <button
                    type="button"
                    onClick={() => {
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
      <article className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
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
                  {chapterData.translationName} · Public Domain · Source:{' '}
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
                return (
                  <li
                    key={v.verse}
                    className={`group flex items-start justify-between gap-4 rounded-lg p-3 transition-colors ${
                      isActive ? 'bg-orange-50' : 'hover:bg-slate-50'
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
