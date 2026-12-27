import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, LogIn, Menu, User, X } from 'lucide-react';
import { AdminView } from './components/AdminView';
import { AuthPanel } from './components/AuthPanel';
import { BibleView } from './components/BibleView';
import { BrandMark } from './components/BrandMark';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { OfflineBanner } from './components/OfflineBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReaderView } from './components/ReaderView';
import { SettingsView } from './components/SettingsView';
import { TranslateView } from './components/TranslateView';
import { isBookVisibleInLibrary } from './data/sampleBooks';
import { supabase } from './lib/supabaseClient';
import {
  authService,
  bookService,
  flushPendingSyncToSupabase,
  isCloudSyncActive,
  settingsService,
  translationService,
} from './services/voxService';
import {
  AppRoute,
  AppSettings,
  AuthSessionInfo,
  Book,
  Bookmark,
  LanguageOption,
  ReadingProgress,
} from './types';

const NAV_ITEMS: Array<{ id: AppRoute; label: string }> = [
  { id: 'library', label: 'Library' },
  { id: 'bible', label: 'Bible' },
  { id: 'translate', label: 'Translate' },
  { id: 'settings', label: 'Settings' },
];

function getRouteFromPath(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/admin') return 'admin';
  if (clean === '/library') return 'library';
  if (clean === '/reader') return 'reader';
  if (clean === '/bible') return 'bible';
  if (clean === '/translate') return 'translate';
  if (clean === '/settings') return 'settings';
  return 'home';
}

function getPathForRoute(route: AppRoute): string {
  return route === 'home' ? '/' : `/${route}`;
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined'
      ? getRouteFromPath(window.location.pathname)
      : 'home'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('voxlingua_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [session, setSession] = useState<AuthSessionInfo | null>(() =>
    authService.getCachedSession()
  );

  const [books, setBooks] = useState<Book[]>(() => bookService.listBooks());
  const [activeBookId, setActiveBookId] = useState<string | null>(
    () => bookService.listBooks()[0]?.id ?? null
  );
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>(
    () => bookService.getAllProgress()
  );
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() =>
    bookService.getBookmarks()
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    settingsService.getSettings()
  );
  const [languages, setLanguages] = useState<LanguageOption[]>(() =>
    translationService.getLanguages(false)
  );
  const [translatePrefill, setTranslatePrefill] = useState('');

  const applyUpdatedBooks = useCallback((nextBooks: Book[]) => {
    setBooks((prevBooks) => {
      setActiveBookId((prevActive) => {
        if (!prevActive) return nextBooks[0]?.id ?? null;
        if (nextBooks.some((b) => b.id === prevActive)) return prevActive;
        const prevBook = prevBooks.find((b) => b.id === prevActive);
        const bySlug = nextBooks.find(
          (b) =>
            (b.slug && b.slug === prevActive) ||
            (prevBook?.slug && b.slug === prevBook.slug) ||
            (prevBook?.title && b.title === prevBook.title && b.author === prevBook.author)
        );
        return bySlug ? bySlug.id : (nextBooks[0]?.id ?? null);
      });
      return nextBooks;
    });
  }, []);

  const refreshAllData = useCallback(() => {
    const nextBooks = bookService.listBooks();
    applyUpdatedBooks(nextBooks);
    setProgressMap(bookService.getAllProgress());
    setBookmarks(bookService.getBookmarks());
    setSettings(settingsService.getSettings());
    setLanguages(translationService.getLanguages(false));
    void bookService.hydrateDefaultBooks().then((hydrated) => {
      applyUpdatedBooks(hydrated);
    });
  }, [applyUpdatedBooks]);

  // Restore Supabase Auth session on mount, hydrate bundled EPUBs, and subscribe to auth changes
  useEffect(() => {
    let active = true;

    void bookService.hydrateDefaultBooks().then((hydrated) => {
      if (active) applyUpdatedBooks(hydrated);
    });

    const hydrateSession = async () => {
      const restored = await authService.restoreSession();
      if (!active) return;
      setSession(restored);
      refreshAllData();
    };

    void hydrateSession();

    if (!supabase) return () => {
      active = false;
    };

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        if (!active) return;
        setSession(null);
        refreshAllData();
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void hydrateSession();
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [refreshAllData, applyUpdatedBooks]);

  // Flush queued offline progress, bookmarks, and settings when connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      void flushPendingSyncToSupabase().then((syncedCount) => {
        if (syncedCount > 0) {
          refreshAllData();
        }
      });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [refreshAllData]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(getRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const visibleBooks = useMemo(
    () => books.filter(isBookVisibleInLibrary),
    [books]
  );

  const navigateTo = (next: AppRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
    const targetPath = getPathForRoute(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const titles: Record<AppRoute, string> = {
      home: 'VoxLingua – Universal Ebook Audio Reader & Translator',
      library: 'Library | VoxLingua',
      reader: 'Reader & Audio Studio | VoxLingua',
      bible: 'Public-Domain Bible (KJV & WEB) | VoxLingua',
      translate: 'Translator (100+ Languages) | VoxLingua',
      settings: 'Settings & API Keys | VoxLingua',
      admin: 'Admin Dashboard | VoxLingua',
    };
    document.title = titles[route];
  }, [route]);

  const handleOpenBook = (bookId: string) => {
    setActiveBookId(bookId);
    navigateTo('reader');
    void bookService.hydrateBook(bookId).then((hydrated) => {
      applyUpdatedBooks(hydrated);
    });
  };

  const handleUploadFile = async (file: File) => {
    const created = await bookService.importBookFile(file);
    setBooks(bookService.listBooks());
    setActiveBookId(created.id);
    return created;
  };

  const handleDeleteBook = async (bookId: string) => {
    const remaining = await bookService.deleteBook(bookId);
    setBooks(remaining);
    setBookmarks(bookService.getBookmarks());
    if (activeBookId === bookId) {
      setActiveBookId(remaining[0]?.id ?? null);
    }
  };

  const handleToggleFeatured = async (bookId: string) => {
    const updated = await bookService.toggleFeatured(bookId);
    setBooks(updated);
  };

  const handleSaveProgress = (progress: ReadingProgress) => {
    bookService.saveProgress(progress);
    setProgressMap((prev) => ({ ...prev, [progress.bookId]: progress }));
  };

  const handleAddBookmark = (bm: Omit<Bookmark, 'id' | 'createdAt'>) => {
    setBookmarks(bookService.addBookmark(bm));
  };

  const handleRemoveBookmark = (id: string) => {
    setBookmarks(bookService.removeBookmark(id));
  };

  const handleUpdateSettings = (next: AppSettings) => {
    settingsService.saveSettings(next);
    setSettings(next);
  };

  const handleQuickTranslate = (text: string) => {
    setTranslatePrefill(text);
    navigateTo('translate');
  };

  const handleAuthenticated = (nextSession: AuthSessionInfo) => {
    setSession(nextSession);
    setAuthModalOpen(false);
    refreshAllData();
  };

  const dismissInstallBanner = () => {
    setInstallBannerDismissed(true);
    try {
      sessionStorage.setItem('voxlingua_install_banner_dismissed', '1');
    } catch {
      // Ignore storage errors
    }
  };

  const handleSignOut = async () => {
    await authService.signOut();
    setSession(null);
    refreshAllData();
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Top Navigation with Signature Straight Orange Bottom Demarcation Line */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b-2 border-orange-500">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand Horizontal Lockup */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg shrink-0"
            aria-label="VoxLingua Home"
          >
            <BrandMark variant="header" size="sm" className="!h-6 sm:!h-9" />
          </button>

          {/* Zone 2: Concise Single-Line Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700"
          >
            {NAV_ITEMS.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'border-blue-700 text-blue-800 font-semibold'
                      : 'border-transparent hover:text-blue-700 hover:border-purple-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Account + Install + Primary Action + Mobile Drawer Button */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {session ? (
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                title={`Signed in as ${session.email}`}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="max-w-[110px] truncate">{session.email}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-700 whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}

            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={() => navigateTo('reader')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-700 to-purple-700 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-white hover:from-blue-800 hover:to-purple-800 transition-all whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden min-[420px]:inline">Open Reader</span>
              <span className="min-[420px]:hidden" aria-hidden="true">Reader</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-slate-50"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1"
          >
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`block w-full text-left rounded-lg px-3 py-2 text-sm font-medium ${
                  route === item.id
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-slate-100">
              {session ? (
                <div className="flex items-center justify-between px-3 py-2 text-xs text-slate-600">
                  <span className="truncate font-medium text-slate-900">{session.email}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="font-semibold text-orange-600"
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalOpen(true);
                  }}
                  className="w-full rounded-lg bg-blue-50 px-3 py-2 text-left text-sm font-semibold text-blue-800"
                >
                  Sign In / Create Account
                </button>
              )}
              <div className="pt-2">
                <PWAInstallButton variant="full" />
              </div>
            </div>
          </nav>
        )}
      </header>

      {!installBannerDismissed && (
        <PWAInstallButton variant="banner" onDismissBanner={dismissInstallBanner} />
      )}

      {/* Main Content */}
      <main className="flex-1">
        {route === 'home' && (
          <HomeView
            books={visibleBooks}
            progressMap={progressMap}
            onNavigate={navigateTo}
            onOpenBook={handleOpenBook}
            onQuickTranslate={handleQuickTranslate}
          />
        )}

        {route !== 'home' && (
          <>
            {route === 'library' && (
              <LibraryView
                books={visibleBooks}
                progressMap={progressMap}
                isCloudSynced={isCloudSyncActive()}
                onUploadFile={handleUploadFile}
                onOpenBook={handleOpenBook}
                onDeleteBook={handleDeleteBook}
                onOpenAuth={() => setAuthModalOpen(true)}
              />
            )}

            {route === 'reader' && (
              <ReaderView
                books={visibleBooks}
                activeBookId={activeBookId}
                progressMap={progressMap}
                bookmarks={bookmarks}
                settings={settings}
                languages={languages}
                onSelectBook={(id) => setActiveBookId(id)}
                onSaveProgress={handleSaveProgress}
                onAddBookmark={handleAddBookmark}
                onRemoveBookmark={handleRemoveBookmark}
                onUpdateSettings={handleUpdateSettings}
                onGoToTranslate={handleQuickTranslate}
                onGoToSettings={() => navigateTo('settings')}
              />
            )}

            {route === 'translate' && (
              <TranslateView
                initialText={translatePrefill}
                books={visibleBooks}
                languages={languages}
                settings={settings}
                onGoToSettings={() => navigateTo('settings')}
              />
            )}

            {route === 'bible' && (
              <BibleView
                settings={settings}
                languages={languages}
                onUpdateSettings={handleUpdateSettings}
                onGoToTranslate={handleQuickTranslate}
                onGoToSettings={() => navigateTo('settings')}
              />
            )}

            {route === 'settings' && (
              <SettingsView
                settings={settings}
                languages={languages}
                session={session}
                onSaveSettings={handleUpdateSettings}
                onDataChanged={refreshAllData}
                onOpenAuth={() => setAuthModalOpen(true)}
                onSignOut={handleSignOut}
              />
            )}

            {route === 'admin' && (
              <AdminView
                books={books}
                session={session}
                onAuthenticated={handleAuthenticated}
                onSignOut={handleSignOut}
                onToggleFeatured={handleToggleFeatured}
                onDeleteBook={handleDeleteBook}
                onBooksUpdated={refreshAllData}
                onLanguagesChanged={() =>
                  setLanguages(translationService.getLanguages(false))
                }
                onGoHome={() => navigateTo('home')}
              />
            )}
          </>
        )}
      </main>

      {/* Sign In / Sign Up Modal */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Account authentication"
        >
          <div className="w-full max-w-md my-auto">
            <AuthPanel
              onAuthenticated={handleAuthenticated}
              onCancel={() => setAuthModalOpen(false)}
            />
          </div>
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
