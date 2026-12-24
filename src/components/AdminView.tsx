import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Database,
  Globe2,
  Loader2,
  LogOut,
  Shield,
  ShieldAlert,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { BIBLE_VERSIONS } from '../data/bibleData';
import { adminService, translationService } from '../services/voxService';
import { AuthSessionInfo, Book, LanguageOption, UserProfile } from '../types';
import { AuthPanel } from './AuthPanel';
import { BrandMark } from './BrandMark';

interface AdminViewProps {
  books: Book[];
  session: AuthSessionInfo | null;
  onAuthenticated: (session: AuthSessionInfo) => void;
  onSignOut: () => Promise<void>;
  onToggleFeatured: (bookId: string) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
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
  onLanguagesChanged,
  onGoHome,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('books');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [allLanguages, setAllLanguages] = useState<LanguageOption[]>(() =>
    translationService.getLanguages(true)
  );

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
      {activeTab === 'books' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Author</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3 text-right">Chapters</th>
                <th className="px-4 py-3 text-right">Featured</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {books.map((book) => (
                <tr key={book.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {book.title}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{book.author}</td>
                  <td className="px-4 py-3 uppercase text-xs font-mono-tabular text-slate-600">
                    {book.format}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {book.chapters.length}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        void onToggleFeatured(book.id).catch((err) =>
                          setActionError(
                            err instanceof Error ? err.message : 'Failed to toggle featured.'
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
