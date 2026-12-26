import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileText,
  Layers,
  Loader2,
  Play,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatBookChapterCount,
  getBookCategories,
  isBookVisibleInLibrary,
} from '../data/sampleBooks';
import { Book, LIBRARY_CATEGORIES, ReadingProgress } from '../types';
import { BookCover } from './BookCover';

interface LibraryViewProps {
  books: Book[];
  progressMap: Record<string, ReadingProgress>;
  isCloudSynced: boolean;
  onUploadFile: (file: File) => Promise<Book>;
  onOpenBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => Promise<void>;
  onOpenAuth: () => void;
}

type SortMode = 'catalogue' | 'title' | 'author' | 'recent' | 'progress';

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  progressMap,
  isCloudSynced,
  onUploadFile,
  onOpenBook,
  onDeleteBook,
  onOpenAuth,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('catalogue');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setUploadError(null);
    setUploadSuccess(null);
    setIsParsing(true);

    try {
      const created = await onUploadFile(file);
      setUploadSuccess(
        `Added "${created.title}" (${created.chapters.length} ${
          created.chapters.length === 1 ? 'chapter' : 'chapters'
        }).`
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to parse the selected book file.'
      );
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const visibleBooks = useMemo(
    () => books.filter(isBookVisibleInLibrary),
    [books]
  );

  // Only show categories that currently contain at least one active book
  const activeCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of visibleBooks) {
      for (const cat of getBookCategories(b)) {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      }
    }
    const ordered: Array<{ name: string; count: number }> = [];
    for (const cat of LIBRARY_CATEGORIES) {
      const c = counts.get(cat);
      if (c && c > 0) ordered.push({ name: cat, count: c });
    }
    for (const [cat, c] of counts.entries()) {
      if (!ordered.some((o) => o.name === cat) && c > 0) {
        ordered.push({ name: cat, count: c });
      }
    }
    return ordered;
  }, [visibleBooks]);

  // Continue Reading row (books with active progress > 0, sorted by most recently updated)
  const continueReadingBooks = useMemo(() => {
    return visibleBooks
      .filter((b) => {
        const p = progressMap[b.id];
        return p && p.overallPercent > 0;
      })
      .sort((a, b) => {
        const ta = new Date(progressMap[a.id]?.updatedAt || 0).getTime();
        const tb = new Date(progressMap[b.id]?.updatedAt || 0).getTime();
        return tb - ta;
      })
      .slice(0, 6);
  }, [visibleBooks, progressMap]);

  const sortBooksList = (list: Book[]): Book[] => {
    return [...list].sort((a, b) => {
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      if (sortMode === 'author') return a.author.localeCompare(b.author);
      if (sortMode === 'progress') {
        const pa = progressMap[a.id]?.overallPercent ?? 0;
        const pb = progressMap[b.id]?.overallPercent ?? 0;
        return pb - pa;
      }
      if (sortMode === 'recent') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      // Catalogue order: uploads newest first, then public-domain defaults by sortOrder
      if (!a.isPublicDomain && b.isPublicDomain) return -1;
      if (a.isPublicDomain && !b.isPublicDomain) return 1;
      if (a.isPublicDomain && b.isPublicDomain) {
        return (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  };

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = visibleBooks.filter((b) => {
      const cats = getBookCategories(b);
      if (selectedCategory !== 'all' && !cats.includes(selectedCategory)) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        (b.translator || '').toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        cats.some((c) => c.toLowerCase().includes(q)) ||
        (b.searchableWorks || []).some((w) => w.toLowerCase().includes(q)) ||
        b.chapters.some((c) => c.title.toLowerCase().includes(q))
      );
    });
    const sorted = sortBooksList(list);
    if (q && sortMode === 'catalogue') {
      const score = (b: Book): number => {
        const titleLower = b.title.toLowerCase();
        if (titleLower === q) return 0;
        if (titleLower.startsWith(q)) return 1;
        if (titleLower.includes(q)) return 2;
        if (b.author.toLowerCase().includes(q)) return 3;
        if ((b.searchableWorks || []).some((w) => w.toLowerCase().includes(q))) return 4;
        if (b.description.toLowerCase().includes(q) || getBookCategories(b).some((c) => c.toLowerCase().includes(q))) return 5;
        return 6;
      };
      return [...sorted].sort((a, b) => score(a) - score(b));
    }
    return sorted;
  }, [visibleBooks, progressMap, searchQuery, selectedCategory, sortMode]);

  const showCategoryShelves =
    selectedCategory === 'all' &&
    searchQuery.trim() === '' &&
    sortMode === 'catalogue';

  const shelves = useMemo(() => {
    if (!showCategoryShelves) return [];
    return activeCategories
      .map(({ name }) => ({
        name,
        books: sortBooksList(
          visibleBooks.filter((b) => getBookCategories(b).includes(name))
        ),
      }))
      .filter((s) => s.books.length > 0);
  }, [showCategoryShelves, activeCategories, visibleBooks, sortMode]);

  const renderBookCard = (book: Book, keyPrefix = 'grid') => {
    const prog = progressMap[book.id];
    const pct = prog ? Math.round(prog.overallPercent) : 0;
    const cats = getBookCategories(book);
    const trimmedQ = searchQuery.trim().toLowerCase();
    const matchedWork =
      trimmedQ.length >= 2
        ? (book.searchableWorks || []).find((w) => w.toLowerCase().includes(trimmedQ)) ||
          book.chapters.find((c) => c.title.toLowerCase().includes(trimmedQ))?.title
        : undefined;

    return (
      <article
        key={`${keyPrefix}-${book.id}`}
        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-5 transition-colors hover:border-blue-400"
      >
        <div>
          <div className="flex items-start gap-4">
            <BookCover book={book} size="md" />

            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-slate-900 line-clamp-2">
                {book.title}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 truncate">{book.author}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="font-medium text-slate-700">
                  {formatBookChapterCount(book)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="uppercase text-[11px]">
                  {book.isPublicDomain ? 'Public Domain' : book.format}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular font-semibold text-blue-700">
                  {pct}%
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-1">
                {cats.slice(0, 3).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                      cat === 'JAMB Literature' || cat === 'Writing & Creativity'
                        ? 'bg-orange-100 text-orange-800 hover:bg-orange-200'
                        : cat === 'My Uploads' || cat === 'Ancient & Classic Philosophers'
                        ? 'bg-purple-100 text-purple-800 hover:bg-purple-200'
                        : 'bg-blue-50 text-blue-800 hover:bg-blue-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              {matchedWork && (
                <p className="mt-1.5 inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                  Includes: {matchedWork}
                </p>
              )}
            </div>
          </div>

          {book.creditLine && (
            <p className="mt-3 text-[11px] font-medium text-blue-800 line-clamp-2">
              {book.creditLine}
            </p>
          )}

          <p className="mt-2 text-sm text-slate-600 line-clamp-2">
            {book.description}
          </p>
        </div>

        <div className="mt-4 pt-3.5 border-t border-slate-100 space-y-2.5">
          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-orange-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onOpenBook(book.id)}
              className="flex-1 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-700 transition-colors"
            >
              {pct > 0 ? 'Resume Reading & Audio' : 'Open Reader'}
            </button>

            {book.isPublicDomain ? null : confirmDeleteId === book.id ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    void onDeleteBook(book.id).catch((err) =>
                      setUploadError(
                        err instanceof Error ? err.message : 'Unable to delete book.'
                      )
                    );
                  }}
                  className="rounded-lg bg-orange-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-orange-700"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="rounded-lg border border-slate-300 px-2 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(book.id)}
                aria-label={`Delete ${book.title}`}
                className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-orange-300 hover:text-orange-600 transition-colors"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="animate-page-enter mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {/* Header + Compact Upload Action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Digital Library Catalogue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {visibleBooks.length} books ready offline ·{' '}
            {isCloudSynced
              ? 'Cloud Sync Active — personal uploads stored in IndexedDB & synced to your private Supabase library.'
              : 'Personal uploads stay in this device/browser (IndexedDB). '}
            {!isCloudSynced && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="font-semibold text-blue-700 underline underline-offset-2 hover:text-purple-700"
              >
                Sign in for cloud sync
              </button>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isParsing}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 px-5 py-2.5 text-sm font-semibold text-white hover:from-blue-800 hover:to-purple-800 disabled:opacity-60 transition-all whitespace-nowrap shrink-0"
        >
          {isParsing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Parsing Book...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload EPUB, PDF or TXT
            </>
          )}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".epub,.pdf,.txt,application/epub+zip,application/pdf,text/plain"
          className="sr-only"
          aria-label="Upload ebook file"
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>

      {/* Feedback alerts */}
      {uploadError && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-orange-300 bg-orange-50 p-4 text-sm text-slate-900"
        >
          <AlertCircle className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1">{uploadError}</div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {uploadSuccess && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950"
        >
          <span>{uploadSuccess}</span>
          <button
            type="button"
            onClick={() => setUploadSuccess(null)}
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Sort Controls */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-lg">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, author, poem, philosopher, or category..."
            aria-label="Search library books"
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          aria-label="Sort books"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="catalogue">Sort: Catalogue Shelves</option>
          <option value="title">Sort: Title (A–Z)</option>
          <option value="author">Sort: Author (A–Z)</option>
          <option value="recent">Sort: Recently Added</option>
          <option value="progress">Sort: Most Progress</option>
        </select>
      </div>

      {/* Category Filter Pills (empty categories automatically hidden) */}
      <div
        role="tablist"
        aria-label="Filter library by category"
        className="mb-7 flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            selectedCategory === 'all'
              ? 'bg-blue-700 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          All Categories ({visibleBooks.length})
        </button>
        {activeCategories.map((cat) => (
          <button
            key={cat.name}
            type="button"
            onClick={() => setSelectedCategory(cat.name)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedCategory === cat.name
                ? cat.name === 'JAMB Literature'
                  ? 'bg-orange-600 text-white'
                  : 'bg-purple-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {cat.name} ({cat.count})
          </button>
        ))}
      </div>

      {/* Continue Reading Shelf */}
      {continueReadingBooks.length > 0 &&
        selectedCategory === 'all' &&
        searchQuery.trim() === '' && (
          <section className="mb-8 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50/70 via-white to-orange-50/50 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-base font-bold text-slate-900">
                Continue Reading
              </h2>
              <span className="text-xs text-slate-500">
                Saved position synced locally &amp; online
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {continueReadingBooks.map((book) => {
                const prog = progressMap[book.id];
                const pct = Math.round(prog.overallPercent);
                return (
                  <div
                    key={`continue-${book.id}`}
                    className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5"
                  >
                    <BookCover book={book} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {book.title}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Chapter {(prog.chapterIndex ?? 0) + 1} · {pct}% read
                      </p>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-600 to-orange-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenBook(book.id)}
                        className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 transition-colors"
                      >
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        Resume
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

      {/* Main Catalogue View: Curated Category Shelves OR Filtered Grid */}
      {filteredBooks.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">No matching books found</h2>
          <p className="mt-1 text-sm text-slate-600">
            Try clearing your search filter or upload an EPUB, PDF, or TXT file from your device.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('all');
            }}
            className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Reset Filters
          </button>
        </div>
      ) : showCategoryShelves ? (
        <div className="space-y-9">
          {shelves.map((shelf) => (
            <section key={shelf.name} aria-label={`${shelf.name} shelf`}>
              <div className="flex items-center justify-between gap-3 mb-3.5 pb-2 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <Layers
                    className={`h-4 w-4 ${
                      shelf.name === 'JAMB Literature'
                        ? 'text-orange-600'
                        : 'text-blue-700'
                    }`}
                    aria-hidden="true"
                  />
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                    {shelf.name}
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                    {shelf.books.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCategory(shelf.name)}
                  className="text-xs font-semibold text-blue-700 hover:text-purple-700 whitespace-nowrap"
                >
                  Filter shelf
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {shelf.books.map((book) => renderBookCard(book, shelf.name))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {selectedCategory !== 'all' && (
            <div className="flex items-center justify-between gap-2 text-sm text-slate-700">
              <span>
                Showing <strong>{filteredBooks.length}</strong>{' '}
                {filteredBooks.length === 1 ? 'book' : 'books'} in{' '}
                <strong>{selectedCategory}</strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Show all shelves
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredBooks.map((book) => renderBookCard(book, 'filtered'))}
          </div>
        </div>
      )}

      {/* Upload Drop Zone (compact bottom placement keeps catalogue immediately visible above the fold) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`mt-10 rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
          isDragging
            ? 'border-orange-500 bg-orange-50/50'
            : 'border-slate-300 bg-slate-50/60 hover:border-blue-400'
        }`}
      >
        <FileText className="mx-auto h-6 w-6 text-blue-700" aria-hidden="true" />
        <p className="mt-1.5 text-sm font-semibold text-slate-900">
          Add your own DRM-free EPUB, PDF, or TXT —{' '}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-orange-600 underline underline-offset-4 hover:text-orange-700"
          >
            browse your device
          </button>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Max 50 MB · Saved in browser IndexedDB for offline reading &amp; listening (clearing browser site data removes local uploads)
        </p>
      </div>
    </div>
  );
};
