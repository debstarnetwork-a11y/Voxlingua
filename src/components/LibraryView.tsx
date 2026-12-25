import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileText,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBookChapterCount, isBookVisibleInLibrary } from '../data/sampleBooks';
import { Book, ReadingProgress } from '../types';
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

type FilterMode = 'all' | 'uploaded' | 'builtin' | 'in_progress';
type SortMode = 'recent' | 'title' | 'progress';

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
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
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

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = books.filter((b) => {
      if (!isBookVisibleInLibrary(b)) return false;
      const matchesSearch =
        !q ||
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (filterMode === 'uploaded') return !b.isPublicDomain;
      if (filterMode === 'builtin') return Boolean(b.isPublicDomain);
      if (filterMode === 'in_progress') {
        const p = progressMap[b.id]?.overallPercent ?? 0;
        return p > 0 && p < 100;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      if (sortMode === 'progress') {
        const pa = progressMap[a.id]?.overallPercent ?? 0;
        const pb = progressMap[b.id]?.overallPercent ?? 0;
        return pb - pa;
      }
      // Default view: user uploads first (newest first), then active public-domain books by sortOrder
      if (!a.isPublicDomain && b.isPublicDomain) return -1;
      if (a.isPublicDomain && !b.isPublicDomain) return 1;
      if (a.isPublicDomain && b.isPublicDomain) {
        return (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [books, progressMap, searchQuery, filterMode, sortMode]);

  return (
    <div className="animate-page-enter mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Your Library
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isCloudSynced
              ? 'Cloud Sync Active — EPUB, PDF, and TXT uploads are saved on this device/browser (IndexedDB) for offline playback, with metadata & progress synced to your private Supabase library. '
              : 'Local Device Storage — Uploaded books and parsed chapters are stored on this device/browser (IndexedDB) for offline reading & playback. '}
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
          <p className="mt-1 text-xs text-orange-700">
            Notice: Uploaded files live on this device/browser — clearing browser site data removes local uploads. Use the trash button on any uploaded book to delete it.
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

      {/* Drop Zone */}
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
        className={`mb-6 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-orange-500 bg-orange-50/50'
            : 'border-slate-300 bg-slate-50/60 hover:border-blue-400'
        }`}
      >
        <FileText className="mx-auto h-7 w-7 text-blue-700" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold text-slate-900">
          Drop an EPUB, PDF, or TXT file here, or{' '}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-orange-600 underline underline-offset-4 hover:text-orange-700"
          >
            browse your device
          </button>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Max file size 50 MB · DRM-free files only · Saved on this device (IndexedDB) for offline playback; clearing browser data removes local uploads
        </p>
      </div>

      {/* Feedback alerts */}
      {uploadError && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-orange-300 bg-orange-50 p-4 text-sm text-slate-900"
        >
          <AlertCircle className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-semibold">Upload failed</p>
            <p className="text-slate-700 mt-0.5">{uploadError}</p>
          </div>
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
          className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950"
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

      {/* Search, Filter & Sort Toolbar */}
      <div className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, author, or description..."
            aria-label="Search library books"
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'uploaded', label: 'Uploaded' },
                { id: 'builtin', label: 'Public Domain' },
                { id: 'in_progress', label: 'In Progress' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-white text-blue-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort books"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="recent">Sort: Recently Added</option>
            <option value="title">Sort: Title (A–Z)</option>
            <option value="progress">Sort: Most Progress</option>
          </select>
        </div>
      </div>

      {/* Book Grid */}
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
              setFilterMode('all');
            }}
            className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredBooks.map((book) => {
            const prog = progressMap[book.id];
            const pct = prog ? Math.round(prog.overallPercent) : 0;

            return (
              <article
                key={book.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-400"
              >
                <div>
                  <div className="flex items-start gap-4">
                    <BookCover book={book} size="md" />

                    <div className="min-w-0 flex-1">
                      <h2 className="text-base font-bold text-slate-900 line-clamp-2">
                        {book.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600 truncate">
                        {book.author}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>{formatBookChapterCount(book)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase">{book.isPublicDomain ? 'Public Domain' : book.format}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular font-semibold text-blue-700">{pct}%</span>
                      </div>
                    </div>
                  </div>

                  {book.creditLine && (
                    <p className="mt-3 text-xs font-medium text-blue-800 line-clamp-2">
                      {book.creditLine}
                    </p>
                  )}

                  <p className="mt-2.5 text-sm text-slate-600 line-clamp-2">
                    {book.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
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
          })}
        </div>
      )}
    </div>
  );
};
