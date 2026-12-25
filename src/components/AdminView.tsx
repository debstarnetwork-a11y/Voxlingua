import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Database,
  Edit3,
  Eye,
  EyeOff,
  Globe2,
  Loader2,
  LogOut,
  Plus,
  Shield,
  ShieldAlert,
  Star,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { BIBLE_VERSIONS } from '../data/bibleData';
import { formatBookChapterCount } from '../data/sampleBooks';
import { adminService, translationService } from '../services/voxService';
import { AuthSessionInfo, Book, LanguageOption, UserProfile } from '../types';
import { AuthPanel } from './AuthPanel';
import { BookCover } from './BookCover';
import { BrandMark } from './BrandMark';

interface AdminViewProps {
  books: Book[];
  session: AuthSessionInfo | null;
  onAuthenticated: (session: AuthSessionInfo) => void;
  onSignOut: () => Promise<void>;
  onToggleFeatured: (bookId: string) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
  onBooksUpdated: () => void;
  onLanguagesChanged: () => void;
  onGoHome: () => void;
}

type AdminTab = 'books' | 'bible' | 'languages' | 'users' | 'supabase';

export const AdminView: React.FC<AdminViewProps> = ({
  books,
  session,
  onAuthenticated,
  onSignOut,
  onToggleFeatured,
  onDeleteBook,
  onBooksUpdated,
  onLanguagesChanged,
  onGoHome,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('books');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [allLanguages, setAllLanguages] = useState<LanguageOption[]>(() =>
    translationService.getLanguages(true)
  );

  // Add Default Book state
  const [showAddDefaultForm, setShowAddDefaultForm] = useState(false);
  const [newEpubFile, setNewEpubFile] = useState<File | null>(null);
  const [newCoverFile, setNewCoverFile] = useState<File | null>(null);
  const [previewInfo, setPreviewInfo] = useState<{
    chapterCount: number;
    fileSizeBytes: number;
  } | null>(null);
  const [isParsingPreview, setIsParsingPreview] = useState(false);
  const [isPublishingDefault, setIsPublishingDefault] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [newTranslator, setNewTranslator] = useState('');
  const [newCreditLine, setNewCreditLine] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCoverVariant, setNewCoverVariant] = useState<Book['coverVariant']>('blue');
  const [newFeatured, setNewFeatured] = useState(true);
  const [newActive, setNewActive] = useState(true);

  // Inline Edit Default Book state
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthor, setEditAuthor] = useState('');
  const [editTranslator, setEditTranslator] = useState('');
  const [editCreditLine, setEditCreditLine] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editFeatured, setEditFeatured] = useState(true);
  const [editActive, setEditActive] = useState(true);
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null);
  const [editEpubFile, setEditEpubFile] = useState<File | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmDeleteDefaultId, setConfirmDeleteDefaultId] = useState<string | null>(null);
  const [busyBookId, setBusyBookId] = useState<string | null>(null);

  const isAdmin = session?.profile?.role === 'admin';
  const metrics = adminService.getUsageMetrics();

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setUsersLoading(true);
    setUsersError(null);
    try {
      const list = await adminService.fetchUsers();
      setUsers(list);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Unable to load profiles from Supabase.'
      );
    } finally {
      setUsersLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      void loadUsers();
      setAllLanguages(translationService.getLanguages(true));
    }
  }, [isAdmin, loadUsers]);

  // 1. Unauthenticated or unconfigured -> show light Supabase Auth login card
  if (!session) {
    return (
      <div className="animate-page-enter mx-auto max-w-md px-4 py-12">
        <AuthPanel
          title="VoxLingua Admin Console"
          subtitle="Sign in with a Supabase Auth account that holds the 'admin' role in public.profiles."
          onAuthenticated={onAuthenticated}
          onCancel={onGoHome}
        />
      </div>
    );
  }

  // 2. Signed in as non-admin member -> strict access denied
  if (!isAdmin) {
    return (
      <div className="animate-page-enter mx-auto max-w-lg px-4 py-12">
        <div className="rounded-xl border border-orange-300 bg-white p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <BrandMark variant="admin-light" size="sm" />
            <span className="inline-flex items-center gap-1 rounded-md bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-800">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Access Denied
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">
              Administrator Role Required
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              You are signed in as{' '}
              <strong className="text-slate-900">{session.email}</strong> with role{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono text-slate-800">
                {session.profile?.role ?? 'member'}
              </code>
              . Only accounts with{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono text-slate-800">
                profiles.role = &apos;admin&apos;
              </code>{' '}
              can access the Admin Dashboard.
            </p>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-950 space-y-1.5">
            <p className="font-semibold">First-time owner admin promotion (Supabase SQL Editor):</p>
            <pre className="overflow-x-auto rounded bg-white p-2 font-mono text-[11px] text-slate-800 border border-blue-100">
{`update public.profiles
set role = 'admin'
where email = '${session.email || 'you@example.com'}';`}
            </pre>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onGoHome}
              className="rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Return to Home
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-orange-400 hover:text-orange-600"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Verified Admin Session
  const handleToggleRole = async (user: UserProfile) => {
    setActionError(null);
    if (user.id === session.userId && user.role === 'admin') {
      setActionError('You cannot remove your own admin role while signed in.');
      return;
    }
    const nextRole = user.role === 'admin' ? 'member' : 'admin';
    try {
      const updated = await adminService.setUserRole(user.id, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update user role.'
      );
    }
  };

  return (
    <div className="animate-page-enter mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="space-y-1.5">
          <BrandMark variant="admin-light" size="sm" />
          <p className="text-xs font-semibold text-orange-600">
            Authenticated Admin · {session.email} · Role: {session.profile?.role}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Admin Management Dashboard
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-orange-400 hover:text-orange-600"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-orange-300 bg-orange-50 p-4 text-xs text-slate-900"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-orange-600 shrink-0" />
            {actionError}
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="font-semibold text-slate-600 hover:text-slate-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0" />
            {actionSuccess}
          </span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="font-semibold text-blue-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Usage Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Accessible Books', value: metrics.totalBooks },
          { label: 'Total Chapters', value: metrics.totalChapters },
          { label: 'Your Bookmarks', value: metrics.totalBookmarks },
          { label: 'Your Translations', value: metrics.totalTranslations },
          { label: 'Audio Minutes', value: metrics.estimatedListeningMinutes },
          { label: 'Active Languages', value: metrics.activeLanguagesCount },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <p className="text-xs text-slate-500">{stat.label}</p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-slate-900">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 self-start w-fit">
        {(
          [
            { id: 'books', label: 'Books & Featured', icon: BookOpen },
            { id: 'bible', label: 'Bible Versions', icon: Shield },
            { id: 'languages', label: 'Languages', icon: Globe2 },
            { id: 'users', label: 'Users & Roles', icon: Users },
            { id: 'supabase', label: 'Supabase Status', icon: Database },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-blue-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'books' && (() => {
        const defaultCatalogue = books
          .filter((b) => b.isPublicDomain)
          .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
        const personalBooks = books.filter((b) => !b.isPublicDomain);

        const handleSelectNewEpub = async (file: File | null) => {
          setActionError(null);
          setActionSuccess(null);
          setNewEpubFile(file);
          setPreviewInfo(null);
          if (!file) return;
          setIsParsingPreview(true);
          try {
            const parsed = await adminService.parseDefaultEpubPreview(file);
            setPreviewInfo({
              chapterCount: parsed.chapterCount,
              fileSizeBytes: parsed.fileSizeBytes,
            });
            if (!newTitle.trim()) setNewTitle(parsed.title);
            if (!newAuthor.trim()) setNewAuthor(parsed.author);
            if (!newDescription.trim()) setNewDescription(parsed.description);
          } catch (err) {
            setNewEpubFile(null);
            setActionError(
              err instanceof Error ? err.message : 'Unable to parse EPUB preview.'
            );
          } finally {
            setIsParsingPreview(false);
          }
        };

        const handlePublishDefaultBook = async (e: React.FormEvent) => {
          e.preventDefault();
          if (!newEpubFile || !previewInfo) {
            setActionError('Select and parse an EPUB file first.');
            return;
          }
          setActionError(null);
          setActionSuccess(null);
          setIsPublishingDefault(true);
          try {
            const created = await adminService.createDefaultBook({
              epubFile: newEpubFile,
              coverFile: newCoverFile,
              title: newTitle,
              author: newAuthor,
              translator: newTranslator,
              creditLine: newCreditLine,
              description: newDescription,
              coverVariant: newCoverVariant,
              featured: newFeatured,
              active: newActive,
            });
            onBooksUpdated();
            setActionSuccess(
              `Published "${created.title}" (${created.chapterCount ?? created.chapters.length} chapters) to shared catalogue.`
            );
            setShowAddDefaultForm(false);
            setNewEpubFile(null);
            setNewCoverFile(null);
            setPreviewInfo(null);
            setNewTitle('');
            setNewAuthor('');
            setNewTranslator('');
            setNewCreditLine('');
            setNewDescription('');
          } catch (err) {
            setActionError(
              err instanceof Error ? err.message : 'Failed to publish default book.'
            );
          } finally {
            setIsPublishingDefault(false);
          }
        };

        const startEditingDefault = (book: Book) => {
          setEditingBookId(book.id);
          setEditTitle(book.title);
          setEditAuthor(book.author);
          setEditTranslator(book.translator || '');
          setEditCreditLine(book.creditLine || '');
          setEditDescription(book.description || '');
          setEditFeatured(book.featured);
          setEditActive(book.active !== false);
          setEditCoverFile(null);
          setEditEpubFile(null);
        };

        const handleSaveDefaultEdit = async (e: React.FormEvent) => {
          e.preventDefault();
          if (!editingBookId) return;
          setActionError(null);
          setActionSuccess(null);
          setIsSavingEdit(true);
          try {
            await adminService.updateDefaultBook(editingBookId, {
              title: editTitle,
              author: editAuthor,
              translator: editTranslator,
              creditLine: editCreditLine,
              description: editDescription,
              featured: editFeatured,
              active: editActive,
              coverFile: editCoverFile,
              epubFile: editEpubFile,
            });
            onBooksUpdated();
            setEditingBookId(null);
            setActionSuccess('Updated default book catalogue details.');
          } catch (err) {
            setActionError(
              err instanceof Error ? err.message : 'Failed to update default book.'
            );
          } finally {
            setIsSavingEdit(false);
          }
        };

        return (
          <div className="space-y-6">
            {/* Shared Default Catalogue Header + Add Default Book Trigger */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Public-Domain Default Books Catalogue
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Stored once in shared Supabase Storage (<code className="font-mono">default-books</code>) and precached offline for all readers. Deactivating hides a book from Library without deleting user reading progress.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddDefaultForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 px-4 py-2.5 text-xs font-semibold text-white hover:from-blue-800 hover:to-purple-800"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {showAddDefaultForm ? 'Close Form' : 'Add Default Book'}
                </button>
              </div>

              {/* Add Default Book Form */}
              {showAddDefaultForm && (
                <form
                  onSubmit={(e) => void handlePublishDefaultBook(e)}
                  className="rounded-xl border border-blue-200 bg-blue-50/40 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Publish New Shared Default Book (EPUB + Cover)
                    </h3>
                    {isParsingPreview && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Parsing EPUB chapters...
                      </span>
                    )}
                    {previewInfo && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Parsed {previewInfo.chapterCount}{' '}
                        {previewInfo.chapterCount === 1 ? 'chapter' : 'chapters'} — ready to confirm
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <label className="block space-y-1 text-xs font-semibold text-slate-700">
                      <span>EPUB File * (.epub)</span>
                      <input
                        type="file"
                        accept=".epub,application/epub+zip"
                        required
                        onChange={(e) =>
                          void handleSelectNewEpub(e.target.files?.[0] || null)
                        }
                        className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-700">
                      <span>Cover Image (optional PNG/JPG/WebP)</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => setNewCoverFile(e.target.files?.[0] || null)}
                        className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-700">
                      <span>Title *</span>
                      <input
                        type="text"
                        required
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="e.g., Confessions"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-700">
                      <span>Author *</span>
                      <input
                        type="text"
                        required
                        value={newAuthor}
                        onChange={(e) => setNewAuthor(e.target.value)}
                        placeholder="e.g., Augustine of Hippo"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-700">
                      <span>Translator (if translated)</span>
                      <input
                        type="text"
                        value={newTranslator}
                        onChange={(e) => setNewTranslator(e.target.value)}
                        placeholder="e.g., Edward Bouverie Pusey"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-semibold text-slate-700">
                      <span>Public-Domain Credit Line *</span>
                      <input
                        type="text"
                        required
                        value={newCreditLine}
                        onChange={(e) => setNewCreditLine(e.target.value)}
                        placeholder="Translated by ... · Public domain, via Project Gutenberg"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1 text-xs font-semibold text-slate-700">
                    <span>Description</span>
                    <textarea
                      rows={2}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="Brief reader summary..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newFeatured}
                          onChange={(e) => setNewFeatured(e.target.checked)}
                          className="h-4 w-4 accent-blue-700"
                        />
                        Featured on Home
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newActive}
                          onChange={(e) => setNewActive(e.target.checked)}
                          className="h-4 w-4 accent-blue-700"
                        />
                        Active immediately in Library
                      </label>
                      <select
                        aria-label="Fallback cover accent colour"
                        value={newCoverVariant}
                        onChange={(e) =>
                          setNewCoverVariant(e.target.value as Book['coverVariant'])
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        <option value="blue">Blue Accent</option>
                        <option value="purple">Purple Accent</option>
                        <option value="orange">Orange Accent</option>
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={!previewInfo || isPublishingDefault}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
                    >
                      {isPublishingDefault ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Uploading &amp; Publishing...
                        </>
                      ) : (
                        <>
                          <Upload className="h-3.5 w-3.5" />
                          Confirm &amp; Publish ({previewInfo?.chapterCount ?? 0} chapters)
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Catalogue List */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Book</th>
                      <th className="px-4 py-3">Credit &amp; Translator</th>
                      <th className="px-4 py-3 text-right">Chapters</th>
                      <th className="px-4 py-3 text-center">Visibility</th>
                      <th className="px-4 py-3 text-center">Featured</th>
                      <th className="px-4 py-3 text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {defaultCatalogue.map((book, idx) => (
                      <React.Fragment key={book.id}>
                        <tr
                          className={
                            book.active === false
                              ? 'bg-slate-50/80 opacity-75'
                              : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <span className="font-mono-tabular text-xs font-bold text-slate-700 w-5">
                                #{idx + 1}
                              </span>
                              <button
                                type="button"
                                disabled={idx === 0 || busyBookId === book.id}
                                aria-label={`Move ${book.title} up`}
                                onClick={() => {
                                  setBusyBookId(book.id);
                                  void adminService
                                    .reorderDefaultBook(book.id, 'up')
                                    .then(() => onBooksUpdated())
                                    .catch((err) =>
                                      setActionError(
                                        err instanceof Error ? err.message : 'Reorder failed.'
                                      )
                                    )
                                    .finally(() => setBusyBookId(null));
                                }}
                                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  idx === defaultCatalogue.length - 1 || busyBookId === book.id
                                }
                                aria-label={`Move ${book.title} down`}
                                onClick={() => {
                                  setBusyBookId(book.id);
                                  void adminService
                                    .reorderDefaultBook(book.id, 'down')
                                    .then(() => onBooksUpdated())
                                    .catch((err) =>
                                      setActionError(
                                        err instanceof Error ? err.message : 'Reorder failed.'
                                      )
                                    )
                                    .finally(() => setBusyBookId(null));
                                }}
                                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3 min-w-[200px]">
                              <BookCover book={book} size="sm" />
                              <div>
                                <p className="font-semibold text-slate-900">{book.title}</p>
                                <p className="text-xs text-slate-500">{book.author}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                            <p className="font-medium text-slate-800">
                              {book.translator || '—'}
                            </p>
                            <p className="line-clamp-2">{book.creditLine || 'Public domain'}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono-tabular text-xs font-semibold text-slate-800 whitespace-nowrap">
                            {formatBookChapterCount(book)}
                          </td>
                          <td className="px-4 py-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              disabled={busyBookId === book.id}
                              onClick={() => {
                                setActionError(null);
                                setBusyBookId(book.id);
                                void adminService
                                  .toggleDefaultBookActive(book.id)
                                  .then(() => {
                                    onBooksUpdated();
                                    setActionSuccess(
                                      `${book.title} is now ${
                                        book.active === false ? 'active in Library' : 'deactivated (hidden from Library, progress preserved)'
                                      }.`
                                    );
                                  })
                                  .catch((err) =>
                                    setActionError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to update active state.'
                                    )
                                  )
                                  .finally(() => setBusyBookId(null));
                              }}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                                book.active === false
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {book.active === false ? (
                                <>
                                  <EyeOff className="h-3 w-3" /> Hidden
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" /> Active
                                </>
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null);
                                void onToggleFeatured(book.id).catch((err) =>
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Failed to toggle featured.'
                                  )
                                );
                              }}
                              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                                book.featured
                                  ? 'bg-orange-100 text-orange-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <Star className="h-3 w-3" />
                              {book.featured ? 'Featured' : 'Standard'}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  editingBookId === book.id
                                    ? setEditingBookId(null)
                                    : startEditingDefault(book)
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700"
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </button>
                              {confirmDeleteDefaultId === book.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyBookId === book.id}
                                    onClick={() => {
                                      setConfirmDeleteDefaultId(null);
                                      setBusyBookId(book.id);
                                      void adminService
                                        .deleteDefaultBook(book.id)
                                        .then(() => {
                                          onBooksUpdated();
                                          setActionSuccess(`Deleted "${book.title}".`);
                                        })
                                        .catch((err) =>
                                          setActionError(
                                            err instanceof Error
                                              ? err.message
                                              : 'Failed to delete default book.'
                                          )
                                        )
                                        .finally(() => setBusyBookId(null));
                                    }}
                                    className="rounded-md bg-orange-600 px-2 py-1 text-xs font-semibold text-white hover:bg-orange-700"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDefaultId(null)}
                                    className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDefaultId(book.id)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-orange-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {editingBookId === book.id && (
                          <tr className="bg-blue-50/40">
                            <td colSpan={7} className="px-4 py-4">
                              <form
                                onSubmit={(e) => void handleSaveDefaultEdit(e)}
                                className="space-y-3"
                              >
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                  <input
                                    type="text"
                                    required
                                    value={editTitle}
                                    onChange={(e) => setEditTitle(e.target.value)}
                                    placeholder="Title"
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                                  />
                                  <input
                                    type="text"
                                    required
                                    value={editAuthor}
                                    onChange={(e) => setEditAuthor(e.target.value)}
                                    placeholder="Author"
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                                  />
                                  <input
                                    type="text"
                                    value={editTranslator}
                                    onChange={(e) => setEditTranslator(e.target.value)}
                                    placeholder="Translator"
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                                  />
                                  <input
                                    type="text"
                                    value={editCreditLine}
                                    onChange={(e) => setEditCreditLine(e.target.value)}
                                    placeholder="Credit Line"
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                                  />
                                </div>
                                <textarea
                                  rows={2}
                                  value={editDescription}
                                  onChange={(e) => setEditDescription(e.target.value)}
                                  placeholder="Description"
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                                />
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div className="flex flex-wrap items-center gap-4 text-xs">
                                    <label className="inline-flex items-center gap-1.5">
                                      <span>Replace Cover:</span>
                                      <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        onChange={(e) =>
                                          setEditCoverFile(e.target.files?.[0] || null)
                                        }
                                        className="text-[11px]"
                                      />
                                    </label>
                                    <label className="inline-flex items-center gap-1.5">
                                      <span>Replace EPUB:</span>
                                      <input
                                        type="file"
                                        accept=".epub,application/epub+zip"
                                        onChange={(e) =>
                                          setEditEpubFile(e.target.files?.[0] || null)
                                        }
                                        className="text-[11px]"
                                      />
                                    </label>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingBookId(null)}
                                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={isSavingEdit}
                                      className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
                                    >
                                      {isSavingEdit ? 'Saving...' : 'Save Changes'}
                                    </button>
                                  </div>
                                </div>
                              </form>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {personalBooks.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Your Personal Uploaded Books ({personalBooks.length})
                  </h3>
                </div>
                <table className="w-full text-left text-sm">
                  <tbody className="divide-y divide-slate-100">
                    {personalBooks.map((book) => (
                      <tr key={book.id}>
                        <td className="px-4 py-3 font-semibold text-slate-900">{book.title}</td>
                        <td className="px-4 py-3 text-slate-600">{book.author}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular">
                          {formatBookChapterCount(book)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              void onDeleteBook(book.id).catch((err) =>
                                setActionError(
                                  err instanceof Error ? err.message : 'Failed to delete book.'
                                )
                              );
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-orange-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {activeTab === 'bible' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Object.values(BIBLE_VERSIONS).map((ver) => (
            <div
              key={ver.id}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-2"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">{ver.name}</h2>
                <span className="text-xs font-semibold text-blue-700">
                  Public Domain
                </span>
              </div>
              <p className="text-xs font-mono-tabular text-slate-500">
                Edition Year: {ver.year}
              </p>
              <p className="text-sm text-slate-600">{ver.publicDomainNotice}</p>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'languages' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <p className="text-sm text-slate-600">
            Enable or disable target languages in the Supabase{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              public.languages
            </code>{' '}
            registry ({allLanguages.filter((l) => l.enabled !== false).length} of{' '}
            {allLanguages.length} active).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[460px] overflow-y-auto pr-1">
            {allLanguages.map((lang) => (
              <label
                key={lang.code}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs cursor-pointer hover:border-blue-400"
              >
                <span className="truncate font-medium text-slate-900">
                  {lang.name}{' '}
                  <span className="text-slate-400">({lang.group})</span>
                </span>
                <input
                  type="checkbox"
                  checked={lang.enabled !== false}
                  onChange={() => {
                    setActionError(null);
                    void translationService
                      .toggleLanguage(lang.code)
                      .then((updated) => {
                        setAllLanguages(updated);
                        onLanguagesChanged();
                      })
                      .catch((err) =>
                        setActionError(
                          err instanceof Error ? err.message : 'Failed to toggle language.'
                        )
                      );
                  }}
                  className="h-4 w-4 accent-blue-700"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          {usersLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
              <span>Loading profiles from Supabase...</span>
            </div>
          ) : usersError ? (
            <div className="p-6 text-xs text-orange-700">{usersError}</div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Preferred Language</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {u.fullName || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3 text-slate-600">{u.preferredLanguage}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleRole(u)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                          u.role === 'admin'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {u.role}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-xs text-slate-500">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'supabase' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            Supabase Cloud Sync &amp; Row-Level Security Active
          </h2>
          <p className="text-sm text-slate-600">
            VoxLingua is connected to Supabase Postgres tables (
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              profiles, books, chapters, bookmarks, progress, translations, languages
            </code>
            ) and private Storage bucket{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              ebooks
            </code>{' '}
            and shared default catalogue bucket{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              default-books
            </code>{' '}
            via <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">supabaseAdapter</code>{' '}
            in <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">src/services/voxService.ts</code>.
            Schema &amp; RLS policies are maintained in{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">supabase/schema.sql</code>.
          </p>
        </div>
      )}
    </div>
  );
};
