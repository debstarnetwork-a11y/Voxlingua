import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Globe2,
  Headphones,
  Languages,
  Play,
  ShieldCheck,
  Square,
  Upload,
} from 'lucide-react';
import { AppRoute, Book, ReadingProgress } from '../types';
import { BookCover } from './BookCover';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';
import { Waveform } from './Waveform';
import { ttsService } from '../services/voxService';

interface HomeViewProps {
  books: Book[];
  progressMap: Record<string, ReadingProgress>;
  onNavigate: (route: AppRoute) => void;
  onOpenBook: (bookId: string) => void;
  onQuickTranslate: (text: string) => void;
}

const FAQS = [
  {
    q: 'How do device voices work in VoxLingua?',
    a: 'VoxLingua uses your browser’s built-in Web Speech API (speechSynthesis) to read books and Bible chapters aloud using the real voices installed on your device. Voice availability and quality depend on your operating system and browser—we never claim synthetic voice cloning.',
  },
  {
    q: 'Where is my Gemini API key stored when I translate?',
    a: 'Your Gemini API key (and optional Groq or OpenRouter fallback keys) stays strictly in your browser’s localStorage. Requests go directly from your browser to Google’s API endpoint—never through a third-party proxy.',
  },
  {
    q: 'Which Bible translations are included?',
    a: 'Only verified public-domain translations: the King James Version (KJV, 1769) and the World English Bible (WEB). Copyrighted translations such as NIV, ESV, or NLT are intentionally excluded.',
  },
  {
    q: 'Can I read and listen offline?',
    a: 'Yes. Uploaded EPUB, PDF, and TXT books, bundled public-domain classics, cached Bible chapters, and your device’s local speech voices all work offline once VoxLingua is loaded or installed as a PWA.',
  },
];

export const HomeView: React.FC<HomeViewProps> = ({
  books,
  progressMap,
  onNavigate,
  onOpenBook,
  onQuickTranslate,
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [demoPlaying, setDemoPlaying] = useState(false);

  const samplePreviewText =
    'In the beginning was the Word. Read any book, listen in your device voice, and translate across more than one hundred world languages.';

  const toggleHeroSample = () => {
    if (demoPlaying) {
      ttsService.stop();
      setDemoPlaying(false);
      return;
    }
    ttsService.speakText(samplePreviewText, {
      onStart: () => setDemoPlaying(true),
      onEnd: () => setDemoPlaying(false),
      onError: () => setDemoPlaying(false),
    });
  };

  const featuredBooks = books.slice(0, 3);

  return (
    <div className="animate-page-enter bg-white text-slate-900">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-blue-50/70 via-purple-50/30 to-transparent"
        />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-7 space-y-6">
              <p className="text-sm font-semibold tracking-tight text-blue-700">
                Universal Ebook Audio Reader &amp; World Language Translator
              </p>
              <h1
                className="text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-slate-900 leading-[1.08]"
                style={{ textWrap: 'balance' }}
              >
                Listen to any book.{' '}
                <span className="bg-gradient-to-r from-blue-700 to-purple-700 bg-clip-text text-transparent">
                  Translate into any tongue.
                </span>
              </h1>
              <p className="max-w-2xl text-base sm:text-lg text-slate-600 leading-relaxed">
                Upload EPUB, PDF, or TXT ebooks, explore public-domain Bibles (KJV &amp; WEB), listen sentence by sentence in your chosen device voice, and translate passages into 100+ world languages with your own Gemini API key.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('library')}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:from-blue-800 hover:to-purple-800 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  Open Library &amp; Upload Book
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('bible')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:border-orange-500 hover:text-orange-600 transition-colors whitespace-nowrap"
                >
                  Open Public-Domain Bible
                </button>
                <PWAInstallButton variant="full" />
              </div>

              {/* Compact interactive audio preview */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={toggleHeroSample}
                    aria-label={demoPlaying ? 'Stop sample audio' : 'Play sample device voice'}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-500 text-white hover:bg-orange-600 transition-colors"
                  >
                    {demoPlaying ? (
                      <Square className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      Test Browser Device Voice
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      Uses your real Web Speech API voices locally
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <Waveform isPlaying={demoPlaying} bars={10} />
                  <button
                    type="button"
                    onClick={() => onQuickTranslate(samplePreviewText)}
                    className="text-xs font-semibold text-blue-700 hover:text-purple-700 underline underline-offset-4 whitespace-nowrap"
                  >
                    Translate sample
                  </button>
                </div>
              </div>
            </div>

            {/* Orbital Accent Visual */}
            <div className="lg:col-span-5 flex items-center justify-center py-4">
              <div
                className="relative flex h-72 w-72 sm:h-88 sm:w-88 items-center justify-center"
                aria-hidden="true"
              >
                {/* Outer Orbital Ring */}
                <div className="animate-orbit-slow absolute inset-0 rounded-full border border-dashed border-blue-300">
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 h-4 w-4 rounded-full bg-orange-500 shadow-sm" />
                  <span className="absolute bottom-6 right-4 h-3 w-3 rounded-full bg-purple-600" />
                </div>

                {/* Middle Orbital Ring */}
                <div className="animate-orbit-reverse absolute inset-7 rounded-full border border-purple-200">
                  <span className="absolute top-1/2 -left-1.5 -translate-y-1/2 h-3 w-3 rounded-full bg-blue-700" />
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-orange-500" />
                </div>

                {/* Inner Gradient Core */}
                <div className="relative z-10 flex h-44 w-44 sm:h-48 sm:w-48 flex-col items-center justify-center rounded-full bg-gradient-to-br from-blue-700 via-indigo-700 to-purple-700 p-6 text-center text-white shadow-lg">
                  <BrandMark variant="icon" size="lg" />
                  <span className="mt-3 text-xs font-semibold tracking-wide text-blue-100">
                    100+ World Languages
                  </span>
                  <span className="mt-1 font-mono-tabular text-xs text-orange-300">
                    EPUB · PDF · TXT · BIBLE
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* IMMEDIATE CATALOGUE PREVIEW (VISIBLE ON FIRST LOAD) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16 border-b border-slate-200">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Ready to Read &amp; Listen Now
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Public-domain classics pre-loaded in your library, alongside instant support for your own EPUB, PDF, and TXT uploads.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-purple-700 whitespace-nowrap"
          >
            View full library ({books.length})
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {featuredBooks.map((book) => {
            const prog = progressMap[book.id];
            const pct = prog ? Math.round(prog.overallPercent) : 0;

            return (
              <article
                key={book.id}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-400"
              >
                <div>
                  <div className="flex items-start gap-4">
                    <BookCover book={book} size="sm" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-bold text-slate-900 truncate">
                        {book.title}
                      </h3>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {book.author}
                      </p>
                      <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                        <span>{book.chapters.length} chapters</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{pct}% read</span>
                      </div>
                    </div>
                  </div>
                  <p className="mt-4 text-sm text-slate-600 line-clamp-2">
                    {book.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-orange-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenBook(book.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-700 transition-colors whitespace-nowrap"
                  >
                    {pct > 0 ? 'Resume' : 'Read & Listen'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* CORE CAPABILITIES (ASYMMETRIC BENTO GRID) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 lg:py-16 border-b border-slate-200">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Built for Global Readers, Listeners, and Translators
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600">
            Every workflow runs cleanly in your browser with honest capabilities and full user control.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-orange-600">
                <Headphones className="h-4 w-4" aria-hidden="true" />
                <span>01. Natural Device Speech Synthesis</span>
              </div>
              <h3 className="mt-3 text-xl font-bold text-slate-900">
                Sentence-by-Sentence Audio with Sleep Timer
              </h3>
              <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
                Pick any real voice installed on your device. Adjust speed and pitch, click any sentence to jump right in, follow live highlighting as it reads, and set an automatic sleep timer.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
              <span className="text-xs text-slate-500">
                Web Speech API · Real device voices
              </span>
              <button
                type="button"
                onClick={() => onNavigate('reader')}
                className="text-xs font-semibold text-blue-700 hover:text-purple-700"
              >
                Open Audio Reader
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-gradient-to-br from-blue-700 to-purple-700 p-6 sm:p-8 text-white flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-orange-300">
                <Languages className="h-4 w-4" aria-hidden="true" />
                <span>02. 100+ World Languages</span>
              </div>
              <h3 className="mt-3 text-xl font-bold">
                BYOK Gemini Translation
              </h3>
              <p className="mt-2 text-sm text-blue-100 leading-relaxed">
                Translate highlights, chapters, or verses into Spanish, French, Arabic, Hindi, Japanese, Swahili, Yoruba, and 100+ languages using your own free Gemini API key.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('translate')}
              className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-orange-300 hover:text-white"
            >
              Open Translator
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>03. In-Browser File Parsing</span>
              </div>
              <h3 className="mt-3 text-lg font-bold text-slate-900">
                EPUB, PDF &amp; TXT Library
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Files are parsed locally in your browser—never uploaded to external servers. Progress, bookmarks, and chapters persist cleanly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-purple-700"
            >
              Upload a Book
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-purple-700">
                <Globe2 className="h-4 w-4" aria-hidden="true" />
                <span>04. Public-Domain Scripture Studio</span>
              </div>
              <h3 className="mt-3 text-xl font-bold text-slate-900">
                King James Version (KJV) &amp; World English Bible (WEB)
              </h3>
              <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
                Navigate all 66 books with daily verses, verse-by-verse audio playback, and instant translation into your chosen language. Strictly public-domain editions only.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
              <span className="text-xs text-slate-500">
                66 Books · Bundled offline passages + live public API
              </span>
              <button
                type="button"
                onClick={() => onNavigate('bible')}
                className="text-xs font-semibold text-blue-700 hover:text-purple-700"
              >
                Read the Bible
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 border-b border-slate-200">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mb-8">
          How VoxLingua Works
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <span className="font-mono-tabular text-sm font-bold text-orange-600">Step 01</span>
            <h3 className="mt-2 text-lg font-bold text-slate-900">Add a Book or Open Scripture</h3>
            <p className="mt-2 text-sm text-slate-600">
              Upload any DRM-free EPUB, PDF, or TXT file from your device, pick a bundled classic, or browse KJV &amp; WEB Bible chapters.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <span className="font-mono-tabular text-sm font-bold text-blue-700">Step 02</span>
            <h3 className="mt-2 text-lg font-bold text-slate-900">Choose Your Device Voice</h3>
            <p className="mt-2 text-sm text-slate-600">
              Select a voice installed on your phone or computer, tune speed and pitch, and follow highlighted sentences hands-free.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <span className="font-mono-tabular text-sm font-bold text-purple-700">Step 03</span>
            <h3 className="mt-2 text-lg font-bold text-slate-900">Translate &amp; Listen Globally</h3>
            <p className="mt-2 text-sm text-slate-600">
              Add your free Gemini API key in Settings to translate any highlighted phrase, chapter, or verse side-by-side into 100+ languages.
            </p>
          </div>
        </div>
      </section>

      {/* PRICING CONCEPT PLACEHOLDER */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 border-b border-slate-200">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-semibold text-orange-600">
            Pricing Concept Preview — Currently 100% Free &amp; BYOK
          </p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Simple Plans for Individual &amp; Synced Cloud Reading
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Free Local &amp; BYOK</h3>
              <p className="mt-1 text-sm text-slate-600">Active right now in your browser</p>
              <p className="mt-4 font-mono-tabular text-3xl font-extrabold text-slate-900">
                $0 <span className="text-sm font-normal text-slate-500">/ forever</span>
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
                <li>Unlimited local EPUB, PDF &amp; TXT parsing</li>
                <li>All device Web Speech API voices &amp; sleep timer</li>
                <li>Public-domain KJV &amp; WEB Bibles</li>
                <li>100+ language translations via your own Gemini key</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="mt-8 w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
            >
              Start Reading Free
            </button>
          </div>

          <div className="rounded-xl border border-purple-300 bg-gradient-to-br from-blue-50 to-purple-50 p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900">VoxLingua Pro (Concept)</h3>
                <span className="text-xs font-semibold text-purple-700">Roadmap Preview</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">For cross-device cloud sync &amp; teams</p>
              <p className="mt-4 font-mono-tabular text-3xl font-extrabold text-slate-900">
                $7 <span className="text-sm font-normal text-slate-500">/ month (concept)</span>
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
                <li>Supabase cloud library &amp; cross-device bookmark sync</li>
                <li>Managed translation credits without manual API setup</li>
                <li>Shared church, classroom, or study-group reading lists</li>
                <li>Expo iOS &amp; Android mobile app companion sync</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="mt-8 w-full rounded-lg border border-purple-300 bg-white py-2.5 text-sm font-semibold text-purple-800 hover:bg-purple-100/60 transition-colors"
            >
              Configure Free BYOK Today
            </button>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mb-6">
          Frequently Asked Questions
        </h2>
        <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="py-4">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 text-left text-sm sm:text-base font-semibold text-slate-900 hover:text-blue-700"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                      isOpen ? 'rotate-180 text-orange-500' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t-2 border-orange-500 bg-blue-950 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <BrandMark variant="footer-dark" size="sm" />
              <p className="mt-3 text-xs text-blue-200">
                Built with Supabase cloud sync, privacy-first BYOK AI translation, and local fallback by{' '}
                <span className="font-semibold text-white">Deb Angel Digital</span>.
              </p>
            </div>

            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-blue-100">
              <button type="button" onClick={() => onNavigate('library')} className="hover:text-orange-400 transition-colors">
                Library
              </button>
              <button type="button" onClick={() => onNavigate('reader')} className="hover:text-orange-400 transition-colors">
                Reader
              </button>
              <button type="button" onClick={() => onNavigate('bible')} className="hover:text-orange-400 transition-colors">
                Bible (KJV &amp; WEB)
              </button>
              <button type="button" onClick={() => onNavigate('translate')} className="hover:text-orange-400 transition-colors">
                Translate
              </button>
              <button type="button" onClick={() => onNavigate('settings')} className="hover:text-orange-400 transition-colors">
                Settings
              </button>
              <button type="button" onClick={() => onNavigate('admin')} className="hover:text-orange-400 transition-colors">
                Admin
              </button>
            </nav>
          </div>

          <div className="mt-6 pt-6 border-t border-blue-900 flex flex-wrap items-center justify-between gap-4 text-xs text-blue-200">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
              Client-side EPUB/PDF parsing · Per-user RLS &amp; Storage isolation
            </span>
            <span>© {new Date().getFullYear()} VoxLingua · Deb Angel Digital</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
