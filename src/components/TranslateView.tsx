import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Headphones,
  KeyRound,
  Languages,
  Loader2,
  RotateCcw,
  Share2,
  Square,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { AppSettings, Book, LanguageOption, TranslationRecord } from '../types';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { translationService, ttsService } from '../services/voxService';
import { LanguageSelector } from './LanguageSelector';
import { Waveform } from './Waveform';

interface TranslateViewProps {
  initialText: string;
  books: Book[];
  languages: LanguageOption[];
  settings: AppSettings;
  onGoToSettings: () => void;
}

export const TranslateView: React.FC<TranslateViewProps> = ({
  initialText,
  books,
  languages,
  settings,
  onGoToSettings,
}) => {
  const [sourceText, setSourceText] = useState(
    initialText ||
      'We are made for cooperation, like feet, like hands, like eyelids, like the rows of the upper and lower teeth.'
  );
  const [targetCode, setTargetCode] = useState(
    settings.defaultTargetLanguageCode || 'es'
  );
  const [translatedText, setTranslatedText] = useState('');
  const [activeProvider, setActiveProvider] = useState<string | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [history, setHistory] = useState<TranslationRecord[]>(() =>
    translationService.getHistory()
  );
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (initialText) {
      setSourceText(initialText);
      setTranslatedText('');
      setErrorMsg(null);
    }
  }, [initialText]);

  const hasAnyKey = Boolean(
    settings.apiKeys.geminiKey.trim() ||
      settings.apiKeys.groqKey.trim() ||
      settings.apiKeys.openrouterKey.trim()
  );

  const selectedLang =
    languages.find((l) => l.code === targetCode) || languages[0];

  const handleTranslate = async () => {
    setIsTranslating(true);
    setErrorMsg(null);
    setErrorCode(null);

    const res = await translationService.translateText(
      sourceText,
      selectedLang,
      'Translation Studio'
    );
    setIsTranslating(false);

    if (res.ok) {
      setTranslatedText(res.translatedText);
      setActiveProvider(res.provider);
      setHistory(translationService.getHistory());
    } else {
      setErrorCode(res.errorCode);
      setErrorMsg(res.message);
    }
  };

  const handleListenTranslation = () => {
    if (!translatedText) return;
    if (isSpeaking) {
      ttsService.stop();
      setIsSpeaking(false);
      return;
    }
    ttsService.speakText(translatedText, {
      lang: selectedLang?.bcp47,
      rate: settings.speechRate,
      pitch: settings.speechPitch,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  };

  const handleCopy = async () => {
    if (!translatedText) return;
    try {
      await navigator.clipboard.writeText(translatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setShareNote('Copy failed — please select the text manually.');
    }
  };

  const handleShare = async () => {
    if (!translatedText) return;
    const payload = `${translatedText}\n\n(Translated to ${selectedLang.name} via VoxLingua)`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `VoxLingua Translation (${selectedLang.name})`,
          text: payload,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy();
    setShareNote('Translation copied to clipboard for sharing.');
    setTimeout(() => setShareNote(null), 2500);
  };

  return (
    <div className="animate-page-enter mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            World Language Translator
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Translate passages, chapters, or verses into 100+ world languages using your own Gemini API key stored locally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Load sample chapter from library"
            defaultValue=""
            onChange={(e) => {
              const [bookId, chIdxStr] = e.target.value.split(':');
              const b = books.find((x) => x.id === bookId);
              const ch = b?.chapters[parseInt(chIdxStr || '0', 10)];
              if (ch) {
                setSourceText(ch.content.slice(0, 2000));
                setTranslatedText('');
              }
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="" disabled>
              Load text from Library book...
            </option>
            {books.map((b) =>
              b.chapters.slice(0, 3).map((ch, idx) => (
                <option key={`${b.id}:${idx}`} value={`${b.id}:${idx}`}>
                  {b.title} — {ch.title}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Offline Notice */}
      {!isOnline && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-900"
        >
          <WifiOff className="h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
          <span>
            <strong>Needs internet:</strong> You are offline, so live translation is unavailable.
            Your library books, bundled KJV &amp; WEB Bibles, and device voices still read and play
            offline.
          </span>
        </div>
      )}

      {/* Honest BYOK Setup Instructions when no key is configured */}
      {!hasAnyKey && (
        <div className="rounded-xl border border-orange-300 bg-orange-50/70 p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-orange-600" aria-hidden="true" />
                <span>Bring Your Own Free Gemini API Key (No Fake Translations)</span>
              </div>
              <p className="text-sm text-slate-700">
                VoxLingua never fakes translations. To translate live into 100+ languages:
              </p>
              <ol className="list-decimal pl-5 text-xs sm:text-sm text-slate-700 space-y-1">
                <li>
                  Create a free Gemini API key in{' '}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-700 underline"
                  >
                    Google AI Studio
                  </a>
                  .
                </li>
                <li>Paste the key into Settings (stored strictly in your browser localStorage).</li>
                <li>Return here to translate side-by-side and listen in your target language.</li>
              </ol>
            </div>
            <button
              type="button"
              onClick={onGoToSettings}
              className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 transition-colors whitespace-nowrap shrink-0"
            >
              Open Settings &amp; Paste Key
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Translation Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Source Pane */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Original Text · Live Translation (Online Only)
            </span>
            <span className="font-mono-tabular text-xs text-slate-400">
              {sourceText.length} chars
            </span>
          </div>
          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            rows={10}
            placeholder="Paste or type text from any book, chapter, or verse..."
            aria-label="Original text to translate"
            className="w-full flex-1 resize-y rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-sm sm:text-base text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />

          <div className="mt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <LanguageSelector
              languages={languages}
              value={targetCode}
              onChange={setTargetCode}
              label="Target Language (Major World Languages First)"
              className="flex-1"
            />
            <button
              type="button"
              onClick={() => void handleTranslate()}
              disabled={isTranslating}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 px-5 py-2.5 text-sm font-semibold text-white hover:from-blue-800 hover:to-purple-800 disabled:opacity-60 transition-all whitespace-nowrap shrink-0"
            >
              {isTranslating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Translating...
                </>
              ) : (
                <>
                  <Languages className="h-4 w-4" aria-hidden="true" />
                  Translate Now
                </>
              )}
            </button>
          </div>
        </div>

        {/* Translated Pane */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-700">
              Translated Output ({selectedLang.name})
            </span>
            {activeProvider && (
              <span className="text-xs text-slate-500 capitalize">
                Provider: {activeProvider}
              </span>
            )}
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="flex-1 rounded-lg border border-orange-300 bg-orange-50 p-4 text-sm text-slate-900 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Translation could not complete</p>
                  <p className="mt-1 text-slate-700">{errorMsg}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {errorCode === 'MISSING_KEY' || errorCode === 'AUTH_ERROR' ? (
                  <button
                    type="button"
                    onClick={onGoToSettings}
                    className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    Configure API Key
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleTranslate()}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Retry
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 rounded-lg border border-slate-200 bg-slate-50/40 p-4 font-serif-reader text-base text-slate-900 leading-relaxed whitespace-pre-line min-h-[220px]">
              {translatedText || (
                <span className="font-sans text-sm text-slate-400">
                  Your translated text will appear here side-by-side for reading, audio playback, and sharing.
                </span>
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!translatedText}
                onClick={handleListenTranslation}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-40 transition-colors"
              >
                {isSpeaking ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" /> Stop Voice
                  </>
                ) : (
                  <>
                    <Headphones className="h-3.5 w-3.5" /> Listen in {selectedLang.name}
                  </>
                )}
              </button>
              <Waveform isPlaying={isSpeaking} bars={8} />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!translatedText}
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-blue-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                disabled={!translatedText}
                onClick={() => void handleShare()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Share2 className="h-3.5 w-3.5" /> Share
              </button>
            </div>
          </div>
          {shareNote && <p className="mt-2 text-xs text-blue-700">{shareNote}</p>}
        </div>
      </div>

      {/* Recent Translation History */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-bold text-slate-900">
            Recent Translations ({history.length})
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                translationService.clearHistory();
                setHistory([]);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-orange-600"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear History
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-sm text-slate-500">
            No translations saved yet. Completed translations are stored locally for quick review.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {history.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 p-4 text-sm space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-blue-700">
                    {item.targetLanguageName} · {item.provider}
                  </span>
                  <span className="font-mono-tabular">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs text-slate-600 line-clamp-2">{item.sourceText}</p>
                <p className="font-serif-reader text-sm text-slate-900 line-clamp-3">
                  {item.translatedText}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSourceText(item.sourceText);
                    setTargetCode(item.targetLanguageCode);
                    setTranslatedText(item.translatedText);
                    setActiveProvider(item.provider);
                  }}
                  className="text-xs font-semibold text-purple-700 hover:underline"
                >
                  Load in Translator
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
