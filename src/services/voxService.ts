import {
  BIBLE_VERSIONS,
  getBundledChapter,
} from '../data/bibleData';
import { WORLD_LANGUAGES } from '../data/languages';
import {
  DEFAULT_PUBLIC_DOMAIN_BOOKS,
} from '../data/sampleBooks';
import { offlineDb } from '../lib/offlineDb';
import { parseEpubArrayBuffer } from './parsers/epubParser';
import {
  isSupabaseConfigured,
  supabase,
  supabaseConfigMessage,
} from '../lib/supabaseClient';
import {
  AppSettings,
  AuthSessionInfo,
  BibleChapterData,
  BibleTranslationId,
  Book,
  Bookmark,
  Chapter,
  LanguageOption,
  ReaderTheme,
  ReadingProgress,
  TranslationRecord,
  UsageMetrics,
  UserProfile,
  UserRole,
} from '../types';

const STORAGE_KEYS = {
  BOOKS: 'voxlingua_books_v1',
  DEFAULT_CATALOGUE: 'voxlingua_default_catalogue_v1',
  PROGRESS: 'voxlingua_progress_v1',
  BOOKMARKS: 'voxlingua_bookmarks_v1',
  TRANSLATIONS: 'voxlingua_translations_v1',
  SETTINGS: 'voxlingua_settings_v1',
  LANGUAGES_STATE: 'voxlingua_languages_enabled_v1',
  BIBLE_CACHE: 'voxlingua_bible_cache_v1',
  LISTEN_MINUTES: 'voxlingua_listen_minutes_v1',
} as const;

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
const ALLOWED_EXTENSIONS = ['.epub', '.pdf', '.txt'];
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const DEFAULT_SETTINGS: AppSettings = {
  apiKeys: {
    geminiKey: '',
    groqKey: '',
    openrouterKey: '',
    preferredProvider: 'gemini',
  },
  defaultVoiceURI: '',
  defaultTargetLanguageCode: 'es',
  readerTheme: 'light',
  readerFontSize: 18,
  speechRate: 1.0,
  speechPitch: 1.0,
  bibleTranslation: 'web',
  characterVoicesEnabled: true,
  voiceRoles: {
    narratorURI: '',
    jesusURI: '',
    dialogueURI: '',
  },
  keepScreenAwake: true,
};

/**
 * StorageAdapter abstraction:
 * Implemented by both localStorageAdapter (guest/offline fallback) and
 * supabaseAdapter (authenticated cloud sync via Postgres + Storage).
 */
export interface StorageAdapter {
  getBooks(): Book[];
  saveBooks(books: Book[]): void;
  getProgressMap(): Record<string, ReadingProgress>;
  saveProgress(progress: ReadingProgress): void;
  getBookmarks(): Bookmark[];
  saveBookmarks(bookmarks: Bookmark[]): void;
  getTranslations(): TranslationRecord[];
  saveTranslations(records: TranslationRecord[]): void;
  getSettings(): AppSettings;
  saveSettings(settings: AppSettings): void;
  getLanguageStates(): Record<string, boolean>;
  saveLanguageStates(map: Record<string, boolean>): void;
  getListenMinutes(): number;
  addListenMinutes(minutes: number): void;
  clearAll(): void;
}

function safeReadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Handle storage quota gracefully
  }
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

const parsedEpubChaptersCache = new Map<string, Chapter[]>();
const uploadedBooksCache = new Map<string, Book>();
let hydrateDefaultPromise: Promise<Book[]> | null = null;
let backgroundWarmScheduled = false;

async function waitForSwIdleBeforeWarm(): Promise<void> {
  if (typeof window === 'undefined') return;
  if ('serviceWorker' in navigator) {
    // Wait cleanly up to 20s for SW to finish activating so background EPUB fetches never starve SW precache
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((res) => setTimeout(res, 20000)),
    ]);
  }
  await new Promise((res) => setTimeout(res, 2500));
}

function getStoredDefaultCatalogue(): Book[] {
  const cached = safeReadJSON<Book[] | null>(STORAGE_KEYS.DEFAULT_CATALOGUE, null);
  const byKey = new Map<string, Book>();

  // Always seed bundled defaults first so newly added books and updated covers/categories appear immediately
  for (const def of DEFAULT_PUBLIC_DOMAIN_BOOKS) {
    byKey.set(def.slug || def.id, { ...def });
  }

  if (Array.isArray(cached) && cached.length > 0) {
    for (const c of cached) {
      const key = c.slug || c.id;
      const bundled = DEFAULT_PUBLIC_DOMAIN_BOOKS.find(
        (d) => d.slug === key || d.id === key
      );
      if (bundled) {
        // Keep remote admin overrides (active, featured, sortOrder) while ensuring exact original covers & categories
        const keepRemoteCover =
          c.coverImageUrl && c.coverImageUrl.startsWith('http');
        byKey.set(key, {
          ...bundled,
          ...c,
          coverImageUrl: keepRemoteCover ? c.coverImageUrl : bundled.coverImageUrl,
          categories:
            Array.isArray(c.categories) && c.categories.length > 0
              ? c.categories
              : bundled.categories,
          searchableWorks: c.searchableWorks || bundled.searchableWorks,
          creditLine: c.creditLine || bundled.creditLine,
          chapters: [],
        });
      } else {
        byKey.set(key, c);
      }
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999))
    .map((b) => ({
      ...b,
      chapters: b.epubUrl ? parsedEpubChaptersCache.get(b.epubUrl) || b.chapters || [] : b.chapters || [],
    }));
}

function saveStoredDefaultCatalogue(catalogue: Book[]): void {
  const storable = [...catalogue]
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999))
    .map((b) => ({ ...b, chapters: [] }));
  safeWriteJSON(STORAGE_KEYS.DEFAULT_CATALOGUE, storable);
}

function mapSupabaseBookRow(
  row: Record<string, unknown>,
  chaptersByBook?: Map<string, Chapter[]>
): Book {
  const id = String(row.id);
  const slug = row.slug ? String(row.slug) : null;
  const defaultMeta = slug
    ? DEFAULT_PUBLIC_DOMAIN_BOOKS.find((s) => s.slug === slug || s.id === slug)
    : undefined;
  const epubUrl = row.epub_url ? String(row.epub_url) : defaultMeta?.epubUrl;
  const isPublicDomain = Boolean(row.is_public_domain);
  const chapters =
    isPublicDomain && epubUrl
      ? parsedEpubChaptersCache.get(epubUrl) || []
      : chaptersByBook?.get(id) || [];

  const rowCover = row.cover_image_url ? String(row.cover_image_url) : '';
  const resolvedCoverUrl =
    defaultMeta && rowCover && !rowCover.startsWith('http')
      ? defaultMeta.coverImageUrl
      : rowCover || defaultMeta?.coverImageUrl;

  const rowCategories = Array.isArray(row.categories)
    ? row.categories.map(String).filter(Boolean)
    : [];

  return {
    id,
    userId: row.user_id ? String(row.user_id) : null,
    slug,
    title: String(row.title),
    author: String(row.author),
    translator: row.translator ? String(row.translator) : defaultMeta?.translator,
    creditLine: row.credit_line ? String(row.credit_line) : defaultMeta?.creditLine,
    epubUrl,
    format: (row.format as Book['format']) || (epubUrl ? 'epub' : 'builtin'),
    language: String(row.language || 'English'),
    description: String(row.description || defaultMeta?.description || ''),
    coverVariant:
      (row.cover_variant as Book['coverVariant']) ||
      defaultMeta?.coverVariant ||
      'blue',
    coverImageUrl: resolvedCoverUrl,
    categories:
      rowCategories.length > 0
        ? rowCategories
        : defaultMeta?.categories || (isPublicDomain ? ['Classics'] : ['My Uploads']),
    searchableWorks: defaultMeta?.searchableWorks,
    featured: Boolean(row.featured),
    isPublicDomain,
    active: row.active !== undefined ? Boolean(row.active) : true,
    sortOrder: Number(row.sort_order ?? defaultMeta?.sortOrder ?? 0),
    chapterCount:
      row.chapter_count !== null && row.chapter_count !== undefined
        ? Number(row.chapter_count)
        : defaultMeta?.chapterCount,
    chapters,
    createdAt: String(row.created_at || new Date().toISOString()),
    fileSizeBytes: row.file_size_bytes ? Number(row.file_size_bytes) : undefined,
    storagePath: row.storage_path ? String(row.storage_path) : null,
  };
}

function mergeDefaultBooksMetadata(stored: Book[] | null): Book[] {
  const userMap = new Map<string, Book>();
  for (const b of stored || []) {
    if (!b.isPublicDomain && !b.id.startsWith('pd-')) {
      const fromIdb = uploadedBooksCache.get(b.id);
      userMap.set(b.id, fromIdb || b);
    }
  }
  for (const [id, idbBook] of uploadedBooksCache.entries()) {
    if (!userMap.has(id)) {
      userMap.set(id, idbBook);
    }
  }
  const userBooks = Array.from(userMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const catalogue = getStoredDefaultCatalogue();
  const defaults = catalogue.map((def) => {
    const existingMeta = (stored || []).find(
      (b) => b.id === def.id || (def.slug && b.slug === def.slug)
    );
    const cachedChapters = def.epubUrl
      ? parsedEpubChaptersCache.get(def.epubUrl) || []
      : [];
    return {
      ...def,
      featured: existingMeta && !isSupabaseConfigured ? existingMeta.featured : def.featured,
      chapters: cachedChapters,
    };
  });
  return [...userBooks, ...defaults];
}

export const localStorageAdapter: StorageAdapter = {
  getBooks() {
    const existing = safeReadJSON<Book[] | null>(STORAGE_KEYS.BOOKS, null);
    const merged = mergeDefaultBooksMetadata(existing);
    if (!existing) {
      safeWriteJSON(
        STORAGE_KEYS.BOOKS,
        merged.map((b) =>
          b.epubUrl || uploadedBooksCache.has(b.id) ? { ...b, chapters: [] } : b
        )
      );
    }
    return merged;
  },
  saveBooks(books) {
    for (const b of books) {
      if (b.epubUrl && b.chapters.length > 0) {
        parsedEpubChaptersCache.set(b.epubUrl, b.chapters);
      } else if (!b.isPublicDomain && b.chapters.length > 0) {
        uploadedBooksCache.set(b.id, b);
      }
    }
    // Store metadata-only for bundled EPUBs and IndexedDB-backed uploads (never exceed 5MB localStorage)
    const storable = books.map((b) =>
      b.epubUrl || uploadedBooksCache.has(b.id) ? { ...b, chapters: [] } : b
    );
    safeWriteJSON(STORAGE_KEYS.BOOKS, storable);
  },
  getProgressMap() {
    return safeReadJSON<Record<string, ReadingProgress>>(STORAGE_KEYS.PROGRESS, {});
  },
  saveProgress(progress) {
    const map = this.getProgressMap();
    map[progress.bookId] = progress;
    safeWriteJSON(STORAGE_KEYS.PROGRESS, map);
  },
  getBookmarks() {
    return safeReadJSON<Bookmark[]>(STORAGE_KEYS.BOOKMARKS, []);
  },
  saveBookmarks(bookmarks) {
    safeWriteJSON(STORAGE_KEYS.BOOKMARKS, bookmarks);
  },
  getTranslations() {
    return safeReadJSON<TranslationRecord[]>(STORAGE_KEYS.TRANSLATIONS, []);
  },
  saveTranslations(records) {
    safeWriteJSON(STORAGE_KEYS.TRANSLATIONS, records);
  },
  getSettings() {
    const saved = safeReadJSON<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS, {});
    const narratorURI =
      saved.voiceRoles?.narratorURI ?? saved.defaultVoiceURI ?? DEFAULT_SETTINGS.defaultVoiceURI;
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      defaultVoiceURI: saved.defaultVoiceURI ?? narratorURI,
      characterVoicesEnabled:
        saved.characterVoicesEnabled !== undefined
          ? Boolean(saved.characterVoicesEnabled)
          : DEFAULT_SETTINGS.characterVoicesEnabled,
      voiceRoles: {
        narratorURI,
        jesusURI: saved.voiceRoles?.jesusURI ?? '',
        dialogueURI: saved.voiceRoles?.dialogueURI ?? '',
      },
      apiKeys: {
        ...DEFAULT_SETTINGS.apiKeys,
        ...(saved.apiKeys || {}),
      },
    };
  },
  saveSettings(settings) {
    safeWriteJSON(STORAGE_KEYS.SETTINGS, settings);
  },
  getLanguageStates() {
    return safeReadJSON<Record<string, boolean>>(STORAGE_KEYS.LANGUAGES_STATE, {});
  },
  saveLanguageStates(map) {
    safeWriteJSON(STORAGE_KEYS.LANGUAGES_STATE, map);
  },
  getListenMinutes() {
    return safeReadJSON<number>(STORAGE_KEYS.LISTEN_MINUTES, 0);
  },
  addListenMinutes(minutes) {
    const current = this.getListenMinutes();
    safeWriteJSON(STORAGE_KEYS.LISTEN_MINUTES, Math.round((current + minutes) * 10) / 10);
  },
  clearAll() {
    Object.values(STORAGE_KEYS).forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore
      }
    });
  },
};

// ============================================================================
// Supabase Cloud Cache & Adapter
// ============================================================================
interface CloudState {
  userId: string | null;
  profile: UserProfile | null;
  books: Book[];
  progressMap: Record<string, ReadingProgress>;
  bookmarks: Bookmark[];
  translations: TranslationRecord[];
  languageStates: Record<string, boolean>;
  listenMinutes: number;
  synced: boolean;
}

const cloudState: CloudState = {
  userId: null,
  profile: null,
  books: [],
  progressMap: {},
  bookmarks: [],
  translations: [],
  languageStates: {},
  listenMinutes: 0,
  synced: false,
};

const progressTimers = new Map<string, number>();

function resetCloudState(): void {
  cloudState.userId = null;
  cloudState.profile = null;
  cloudState.books = [];
  cloudState.progressMap = {};
  cloudState.bookmarks = [];
  cloudState.translations = [];
  cloudState.languageStates = {};
  cloudState.listenMinutes = 0;
  cloudState.synced = false;
  progressTimers.forEach((timerId) => window.clearTimeout(timerId));
  progressTimers.clear();
}

function mapProfileRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email || ''),
    fullName: String(row.full_name || ''),
    role: row.role === 'admin' ? 'admin' : 'member',
    preferredLanguage: String(row.preferred_language || 'es'),
    defaultVoiceURI: String(row.default_voice_uri || ''),
    readerTheme:
      row.reader_theme === 'dark' || row.reader_theme === 'sepia'
        ? (row.reader_theme as ReaderTheme)
        : 'light',
    readerFontSize: Number(row.reader_font_size || 18),
    speechRate: Number(row.speech_rate || 1.0),
    speechPitch: Number(row.speech_pitch || 1.0),
    bibleTranslation: row.bible_translation === 'kjv' ? 'kjv' : 'web',
    listeningMinutes: Number(row.listening_minutes || 0),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

async function ensureUserProfile(
  userId: string,
  email: string,
  fullName?: string
): Promise<UserProfile | null> {
  if (!supabase) return null;

  const { data: existing, error: fetchErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (existing) {
    return mapProfileRow(existing as Record<string, unknown>);
  }

  if (fetchErr) {
    console.warn('[VoxLingua] Could not read profile:', fetchErr.message);
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      email,
      full_name: fullName || '',
      role: 'member',
    })
    .select('*')
    .single();

  if (insertErr || !inserted) {
    console.warn('[VoxLingua] Could not create profile:', insertErr?.message);
    return null;
  }

  return mapProfileRow(inserted as Record<string, unknown>);
}

async function persistProgressToSupabase(progress: ReadingProgress): Promise<void> {
  if (!supabase || !cloudState.userId || !isUuid(progress.bookId)) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await offlineDb.enqueueSync({
      id: `progress:${progress.bookId}`,
      kind: 'progress',
      payload: progress,
      createdAt: new Date().toISOString(),
    });
    return;
  }
  const { error } = await supabase.from('progress').upsert(
    {
      user_id: cloudState.userId,
      book_id: progress.bookId,
      chapter_index: progress.chapterIndex,
      sentence_index: progress.sentenceIndex,
      scroll_percent: Math.min(100, Math.max(0, Math.round(progress.scrollPercent))),
      overall_percent: Math.min(100, Math.max(0, Math.round(progress.overallPercent))),
    },
    { onConflict: 'user_id,book_id' }
  );
  if (error) {
    console.warn('[VoxLingua] Failed to sync progress (queued offline):', error.message);
    await offlineDb.enqueueSync({
      id: `progress:${progress.bookId}`,
      kind: 'progress',
      payload: progress,
      createdAt: new Date().toISOString(),
    });
  }
}

export async function flushPendingSyncToSupabase(): Promise<number> {
  if (!supabase || !cloudState.userId) return 0;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;

  const pending = await offlineDb.listPendingSync();
  let flushed = 0;

  for (const item of pending) {
    try {
      if (item.kind === 'progress') {
        const p = item.payload as ReadingProgress;
        if (isUuid(p.bookId)) {
          const { error } = await supabase.from('progress').upsert(
            {
              user_id: cloudState.userId,
              book_id: p.bookId,
              chapter_index: p.chapterIndex,
              sentence_index: p.sentenceIndex,
              scroll_percent: Math.min(100, Math.max(0, Math.round(p.scrollPercent))),
              overall_percent: Math.min(100, Math.max(0, Math.round(p.overallPercent))),
            },
            { onConflict: 'user_id,book_id' }
          );
          if (error) continue;
        }
      } else if (item.kind === 'bookmark_add') {
        const bm = item.payload as Bookmark;
        if (isUuid(bm.bookId)) {
          const { error } = await supabase.from('bookmarks').upsert(
            {
              id: bm.id,
              user_id: cloudState.userId,
              book_id: bm.bookId,
              chapter_index: bm.chapterIndex,
              chapter_title: bm.chapterTitle,
              excerpt: bm.excerpt,
              note: bm.note ?? null,
            },
            { onConflict: 'id' }
          );
          if (error) continue;
        }
      } else if (item.kind === 'bookmark_del') {
        const bmId = String(item.payload);
        if (isUuid(bmId)) {
          const { error } = await supabase
            .from('bookmarks')
            .delete()
            .eq('id', bmId)
            .eq('user_id', cloudState.userId);
          if (error) continue;
        }
      } else if (item.kind === 'settings') {
        const s = item.payload as AppSettings;
        const { error } = await supabase
          .from('profiles')
          .update({
            preferred_language: s.defaultTargetLanguageCode,
            default_voice_uri: s.defaultVoiceURI,
            reader_theme: s.readerTheme,
            reader_font_size: s.readerFontSize,
            speech_rate: s.speechRate,
            speech_pitch: s.speechPitch,
            bible_translation: s.bibleTranslation,
          })
          .eq('id', cloudState.userId);
        if (error) continue;
      }

      await offlineDb.removePendingSync(item.id);
      flushed++;
    } catch {
      // Keep queued for next reconnect
    }
  }

  return flushed;
}

export const supabaseAdapter: StorageAdapter = {
  getBooks() {
    return cloudState.books.length > 0
      ? cloudState.books
      : DEFAULT_PUBLIC_DOMAIN_BOOKS.map((b) => ({
          ...b,
          chapters: b.epubUrl ? parsedEpubChaptersCache.get(b.epubUrl) || [] : [],
        }));
  },
  saveBooks(books) {
    cloudState.books = books;
  },
  getProgressMap() {
    return cloudState.progressMap;
  },
  saveProgress(progress) {
    cloudState.progressMap = {
      ...cloudState.progressMap,
      [progress.bookId]: progress,
    };
    localStorageAdapter.saveProgress(progress);
    if (!supabase || !cloudState.userId || !isUuid(progress.bookId)) return;

    const existingTimer = progressTimers.get(progress.bookId);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }
    const timer = window.setTimeout(() => {
      progressTimers.delete(progress.bookId);
      void persistProgressToSupabase(progress);
    }, 650);
    progressTimers.set(progress.bookId, timer);
  },
  getBookmarks() {
    return cloudState.bookmarks;
  },
  saveBookmarks(bookmarks) {
    cloudState.bookmarks = bookmarks;
  },
  getTranslations() {
    return cloudState.translations;
  },
  saveTranslations(records) {
    cloudState.translations = records;
  },
  getSettings() {
    const localSettings = localStorageAdapter.getSettings();
    const p = cloudState.profile;
    if (!p) return localSettings;
    return {
      ...localSettings,
      defaultTargetLanguageCode: p.preferredLanguage || localSettings.defaultTargetLanguageCode,
      defaultVoiceURI: p.defaultVoiceURI ?? localSettings.defaultVoiceURI,
      readerTheme: p.readerTheme || localSettings.readerTheme,
      readerFontSize: p.readerFontSize || localSettings.readerFontSize,
      speechRate: p.speechRate || localSettings.speechRate,
      speechPitch: p.speechPitch || localSettings.speechPitch,
      bibleTranslation: p.bibleTranslation || localSettings.bibleTranslation,
    };
  },
  saveSettings(settings) {
    // Keep BYOK API keys strictly in localStorage (never stored in Postgres)
    localStorageAdapter.saveSettings(settings);
    if (cloudState.profile) {
      cloudState.profile = {
        ...cloudState.profile,
        preferredLanguage: settings.defaultTargetLanguageCode,
        defaultVoiceURI: settings.defaultVoiceURI,
        readerTheme: settings.readerTheme,
        readerFontSize: settings.readerFontSize,
        speechRate: settings.speechRate,
        speechPitch: settings.speechPitch,
        bibleTranslation: settings.bibleTranslation,
      };
    }
    if (supabase && cloudState.userId) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        void offlineDb.enqueueSync({
          id: 'settings:profile',
          kind: 'settings',
          payload: settings,
          createdAt: new Date().toISOString(),
        });
        return;
      }
      void supabase
        .from('profiles')
        .update({
          preferred_language: settings.defaultTargetLanguageCode,
          default_voice_uri: settings.defaultVoiceURI,
          reader_theme: settings.readerTheme,
          reader_font_size: settings.readerFontSize,
          speech_rate: settings.speechRate,
          speech_pitch: settings.speechPitch,
          bible_translation: settings.bibleTranslation,
        })
        .eq('id', cloudState.userId)
        .then(({ error }) => {
          if (error) {
            void offlineDb.enqueueSync({
              id: 'settings:profile',
              kind: 'settings',
              payload: settings,
              createdAt: new Date().toISOString(),
            });
          }
        });
    }
  },
  getLanguageStates() {
    return cloudState.languageStates;
  },
  saveLanguageStates(map) {
    cloudState.languageStates = map;
  },
  getListenMinutes() {
    return cloudState.listenMinutes;
  },
  addListenMinutes(minutes) {
    const next = Math.round((cloudState.listenMinutes + minutes) * 10) / 10;
    cloudState.listenMinutes = next;
    if (supabase && cloudState.userId) {
      void supabase
        .from('profiles')
        .update({ listening_minutes: next })
        .eq('id', cloudState.userId);
    }
  },
  clearAll() {
    localStorageAdapter.clearAll();
  },
};

function getAdapter(): StorageAdapter {
  return isSupabaseConfigured && cloudState.userId && cloudState.synced
    ? supabaseAdapter
    : localStorageAdapter;
}

export function isCloudSyncActive(): boolean {
  return Boolean(isSupabaseConfigured && cloudState.userId && cloudState.synced);
}

export async function syncCloudDataForUser(
  userId: string,
  email: string,
  fullName?: string
): Promise<UserProfile | null> {
  if (!supabase) return null;

  cloudState.userId = userId;
  const profile = await ensureUserProfile(userId, email, fullName);
  cloudState.profile = profile;
  cloudState.listenMinutes = profile?.listeningMinutes ?? 0;

  await flushPendingSyncToSupabase();

  const [booksRes, chaptersRes, bookmarksRes, progressRes, translationsRes, languagesRes] =
    await Promise.all([
      supabase.from('books').select('*').order('created_at', { ascending: false }),
      supabase.from('chapters').select('*').order('order_index', { ascending: true }),
      supabase
        .from('bookmarks')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      supabase.from('progress').select('*').eq('user_id', userId),
      supabase
        .from('translations')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase.from('languages').select('*'),
    ]);

  const chaptersByBook = new Map<string, Chapter[]>();
  if (!chaptersRes.error && Array.isArray(chaptersRes.data)) {
    for (const row of chaptersRes.data as Array<Record<string, unknown>>) {
      const bookId = String(row.book_id);
      const list = chaptersByBook.get(bookId) || [];
      list.push({
        id: String(row.id),
        title: String(row.title),
        content: String(row.content),
        orderIndex: Number(row.order_index ?? 0),
      });
      chaptersByBook.set(bookId, list);
    }
  }

  if (!booksRes.error && Array.isArray(booksRes.data) && booksRes.data.length > 0) {
    const mapped = (booksRes.data as Array<Record<string, unknown>>).map((row) =>
      mapSupabaseBookRow(row, chaptersByBook)
    );
    const publicCatalogue = mapped
      .filter((b) => b.isPublicDomain)
      .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    if (publicCatalogue.length > 0) {
      saveStoredDefaultCatalogue(publicCatalogue);
    }
    const userUploads = mapped.filter((b) => !b.isPublicDomain);
    cloudState.books = [...userUploads, ...publicCatalogue];
  } else {
    cloudState.books = getStoredDefaultCatalogue();
  }

  if (!bookmarksRes.error && Array.isArray(bookmarksRes.data)) {
    cloudState.bookmarks = (bookmarksRes.data as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      bookId: String(row.book_id),
      chapterIndex: Number(row.chapter_index ?? 0),
      chapterTitle: String(row.chapter_title || ''),
      excerpt: String(row.excerpt || ''),
      note: row.note ? String(row.note) : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
    }));
  } else {
    cloudState.bookmarks = [];
  }

  const progMap: Record<string, ReadingProgress> = {};
  if (!progressRes.error && Array.isArray(progressRes.data)) {
    for (const row of progressRes.data as Array<Record<string, unknown>>) {
      const bookId = String(row.book_id);
      progMap[bookId] = {
        bookId,
        chapterIndex: Number(row.chapter_index ?? 0),
        sentenceIndex: Number(row.sentence_index ?? 0),
        scrollPercent: Number(row.scroll_percent ?? 0),
        overallPercent: Number(row.overall_percent ?? 0),
        updatedAt: String(row.updated_at || new Date().toISOString()),
      };
    }
  }
  cloudState.progressMap = progMap;

  if (!translationsRes.error && Array.isArray(translationsRes.data)) {
    cloudState.translations = (translationsRes.data as Array<Record<string, unknown>>).map(
      (row) => ({
        id: String(row.id),
        sourceText: String(row.source_text || ''),
        translatedText: String(row.translated_text || ''),
        targetLanguageCode: String(row.target_language_code || ''),
        targetLanguageName: String(row.target_language_name || ''),
        provider: (row.provider as TranslationRecord['provider']) || 'gemini',
        sourceContext: row.source_context ? String(row.source_context) : undefined,
        createdAt: String(row.created_at || new Date().toISOString()),
      })
    );
  } else {
    cloudState.translations = [];
  }

  const langStates: Record<string, boolean> = {};
  if (!languagesRes.error && Array.isArray(languagesRes.data)) {
    for (const row of languagesRes.data as Array<Record<string, unknown>>) {
      langStates[String(row.code)] = Boolean(row.enabled);
    }
  }
  cloudState.languageStates = langStates;

  cloudState.synced = true;
  return profile;
}

// ============================================================================
// Supabase Authentication Service
// ============================================================================
export const authService = {
  isConfigured(): boolean {
    return isSupabaseConfigured;
  },

  getConfigMessage(): string | null {
    return supabaseConfigMessage;
  },

  getCachedSession(): AuthSessionInfo | null {
    if (!cloudState.userId) return null;
    return {
      userId: cloudState.userId,
      email: cloudState.profile?.email || '',
      profile: cloudState.profile,
    };
  },

  async restoreSession(): Promise<AuthSessionInfo | null> {
    if (!supabase) {
      resetCloudState();
      return null;
    }

    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) {
      resetCloudState();
      return null;
    }

    const user = data.session.user;
    const fullName =
      typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name
        : undefined;
    const profile = await syncCloudDataForUser(user.id, user.email || '', fullName);

    return {
      userId: user.id,
      email: user.email || profile?.email || '',
      profile,
    };
  },

  async signUp(
    email: string,
    password: string,
    fullName?: string
  ): Promise<{
    ok: boolean;
    needsEmailConfirmation: boolean;
    session: AuthSessionInfo | null;
    message: string;
  }> {
    if (!supabase) {
      return {
        ok: false,
        needsEmailConfirmation: false,
        session: null,
        message: supabaseConfigMessage || 'Supabase is not configured.',
      };
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = (fullName || '').trim();

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { full_name: cleanName },
        emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });

    if (error) {
      return {
        ok: false,
        needsEmailConfirmation: false,
        session: null,
        message: error.message,
      };
    }

    if (data.session?.user) {
      const profile = await syncCloudDataForUser(
        data.session.user.id,
        data.session.user.email || cleanEmail,
        cleanName
      );
      return {
        ok: true,
        needsEmailConfirmation: false,
        session: {
          userId: data.session.user.id,
          email: data.session.user.email || cleanEmail,
          profile,
        },
        message: 'Account created and signed in.',
      };
    }

    return {
      ok: true,
      needsEmailConfirmation: true,
      session: null,
      message:
        'Account created. Please check your email inbox to confirm your address, then sign in.',
    };
  },

  async signIn(
    email: string,
    password: string
  ): Promise<{ ok: boolean; session: AuthSessionInfo | null; message: string }> {
    if (!supabase) {
      return {
        ok: false,
        session: null,
        message: supabaseConfigMessage || 'Supabase is not configured.',
      };
    }

    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.session?.user) {
      return {
        ok: false,
        session: null,
        message: error?.message || 'Sign in failed. Check your email and password.',
      };
    }

    const user = data.session.user;
    const fullName =
      typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name
        : undefined;
    const profile = await syncCloudDataForUser(user.id, user.email || cleanEmail, fullName);

    return {
      ok: true,
      session: {
        userId: user.id,
        email: user.email || cleanEmail,
        profile,
      },
      message: 'Signed in successfully.',
    };
  },

  async signOut(): Promise<void> {
    if (supabase) {
      await supabase.auth.signOut();
    }
    resetCloudState();
  },
};

// ============================================================================
// Security & File Sanitization Helpers
// ============================================================================
export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || 'untitled-book';
  return base
    .replace(/[\u0000-\u001F\u007F<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

function sanitizeStorageKeySegment(rawName: string): string {
  return sanitizeFileName(rawName)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 100);
}

function getMimeTypeForExt(ext: string): string {
  if (ext === '.epub') return 'application/epub+zip';
  if (ext === '.pdf') return 'application/pdf';
  return 'text/plain';
}

export function sanitizePlainTextContent(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitTxtIntoChapters(text: string, fallbackTitle: string): Chapter[] {
  const cleaned = sanitizePlainTextContent(text);
  if (!cleaned) {
    throw new Error('The uploaded TXT file is empty.');
  }

  const chapterPattern = /(?:^|\n)(chapter\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)[^\n]*)/gi;
  const matches = Array.from(cleaned.matchAll(chapterPattern));

  if (matches.length >= 2) {
    const chapters: Chapter[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index ?? 0;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? cleaned.length) : cleaned.length;
      const chunk = cleaned.slice(start, end).trim();
      const firstLineEnd = chunk.indexOf('\n');
      const heading = firstLineEnd > 0 ? chunk.slice(0, firstLineEnd).trim() : matches[i][1].trim();
      const body = firstLineEnd > 0 ? chunk.slice(firstLineEnd + 1).trim() : chunk;
      if (body.length > 0) {
        chapters.push({
          id: createId(),
          title: heading.slice(0, 100),
          content: body,
          orderIndex: chapters.length,
        });
      }
    }
    if (chapters.length > 0) return chapters;
  }

  const paragraphs = cleaned.split(/\n{2,}/);
  const sections: Chapter[] = [];
  let buffer = '';
  let idx = 0;

  for (const para of paragraphs) {
    if (buffer.length + para.length > 6000 && buffer.length > 0) {
      sections.push({
        id: createId(),
        title: idx === 0 ? `${fallbackTitle} (Part 1)` : `Part ${idx + 1}`,
        content: buffer.trim(),
        orderIndex: idx,
      });
      idx++;
      buffer = para;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  if (buffer.trim()) {
    sections.push({
      id: createId(),
      title: sections.length === 0 ? 'Full Text' : `Part ${idx + 1}`,
      content: buffer.trim(),
      orderIndex: idx,
    });
  }

  return sections;
}

// ============================================================================
// Book & Library Operations
// ============================================================================
export const bookService = {
  listBooks(): Book[] {
    return getAdapter().getBooks();
  },

  getBookById(id: string): Book | undefined {
    return getAdapter().getBooks().find((b) => b.id === id);
  },

  async hydrateDefaultBooks(): Promise<Book[]> {
    if (hydrateDefaultPromise) {
      return hydrateDefaultPromise;
    }
    hydrateDefaultPromise = (async () => {
      // 1. Hydrate user-uploaded books stored offline in IndexedDB
      const storedUploads = await offlineDb.listUploadedBooks();
      for (const entry of storedUploads) {
        uploadedBooksCache.set(entry.id, {
          ...entry.book,
          chapters: entry.chapters,
        });
      }

      // 2. Refresh data-driven default catalogue from Supabase when online (works for guests too!)
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (isOnline && isSupabaseConfigured && supabase) {
        try {
          let { data, error } = await supabase
            .from('books')
            .select('*')
            .eq('is_public_domain', true)
            .order('sort_order', { ascending: true });
          if (error && /sort_order/i.test(error.message)) {
            const fallbackRes = await supabase
              .from('books')
              .select('*')
              .eq('is_public_domain', true)
              .order('created_at', { ascending: true });
            data = fallbackRes.data;
            error = fallbackRes.error;
          }
          if (!error && Array.isArray(data) && data.length > 0) {
            const remoteCatalogue = (data as Array<Record<string, unknown>>).map((row) =>
              mapSupabaseBookRow(row)
            );
            saveStoredDefaultCatalogue(remoteCatalogue);
            if (isCloudSyncActive()) {
              const nonDefaults = cloudState.books.filter((b) => !b.isPublicDomain);
              cloudState.books = [...nonDefaults, ...remoteCatalogue];
            }
          }
        } catch (err) {
          console.warn('[VoxLingua] Could not refresh remote default catalogue:', err);
        }
      }

      const adapter = getAdapter();
      const current = adapter.getBooks();
      const activeDefaults = current.filter(
        (b) => b.isPublicDomain && b.active !== false
      );
      const needsParse = activeDefaults.filter(
        (b) => b.epubUrl && b.chapters.length === 0
      );

      const toFetch: Book[] = [];
      for (const book of needsParse) {
        if (!book.epubUrl) continue;
        const memCached = parsedEpubChaptersCache.get(book.epubUrl);
        if (memCached && memCached.length > 0) continue;

        const idbCached = await offlineDb.getParsedDefaultChapters(book.epubUrl);
        if (idbCached && idbCached.length > 0) {
          parsedEpubChaptersCache.set(book.epubUrl, idbCached);
        } else {
          toFetch.push(book);
        }
      }

      const refreshed = adapter.getBooks().map((b) => {
        if (b.epubUrl && b.chapters.length === 0) {
          const parsed = parsedEpubChaptersCache.get(b.epubUrl);
          if (parsed && parsed.length > 0) {
            return { ...b, chapters: parsed };
          }
        }
        return b;
      });
      adapter.saveBooks(refreshed);

      // Warm uncached bundled EPUBs AFTER Service Worker finishes installing so mobile WebAPK readiness stays fast
      if (isOnline && toFetch.length > 0 && !backgroundWarmScheduled) {
        backgroundWarmScheduled = true;
        void waitForSwIdleBeforeWarm().then(async () => {
          const BATCH_SIZE = 2;
          for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
            const batch = toFetch.slice(i, i + BATCH_SIZE);
            await Promise.all(
              batch.map(async (book) => {
                if (!book.epubUrl || parsedEpubChaptersCache.has(book.epubUrl)) return;
                try {
                  const res = await fetch(book.epubUrl);
                  if (!res.ok) return;
                  const buffer = await res.arrayBuffer();
                  const parsed = await parseEpubArrayBuffer(buffer, book.title);
                  parsedEpubChaptersCache.set(book.epubUrl, parsed.chapters);
                  await offlineDb.saveParsedDefaultChapters(book.epubUrl, parsed.chapters);
                } catch {
                  // Ignore offline/transient warm failures; on-demand hydrateBook handles opens
                }
              })
            );
          }
        });
      }

      return refreshed;
    })().finally(() => {
      hydrateDefaultPromise = null;
    });
    return hydrateDefaultPromise;
  },

  async hydrateBook(bookId: string): Promise<Book[]> {
    const adapter = getAdapter();
    const list = adapter.getBooks();
    const target = list.find((b) => b.id === bookId || (b.slug && b.slug === bookId));
    if (!target || target.chapters.length > 0 || !target.epubUrl) {
      return list;
    }

    if (!parsedEpubChaptersCache.has(target.epubUrl)) {
      const idbCached = await offlineDb.getParsedDefaultChapters(target.epubUrl);
      if (idbCached && idbCached.length > 0) {
        parsedEpubChaptersCache.set(target.epubUrl, idbCached);
      } else {
        try {
          const res = await fetch(target.epubUrl);
          if (res.ok) {
            const buffer = await res.arrayBuffer();
            const parsed = await parseEpubArrayBuffer(buffer, target.title);
            parsedEpubChaptersCache.set(target.epubUrl, parsed.chapters);
            await offlineDb.saveParsedDefaultChapters(target.epubUrl, parsed.chapters);
          }
        } catch (err) {
          console.warn(`[VoxLingua] Could not load book ${target.title}:`, err);
        }
      }
    }

    const parsed = parsedEpubChaptersCache.get(target.epubUrl);
    if (!parsed || parsed.length === 0) return list;

    const updated = list.map((b) =>
      b.id === target.id || (target.slug && b.slug === target.slug) ? { ...b, chapters: parsed } : b
    );
    adapter.saveBooks(updated);
    return updated;
  },

  async importBookFile(file: File): Promise<Book> {
    const cleanName = sanitizeFileName(file.name);
    const lower = cleanName.toLowerCase();
    const ext = ALLOWED_EXTENSIONS.find((e) => lower.endsWith(e));

    if (!ext) {
      throw new Error(
        `Unsupported file format "${cleanName}". Please upload an EPUB, PDF, or TXT file.`
      );
    }

    if (file.size === 0) {
      throw new Error('The selected file is empty (0 bytes).');
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error(
        `File exceeds the 50 MB browser limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`
      );
    }

    const baseTitle =
      cleanName.replace(/\.(epub|pdf|txt)$/i, '').replace(/[_-]+/g, ' ').trim() ||
      'Untitled Book';
    const variants: Array<Book['coverVariant']> = ['blue', 'purple', 'orange', 'indigo'];
    const coverVariant = variants[Math.floor(Math.random() * variants.length)];
    const fileBuffer = await file.arrayBuffer();

    let title = baseTitle;
    let author = 'Local Upload';
    let description = 'Imported from device.';
    let chapters: Chapter[] = [];
    let format: Book['format'] = 'txt';

    if (ext === '.epub') {
      format = 'epub';
      const parsed = await parseEpubArrayBuffer(fileBuffer, baseTitle);
      title = parsed.title;
      author = parsed.author;
      description = parsed.description;
      chapters = parsed.chapters;
    } else if (ext === '.pdf') {
      format = 'pdf';
      const { parsePdfFile } = await import('./parsers/pdfParser');
      const parsed = await parsePdfFile(file, baseTitle);
      title = parsed.title;
      author = parsed.author;
      description = parsed.description;
      chapters = parsed.chapters;
    } else {
      format = 'txt';
      const rawText = new TextDecoder().decode(fileBuffer);
      chapters = splitTxtIntoChapters(rawText, baseTitle);
      description = `Imported TXT document (${chapters.length} ${
        chapters.length === 1 ? 'section' : 'sections'
      }).`;
    }

    const bookId = createId();
    const nowIso = new Date().toISOString();
    const contentType = getMimeTypeForExt(ext);
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    // Cloud persistence when signed into Supabase and online
    if (isOnline && isCloudSyncActive() && supabase && cloudState.userId) {
      const userId = cloudState.userId;
      const safeKey = sanitizeStorageKeySegment(cleanName) || `book${ext}`;
      const storagePath = `${userId}/${bookId}/${safeKey}`;

      const { error: uploadErr } = await supabase.storage
        .from('ebooks')
        .upload(storagePath, file, {
          contentType,
          upsert: false,
        });

      if (uploadErr) {
        throw new Error(`Supabase Storage upload failed: ${uploadErr.message}`);
      }

      const { error: bookErr } = await supabase.from('books').insert({
        id: bookId,
        user_id: userId,
        title,
        author,
        format,
        language: 'Detected from file',
        description,
        cover_variant: coverVariant,
        featured: false,
        is_public_domain: false,
        file_size_bytes: file.size,
        storage_path: storagePath,
      });

      if (bookErr) {
        await supabase.storage.from('ebooks').remove([storagePath]);
        throw new Error(`Database save failed: ${bookErr.message}`);
      }

      const chapterRows = chapters.map((ch, idx) => ({
        book_id: bookId,
        title: ch.title,
        content: ch.content,
        order_index: idx,
      }));

      const { data: savedChapters, error: chErr } = await supabase
        .from('chapters')
        .insert(chapterRows)
        .select('*')
        .order('order_index', { ascending: true });

      if (chErr) {
        await supabase.from('books').delete().eq('id', bookId);
        await supabase.storage.from('ebooks').remove([storagePath]);
        throw new Error(`Failed to save chapters: ${chErr.message}`);
      }

      const cloudChapters: Chapter[] = Array.isArray(savedChapters)
        ? (savedChapters as Array<Record<string, unknown>>).map((row) => ({
            id: String(row.id),
            title: String(row.title),
            content: String(row.content),
            orderIndex: Number(row.order_index ?? 0),
          }))
        : chapters;

      const newBook: Book = {
        id: bookId,
        userId,
        title,
        author,
        format,
        language: 'Detected from file',
        description,
        coverVariant,
        featured: false,
        isPublicDomain: false,
        chapters: cloudChapters,
        createdAt: nowIso,
        fileSizeBytes: file.size,
        storagePath,
      };

      const { chapters: _omit, ...bookMeta } = newBook;
      await offlineDb.saveUploadedBook({
        id: bookId,
        book: bookMeta,
        chapters: cloudChapters,
        fileName: cleanName,
        mimeType: contentType,
        fileBuffer,
        updatedAt: nowIso,
      });
      uploadedBooksCache.set(bookId, newBook);

      const adapter = getAdapter();
      adapter.saveBooks([newBook, ...adapter.getBooks()]);
      return newBook;
    }

    // Device-local IndexedDB storage (offline-ready for guest or offline user)
    const newBook: Book = {
      id: bookId,
      title,
      author,
      format,
      language: 'Detected from file',
      description,
      coverVariant,
      featured: false,
      isPublicDomain: false,
      chapters,
      createdAt: nowIso,
      fileSizeBytes: file.size,
    };

    const { chapters: _omit, ...bookMeta } = newBook;
    await offlineDb.saveUploadedBook({
      id: bookId,
      book: bookMeta,
      chapters,
      fileName: cleanName,
      mimeType: contentType,
      fileBuffer,
      updatedAt: nowIso,
    });
    uploadedBooksCache.set(bookId, newBook);

    const adapter = getAdapter();
    adapter.saveBooks([newBook, ...adapter.getBooks()]);
    return newBook;
  },

  async deleteBook(bookId: string): Promise<Book[]> {
    const adapter = getAdapter();
    const target = adapter.getBooks().find((b) => b.id === bookId);

    if (isCloudSyncActive() && supabase && isUuid(bookId)) {
      if (target?.storagePath) {
        await supabase.storage.from('ebooks').remove([target.storagePath]);
      }
      const { error } = await supabase.from('books').delete().eq('id', bookId);
      if (error) {
        throw new Error(`Could not delete book: ${error.message}`);
      }
    }

    uploadedBooksCache.delete(bookId);
    await offlineDb.deleteUploadedBook(bookId);

    const updated = adapter.getBooks().filter((b) => b.id !== bookId);
    adapter.saveBooks(updated);
    const bookmarks = adapter.getBookmarks().filter((bm) => bm.bookId !== bookId);
    adapter.saveBookmarks(bookmarks);
    return updated;
  },

  async toggleFeatured(bookId: string): Promise<Book[]> {
    const adapter = getAdapter();
    const target = adapter.getBooks().find((b) => b.id === bookId);
    if (!target) return adapter.getBooks();
    const nextFeatured = !target.featured;

    if (isCloudSyncActive() && supabase && isUuid(bookId)) {
      const { error } = await supabase
        .from('books')
        .update({ featured: nextFeatured })
        .eq('id', bookId);
      if (error) {
        throw new Error(`Could not update featured state: ${error.message}`);
      }
    }

    const updated = adapter.getBooks().map((b) =>
      b.id === bookId ? { ...b, featured: nextFeatured } : b
    );
    adapter.saveBooks(updated);
    return updated;
  },

  getProgress(bookId: string): ReadingProgress | undefined {
    return getAdapter().getProgressMap()[bookId];
  },

  getAllProgress(): Record<string, ReadingProgress> {
    return getAdapter().getProgressMap();
  },

  saveProgress(progress: ReadingProgress): void {
    getAdapter().saveProgress(progress);
  },

  getBookmarks(bookId?: string): Bookmark[] {
    const all = getAdapter().getBookmarks();
    return bookId ? all.filter((b) => b.bookId === bookId) : all;
  },

  addBookmark(bookmark: Omit<Bookmark, 'id' | 'createdAt'>): Bookmark[] {
    const adapter = getAdapter();
    const entry: Bookmark = {
      ...bookmark,
      id: createId(),
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...adapter.getBookmarks()];
    adapter.saveBookmarks(next);
    localStorageAdapter.saveBookmarks(next);

    if (isCloudSyncActive() && supabase && cloudState.userId && isUuid(bookmark.bookId)) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        void offlineDb.enqueueSync({
          id: `bm_add:${entry.id}`,
          kind: 'bookmark_add',
          payload: entry,
          createdAt: entry.createdAt,
        });
      } else {
        void supabase
          .from('bookmarks')
          .insert({
            id: entry.id,
            user_id: cloudState.userId,
            book_id: bookmark.bookId,
            chapter_index: bookmark.chapterIndex,
            chapter_title: bookmark.chapterTitle,
            excerpt: bookmark.excerpt,
            note: bookmark.note ?? null,
          })
          .then(({ error }) => {
            if (error) {
              void offlineDb.enqueueSync({
                id: `bm_add:${entry.id}`,
                kind: 'bookmark_add',
                payload: entry,
                createdAt: entry.createdAt,
              });
            }
          });
      }
    }

    return next;
  },

  removeBookmark(bookmarkId: string): Bookmark[] {
    const adapter = getAdapter();
    const next = adapter.getBookmarks().filter((b) => b.id !== bookmarkId);
    adapter.saveBookmarks(next);
    localStorageAdapter.saveBookmarks(next);

    if (isCloudSyncActive() && supabase && cloudState.userId && isUuid(bookmarkId)) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        void offlineDb.enqueueSync({
          id: `bm_del:${bookmarkId}`,
          kind: 'bookmark_del',
          payload: bookmarkId,
          createdAt: new Date().toISOString(),
        });
      } else {
        void supabase
          .from('bookmarks')
          .delete()
          .eq('id', bookmarkId)
          .eq('user_id', cloudState.userId)
          .then(({ error }) => {
            if (error) {
              void offlineDb.enqueueSync({
                id: `bm_del:${bookmarkId}`,
                kind: 'bookmark_del',
                payload: bookmarkId,
                createdAt: new Date().toISOString(),
              });
            }
          });
      }
    }

    return next;
  },
};

// ============================================================================
// Web Speech API (TTS) Service — Sequential Phase Queue & Chunking
// ============================================================================
const MAX_SPEECH_CHUNK_CHARS = 200;

function splitLongSegmentByWords(segment: string, maxChars: number): string[] {
  const words = segment.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
      }
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      chunks.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
        current = '';
      }
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

export function chunkTextForSpeech(text: string, maxChars = MAX_SPEECH_CHUNK_CHARS): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const sentenceParts = cleaned.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [cleaned];
  const phases: string[] = [];

  for (const rawSentence of sentenceParts) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length <= maxChars) {
      phases.push(sentence);
      continue;
    }

    // Split longer sentences/verses at clause boundaries (; : — – ,)
    const clauses = sentence.match(/[^;:—–,]+[;:—–,]?(?:\s|$)|[^;:—–,]+$/g) || [sentence];
    let buffer = '';

    for (const rawClause of clauses) {
      const clause = rawClause.trim();
      if (!clause) continue;

      if (clause.length > maxChars) {
        if (buffer) {
          phases.push(buffer);
          buffer = '';
        }
        phases.push(...splitLongSegmentByWords(clause, maxChars));
      } else if (!buffer) {
        buffer = clause;
      } else if (buffer.length + 1 + clause.length <= maxChars) {
        buffer = `${buffer} ${clause}`;
      } else {
        phases.push(buffer);
        buffer = clause;
      }
    }

    if (buffer) phases.push(buffer);
  }

  return phases.length > 0 ? phases : [cleaned];
}

export function splitIntoSentences(text: string): string[] {
  return chunkTextForSpeech(text, MAX_SPEECH_CHUNK_CHARS);
}

// Keep reference to active utterance to prevent browser GC from dropping onend
let activeUtteranceRef: SpeechSynthesisUtterance | null = null;
let keepAliveTimerId: number | null = null;

function clearKeepAlive(): void {
  if (keepAliveTimerId !== null && typeof window !== 'undefined') {
    window.clearInterval(keepAliveTimerId);
    keepAliveTimerId = null;
  }
}

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

function startDesktopChromeKeepAlive(): void {
  clearKeepAlive();
  if (typeof window === 'undefined' || isMobileBrowser()) return;
  keepAliveTimerId = window.setInterval(() => {
    if (!('speechSynthesis' in window)) {
      clearKeepAlive();
      return;
    }
    const synth = window.speechSynthesis;
    if (synth.speaking && !synth.paused) {
      synth.pause();
      synth.resume();
    } else if (!synth.speaking && !synth.pending) {
      clearKeepAlive();
    }
  }, 10000);
}

export const ttsService = {
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  },

  getDeviceVoices(): SpeechSynthesisVoice[] {
    if (!this.isSupported()) return [];
    return window.speechSynthesis.getVoices();
  },

  findVoiceForLanguage(bcp47: string, preferredURI?: string): SpeechSynthesisVoice | undefined {
    const voices = this.getDeviceVoices();
    if (voices.length === 0) return undefined;
    if (preferredURI) {
      const exact = voices.find((v) => v.voiceURI === preferredURI);
      if (exact) return exact;
    }
    const langPrefix = bcp47.split('-')[0].toLowerCase();
    return (
      voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
      voices[0]
    );
  },

  stop(): void {
    clearKeepAlive();
    activeUtteranceRef = null;
    if (!this.isSupported()) return;
    window.speechSynthesis.cancel();
  },

  pause(): void {
    clearKeepAlive();
    if (!this.isSupported()) return;
    window.speechSynthesis.pause();
  },

  resume(): void {
    if (!this.isSupported()) return;
    window.speechSynthesis.resume();
    startDesktopChromeKeepAlive();
  },

  speakText(
    text: string,
    options: {
      voiceURI?: string;
      lang?: string;
      rate?: number;
      pitch?: number;
      cancelPrevious?: boolean;
      onStart?: () => void;
      onEnd?: () => void;
      onError?: (reason: string) => void;
    }
  ): void {
    if (!this.isSupported()) {
      options.onError?.('Web Speech API is not supported in this browser.');
      return;
    }

    if (options.cancelPrevious !== false) {
      clearKeepAlive();
      window.speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    activeUtteranceRef = utterance;
    const voices = this.getDeviceVoices();

    if (options.voiceURI) {
      const selected = voices.find((v) => v.voiceURI === options.voiceURI);
      if (selected) utterance.voice = selected;
    } else if (options.lang) {
      const matched = this.findVoiceForLanguage(options.lang);
      if (matched) utterance.voice = matched;
    }

    if (options.lang) utterance.lang = options.lang;
    utterance.rate = Math.min(2.0, Math.max(0.5, options.rate ?? 1.0));
    utterance.pitch = Math.min(1.5, Math.max(0.5, options.pitch ?? 1.0));

    let settled = false;

    utterance.onstart = () => {
      startDesktopChromeKeepAlive();
      options.onStart?.();
    };
    utterance.onend = () => {
      if (settled) return;
      settled = true;
      if (activeUtteranceRef === utterance) {
        activeUtteranceRef = null;
      }
      options.onEnd?.();
    };
    utterance.onerror = (ev) => {
      if (settled) return;
      settled = true;
      if (activeUtteranceRef === utterance) {
        activeUtteranceRef = null;
      }
      if (ev.error === 'interrupted' || ev.error === 'canceled') return;
      options.onError?.(`Speech synthesis error: ${ev.error || 'unknown device audio failure'}`);
    };

    window.speechSynthesis.speak(utterance);
  },
};

// ============================================================================
// Translation Service (BYOK Gemini + Optional Groq / OpenRouter Fallback)
// ============================================================================
export interface TranslationResult {
  ok: true;
  translatedText: string;
  provider: 'gemini' | 'groq' | 'openrouter';
  record: TranslationRecord;
}

export interface TranslationError {
  ok: false;
  errorCode: 'MISSING_KEY' | 'OFFLINE' | 'AUTH_ERROR' | 'QUOTA_ERROR' | 'API_ERROR' | 'EMPTY_INPUT';
  message: string;
}

export const translationService = {
  getLanguages(includeDisabled = false): LanguageOption[] {
    const states = getAdapter().getLanguageStates();
    return WORLD_LANGUAGES.map((lang) => ({
      ...lang,
      enabled: states[lang.code] !== undefined ? states[lang.code] : true,
    })).filter((l) => (includeDisabled ? true : l.enabled !== false));
  },

  async toggleLanguage(code: string): Promise<LanguageOption[]> {
    const adapter = getAdapter();
    const states = { ...adapter.getLanguageStates() };
    const current = states[code] !== undefined ? states[code] : true;
    const nextEnabled = !current;
    const langMeta = WORLD_LANGUAGES.find((l) => l.code === code);

    if (isCloudSyncActive() && supabase && langMeta) {
      const { error } = await supabase.from('languages').upsert(
        {
          code: langMeta.code,
          name: langMeta.name,
          native_name: langMeta.nativeName,
          bcp47: langMeta.bcp47,
          lang_group: langMeta.group,
          enabled: nextEnabled,
        },
        { onConflict: 'code' }
      );
      if (error) {
        throw new Error(`Could not update language registry: ${error.message}`);
      }
    }

    states[code] = nextEnabled;
    adapter.saveLanguageStates(states);
    return this.getLanguages(true);
  },

  getHistory(): TranslationRecord[] {
    return getAdapter().getTranslations();
  },

  clearHistory(): void {
    const adapter = getAdapter();
    adapter.saveTranslations([]);
    if (isCloudSyncActive() && supabase && cloudState.userId) {
      void supabase.from('translations').delete().eq('user_id', cloudState.userId);
    }
  },

  async translateText(
    sourceText: string,
    targetLang: LanguageOption,
    sourceContext?: string
  ): Promise<TranslationResult | TranslationError> {
    const trimmed = sourceText.trim();
    if (!trimmed) {
      return {
        ok: false,
        errorCode: 'EMPTY_INPUT',
        message: 'Please enter or select text to translate.',
      };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        ok: false,
        errorCode: 'OFFLINE',
        message: 'Needs internet — you are currently offline. Device-voice reading and playback remain available.',
      };
    }

    const settings = getAdapter().getSettings();
    const { geminiKey, groqKey, openrouterKey, preferredProvider } = settings.apiKeys;

    const cleanGemini = geminiKey.trim();
    const cleanGroq = groqKey.trim();
    const cleanOpenRouter = openrouterKey.trim();

    if (!cleanGemini && !cleanGroq && !cleanOpenRouter) {
      return {
        ok: false,
        errorCode: 'MISSING_KEY',
        message:
          'No API key configured. Paste your free Google Gemini API key (or optional Groq / OpenRouter key) in Settings to run real translations.',
      };
    }

    const order: Array<'gemini' | 'groq' | 'openrouter'> = [
      preferredProvider,
      'gemini',
      'groq',
      'openrouter',
    ].filter((v, i, a) => a.indexOf(v) === i) as Array<'gemini' | 'groq' | 'openrouter'>;

    let lastError: TranslationError | null = null;

    for (const provider of order) {
      if (provider === 'gemini' && cleanGemini) {
        const res = await this.callGeminiDirect(trimmed, targetLang, cleanGemini);
        if (res.ok) {
          const record = this.saveRecord(trimmed, res.text, targetLang, 'gemini', sourceContext);
          return { ok: true, translatedText: res.text, provider: 'gemini', record };
        }
        lastError = res.error;
      }

      if (provider === 'groq' && cleanGroq) {
        const res = await this.callOpenAICompatible(
          'https://api.groq.com/openai/v1/chat/completions',
          'llama-3.3-70b-versatile',
          cleanGroq,
          trimmed,
          targetLang
        );
        if (res.ok) {
          const record = this.saveRecord(trimmed, res.text, targetLang, 'groq', sourceContext);
          return { ok: true, translatedText: res.text, provider: 'groq', record };
        }
        lastError = res.error;
      }

      if (provider === 'openrouter' && cleanOpenRouter) {
        const res = await this.callOpenAICompatible(
          'https://openrouter.ai/api/v1/chat/completions',
          'google/gemini-2.0-flash-001',
          cleanOpenRouter,
          trimmed,
          targetLang
        );
        if (res.ok) {
          const record = this.saveRecord(trimmed, res.text, targetLang, 'openrouter', sourceContext);
          return { ok: true, translatedText: res.text, provider: 'openrouter', record };
        }
        lastError = res.error;
      }
    }

    return (
      lastError || {
        ok: false,
        errorCode: 'API_ERROR',
        message: 'Translation failed across configured providers.',
      }
    );
  },

  async translateLongText(
    sourceText: string,
    targetLang: LanguageOption,
    sourceContext?: string
  ): Promise<TranslationResult | TranslationError> {
    const trimmed = sourceText.trim();
    if (trimmed.length <= 4500) {
      return this.translateText(trimmed, targetLang, sourceContext);
    }

    const lines = trimmed.split(/\n+/);
    const chunks: string[] = [];
    let buf = '';
    for (const line of lines) {
      if (buf.length + line.length + 1 > 4000 && buf.length > 0) {
        chunks.push(buf);
        buf = line;
      } else {
        buf = buf ? `${buf}\n${line}` : line;
      }
    }
    if (buf) chunks.push(buf);

    const translatedParts: string[] = [];
    let usedProvider: 'gemini' | 'groq' | 'openrouter' = 'gemini';

    for (const chunk of chunks) {
      const res = await this.translateText(chunk, targetLang, sourceContext);
      if (!res.ok) {
        return res;
      }
      translatedParts.push(res.translatedText);
      usedProvider = res.provider;
    }

    const combined = translatedParts.join('\n\n');
    const record = this.saveRecord(trimmed, combined, targetLang, usedProvider, sourceContext);
    return {
      ok: true,
      translatedText: combined,
      provider: usedProvider,
      record,
    };
  },

  saveRecord(
    sourceText: string,
    translatedText: string,
    targetLang: LanguageOption,
    provider: 'gemini' | 'groq' | 'openrouter',
    sourceContext?: string
  ): TranslationRecord {
    const adapter = getAdapter();
    const record: TranslationRecord = {
      id: createId(),
      sourceText: sourceText.slice(0, 1200),
      translatedText,
      targetLanguageCode: targetLang.code,
      targetLanguageName: targetLang.name,
      provider,
      sourceContext,
      createdAt: new Date().toISOString(),
    };
    const next = [record, ...adapter.getTranslations()].slice(0, 50);
    adapter.saveTranslations(next);

    if (isCloudSyncActive() && supabase && cloudState.userId) {
      void supabase.from('translations').insert({
        id: record.id,
        user_id: cloudState.userId,
        source_text: record.sourceText,
        translated_text: record.translatedText,
        target_language_code: record.targetLanguageCode,
        target_language_name: record.targetLanguageName,
        provider: record.provider,
        source_context: record.sourceContext ?? null,
      });
    }

    return record;
  },

  async callGeminiDirect(
    text: string,
    targetLang: LanguageOption,
    apiKey: string
  ): Promise<{ ok: true; text: string } | { ok: false; error: TranslationError }> {
    const systemPrompt = `You are a precise literary and scripture translator. Translate the provided text accurately into ${targetLang.name} (${targetLang.nativeName}), preserving tone, paragraph breaks, and natural phrasing. Output ONLY the translated text without commentary or markdown fences.`;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text }] }],
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        const msg = errBody?.error?.message || `HTTP ${response.status}`;
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          return {
            ok: false,
            error: {
              ok: false,
              errorCode: 'AUTH_ERROR',
              message: `Gemini rejected the API key (${msg}). Please verify your key in Settings.`,
            },
          };
        }
        if (response.status === 429) {
          return {
            ok: false,
            error: {
              ok: false,
              errorCode: 'QUOTA_ERROR',
              message: 'Gemini API rate limit or quota reached (429). Wait a moment or add an optional fallback key.',
            },
          };
        }
        return {
          ok: false,
          error: { ok: false, errorCode: 'API_ERROR', message: `Gemini error: ${msg}` },
        };
      }

      const data = await response.json();
      const translated = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!translated) {
        return {
          ok: false,
          error: { ok: false, errorCode: 'API_ERROR', message: 'Gemini returned an empty translation.' },
        };
      }
      return { ok: true, text: translated };
    } catch (err) {
      return {
        ok: false,
        error: {
          ok: false,
          errorCode: 'API_ERROR',
          message: err instanceof Error ? err.message : 'Network error calling Gemini API.',
        },
      };
    }
  },

  async callOpenAICompatible(
    url: string,
    model: string,
    apiKey: string,
    text: string,
    targetLang: LanguageOption
  ): Promise<{ ok: true; text: string } | { ok: false; error: TranslationError }> {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: `Translate the user's text accurately into ${targetLang.name} (${targetLang.nativeName}). Preserve tone and paragraph breaks. Return ONLY the translated text.`,
            },
            { role: 'user', content: text },
          ],
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        const msg = errBody?.error?.message || `HTTP ${response.status}`;
        return {
          ok: false,
          error: {
            ok: false,
            errorCode: response.status === 401 || response.status === 403 ? 'AUTH_ERROR' : 'API_ERROR',
            message: `Fallback provider error (${msg}).`,
          },
        };
      }

      const data = await response.json();
      const translated = data?.choices?.[0]?.message?.content?.trim();
      if (!translated) {
        return {
          ok: false,
          error: { ok: false, errorCode: 'API_ERROR', message: 'Provider returned empty translation.' },
        };
      }
      return { ok: true, text: translated };
    } catch (err) {
      return {
        ok: false,
        error: {
          ok: false,
          errorCode: 'API_ERROR',
          message: err instanceof Error ? err.message : 'Network error calling fallback provider.',
        },
      };
    }
  },
};

// ============================================================================
// Public-Domain Bible Service (Complete Bundled KJV & WEB Offline + API Fallback)
// ============================================================================
type CompactBibleMap = Record<string, Record<string, Array<{ v: number; t: string }>>>;
const bibleBundleCache: Partial<Record<BibleTranslationId, CompactBibleMap>> = {};
const bibleBundlePromises: Partial<Record<BibleTranslationId, Promise<CompactBibleMap | null>>> = {};

async function loadBundledBibleArchive(
  translation: BibleTranslationId
): Promise<CompactBibleMap | null> {
  if (bibleBundleCache[translation]) {
    return bibleBundleCache[translation]!;
  }
  if (bibleBundlePromises[translation]) {
    return bibleBundlePromises[translation]!;
  }

  const promise = (async (): Promise<CompactBibleMap | null> => {
    try {
      const res = await fetch(`/bible/${translation}.zip`);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(buf);
      const jsonFile = zip.file(`${translation}.json`);
      if (!jsonFile) return null;
      const parsed = JSON.parse(await jsonFile.async('text')) as CompactBibleMap;
      bibleBundleCache[translation] = parsed;
      return parsed;
    } catch {
      return null;
    }
  })();

  bibleBundlePromises[translation] = promise;
  return promise;
}

export const bibleService = {
  async fetchChapter(
    translation: BibleTranslationId,
    bookName: string,
    chapter: number
  ): Promise<BibleChapterData> {
    const cacheKey = `${translation}:${bookName.toLowerCase()}:${chapter}`;
    const meta = BIBLE_VERSIONS[translation];

    // 1. Primary: complete bundled KJV & WEB offline archive (/bible/kjv.zip, /bible/web.zip)
    const bundledBible = await loadBundledBibleArchive(translation);
    const bundledVerses = bundledBible?.[bookName]?.[String(chapter)];
    if (Array.isArray(bundledVerses) && bundledVerses.length > 0) {
      return {
        translationId: translation,
        translationName: meta.name,
        publicDomainNotice: meta.publicDomainNotice,
        book: bookName,
        chapter,
        verses: bundledVerses.map((item) => ({
          book: bookName,
          chapter,
          verse: item.v,
          text: item.t,
        })),
        source: 'bundled',
      };
    }

    // 2. Check IndexedDB & localStorage permanent chapter cache
    const idbCached = await offlineDb.getBibleChapter(cacheKey);
    if (idbCached) {
      return { ...idbCached, source: 'cached' };
    }

    const cache = safeReadJSON<Record<string, BibleChapterData>>(STORAGE_KEYS.BIBLE_CACHE, {});
    if (cache[cacheKey]) {
      return { ...cache[cacheKey], source: 'cached' };
    }

    const completeSample = getBundledChapter(translation, bookName, chapter, {
      allowPartial: false,
    });
    if (completeSample) {
      return completeSample;
    }

    // 3. Fallback: bible-api.com (only if bundled archive missed a chapter)
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const partialOffline = getBundledChapter(translation, bookName, chapter, {
        allowPartial: true,
      });
      if (partialOffline) return partialOffline;
      throw new Error(
        `${bookName} ${chapter} (${translation.toUpperCase()}) is unavailable offline.`
      );
    }

    const baseUrl =
      (import.meta.env.VITE_BIBLE_API_URL as string | undefined)?.trim() ||
      'https://bible-api.com';
    const query = encodeURIComponent(`${bookName} ${chapter}`);
    const url = `${baseUrl.replace(/\/+$/, '')}/${query}?translation=${translation}`;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Could not load ${bookName} ${chapter} (${res.status}).`);
      }
      const json = await res.json();
      if (!Array.isArray(json.verses) || json.verses.length === 0) {
        throw new Error(`No verses returned for ${bookName} ${chapter}.`);
      }

      const chapterData: BibleChapterData = {
        translationId: translation,
        translationName: meta.name,
        publicDomainNotice: meta.publicDomainNotice,
        book: bookName,
        chapter,
        verses: json.verses.map((v: { verse: number; text: string }) => ({
          book: bookName,
          chapter,
          verse: v.verse,
          text: String(v.text || '').replace(/\s+/g, ' ').trim(),
        })),
        source: 'api',
      };

      await offlineDb.saveBibleChapter(cacheKey, chapterData);
      cache[cacheKey] = chapterData;
      safeWriteJSON(STORAGE_KEYS.BIBLE_CACHE, cache);
      return chapterData;
    } catch (err) {
      const partialFallback = getBundledChapter(translation, bookName, chapter, {
        allowPartial: true,
      });
      if (partialFallback) return partialFallback;
      throw err;
    }
  },
};

// ============================================================================
// Settings, Export/Import & Admin Service
// ============================================================================
export const settingsService = {
  getSettings(): AppSettings {
    return getAdapter().getSettings();
  },

  saveSettings(settings: AppSettings): void {
    getAdapter().saveSettings(settings);
  },

  exportAllData(includeKeys = false): string {
    const adapter = getAdapter();
    const settings = adapter.getSettings();
    const sanitizedSettings: AppSettings = includeKeys
      ? settings
      : {
          ...settings,
          apiKeys: {
            ...settings.apiKeys,
            geminiKey: '',
            groqKey: '',
            openrouterKey: '',
          },
        };

    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'VoxLingua',
        version: 1,
        books: adapter.getBooks(),
        progress: adapter.getProgressMap(),
        bookmarks: adapter.getBookmarks(),
        translations: adapter.getTranslations(),
        settings: sanitizedSettings,
      },
      null,
      2
    );
  },

  importData(jsonText: string): { booksImported: number; bookmarksImported: number } {
    const adapter = getAdapter();
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error('Invalid JSON backup file.');
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Backup file has an unexpected structure.');
    }

    const data = parsed as Record<string, unknown>;
    if (!Array.isArray(data.books)) {
      throw new Error('Backup file is missing a valid books array.');
    }

    const validBooks = data.books.filter(
      (b): b is Book =>
        typeof b === 'object' &&
        b !== null &&
        typeof (b as Book).id === 'string' &&
        typeof (b as Book).title === 'string' &&
        Array.isArray((b as Book).chapters)
    );

    adapter.saveBooks(validBooks);

    let bookmarksImported = 0;
    if (Array.isArray(data.bookmarks)) {
      const validBookmarks = data.bookmarks.filter(
        (bm): bm is Bookmark =>
          typeof bm === 'object' && bm !== null && typeof (bm as Bookmark).id === 'string'
      );
      adapter.saveBookmarks(validBookmarks);
      bookmarksImported = validBookmarks.length;
    }

    if (data.progress && typeof data.progress === 'object') {
      Object.values(data.progress as Record<string, ReadingProgress>).forEach((p) => {
        if (p && typeof p.bookId === 'string') adapter.saveProgress(p);
      });
    }

    if (Array.isArray(data.translations)) {
      adapter.saveTranslations(data.translations as TranslationRecord[]);
    }

    return { booksImported: validBooks.length, bookmarksImported };
  },

  clearAllData(): void {
    getAdapter().clearAll();
  },

  recordListeningSeconds(seconds: number): void {
    if (seconds > 0) {
      getAdapter().addListenMinutes(seconds / 60);
    }
  },
};

export const adminService = {
  async fetchUsers(): Promise<UserProfile[]> {
    if (!supabase || !isCloudSyncActive()) return [];
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Could not load user profiles: ${error.message}`);
    }
    return (data || []).map((row) => mapProfileRow(row as Record<string, unknown>));
  },

  async setUserRole(userId: string, nextRole: UserRole): Promise<UserProfile> {
    if (!supabase || !isCloudSyncActive()) {
      throw new Error('Admin role updates require an active Supabase admin session.');
    }
    const { data, error } = await supabase
      .from('profiles')
      .update({ role: nextRole })
      .eq('id', userId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Could not update user role.');
    }
    return mapProfileRow(data as Record<string, unknown>);
  },

  getUsageMetrics(): UsageMetrics {
    const adapter = getAdapter();
    const books = adapter
      .getBooks()
      .filter((b) => !b.isPublicDomain || b.active !== false);
    const totalChapters = books.reduce((sum, b) => sum + b.chapters.length, 0);
    const langs = translationService.getLanguages(false);
    return {
      totalBooks: books.length,
      totalChapters,
      totalBookmarks: adapter.getBookmarks().length,
      totalTranslations: adapter.getTranslations().length,
      estimatedListeningMinutes: adapter.getListenMinutes(),
      activeLanguagesCount: langs.length,
    };
  },

  async parseDefaultEpubPreview(file: File): Promise<{
    title: string;
    author: string;
    description: string;
    chapterCount: number;
    chapters: Chapter[];
    fileSizeBytes: number;
  }> {
    if (!file.name.toLowerCase().endsWith('.epub')) {
      throw new Error('Default catalogue books must be valid .epub files.');
    }
    if (file.size === 0) {
      throw new Error('The selected EPUB file is empty.');
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('EPUB exceeds the 50 MB size limit.');
    }
    const baseTitle =
      file.name.replace(/\.epub$/i, '').replace(/[_-]+/g, ' ').trim() ||
      'Untitled Classic';
    const buffer = await file.arrayBuffer();
    const parsed = await parseEpubArrayBuffer(buffer, baseTitle);
    return {
      title: parsed.title,
      author: parsed.author,
      description: parsed.description,
      chapterCount: parsed.chapters.length,
      chapters: parsed.chapters,
      fileSizeBytes: file.size,
    };
  },

  async createDefaultBook(input: {
    epubFile: File;
    coverFile?: File | null;
    title: string;
    author: string;
    translator: string;
    creditLine: string;
    description: string;
    coverVariant?: Book['coverVariant'];
    featured?: boolean;
    active?: boolean;
  }): Promise<Book> {
    if (!supabase || !isCloudSyncActive() || cloudState.profile?.role !== 'admin') {
      throw new Error('Publishing default books requires an active admin session.');
    }

    const preview = await this.parseDefaultEpubPreview(input.epubFile);
    if (preview.chapterCount === 0) {
      throw new Error('No readable chapters were found in the uploaded EPUB.');
    }

    const title = input.title.trim() || preview.title;
    const author = input.author.trim() || preview.author;
    const translator = input.translator.trim();
    const creditLine =
      input.creditLine.trim() ||
      (translator ? `Translated by ${translator} · Public domain` : 'Public domain');
    const description = input.description.trim() || preview.description;
    const slugBase =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'default-book';
    const slug = `pd-${slugBase}-${Date.now().toString(36)}`;
    const epubPath = `${slug}.epub`;

    const { error: epubErr } = await supabase.storage
      .from('default-books')
      .upload(epubPath, input.epubFile, {
        contentType: 'application/epub+zip',
        upsert: false,
      });
    if (epubErr) {
      throw new Error(`Failed to upload shared EPUB to default-books bucket: ${epubErr.message}`);
    }

    const { data: epubPublic } = supabase.storage
      .from('default-books')
      .getPublicUrl(epubPath);
    const epubUrl = epubPublic.publicUrl;

    let coverImageUrl: string | undefined;
    let coverPath: string | null = null;
    if (input.coverFile) {
      const extMatch = input.coverFile.name.toLowerCase().match(/\.(png|jpe?g|webp)$/);
      const ext = extMatch ? extMatch[1] : 'png';
      coverPath = `covers/${slug}.${ext}`;
      const { error: coverErr } = await supabase.storage
        .from('default-books')
        .upload(coverPath, input.coverFile, {
          contentType: input.coverFile.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
          upsert: true,
        });
      if (coverErr) {
        await supabase.storage.from('default-books').remove([epubPath]);
        throw new Error(`Failed to upload cover image: ${coverErr.message}`);
      }
      coverImageUrl = supabase.storage.from('default-books').getPublicUrl(coverPath).data.publicUrl;
    }

    const existingDefaults = cloudState.books.filter((b) => b.isPublicDomain);
    const maxSort = existingDefaults.reduce(
      (max, b) => Math.max(max, b.sortOrder ?? 0),
      0
    );

    const { data: row, error: insertErr } = await supabase
      .from('books')
      .insert({
        user_id: null,
        slug,
        title,
        author,
        translator: translator || null,
        credit_line: creditLine,
        epub_url: epubUrl,
        format: 'epub',
        language: 'English',
        description,
        cover_variant: input.coverVariant || 'blue',
        cover_image_url: coverImageUrl || null,
        featured: input.featured ?? true,
        is_public_domain: true,
        active: input.active ?? true,
        sort_order: maxSort + 1,
        chapter_count: preview.chapterCount,
        file_size_bytes: input.epubFile.size,
        storage_path: epubPath,
      })
      .select('*')
      .single();

    if (insertErr || !row) {
      await supabase.storage
        .from('default-books')
        .remove(coverPath ? [epubPath, coverPath] : [epubPath]);
      throw new Error(insertErr?.message || 'Could not save default book record.');
    }

    parsedEpubChaptersCache.set(epubUrl, preview.chapters);
    await offlineDb.saveParsedDefaultChapters(epubUrl, preview.chapters);

    const created = {
      ...mapSupabaseBookRow(row as Record<string, unknown>),
      chapters: preview.chapters,
    };

    const nextBooks = [...cloudState.books, created];
    cloudState.books = nextBooks;
    saveStoredDefaultCatalogue(nextBooks.filter((b) => b.isPublicDomain));
    return created;
  },

  async updateDefaultBook(
    bookId: string,
    patch: {
      title: string;
      author: string;
      translator: string;
      creditLine: string;
      description: string;
      featured: boolean;
      active: boolean;
      coverFile?: File | null;
      epubFile?: File | null;
    }
  ): Promise<Book[]> {
    if (!supabase || !isCloudSyncActive() || cloudState.profile?.role !== 'admin') {
      throw new Error('Editing default books requires an active admin session.');
    }

    const existing = cloudState.books.find((b) => b.id === bookId);
    if (!existing) throw new Error('Default book not found.');

    const updatePayload: Record<string, unknown> = {
      title: patch.title.trim(),
      author: patch.author.trim(),
      translator: patch.translator.trim() || null,
      credit_line: patch.creditLine.trim() || null,
      description: patch.description.trim(),
      featured: patch.featured,
      active: patch.active,
    };

    let newChapters: Chapter[] | null = null;
    let newEpubUrl: string | undefined;

    if (patch.epubFile) {
      const preview = await this.parseDefaultEpubPreview(patch.epubFile);
      if (preview.chapterCount === 0) {
        throw new Error('No chapters found in replacement EPUB.');
      }
      const slug = existing.slug || `pd-book-${bookId.slice(0, 8)}`;
      const epubPath = `${slug}-${Date.now().toString(36)}.epub`;
      const { error: upErr } = await supabase.storage
        .from('default-books')
        .upload(epubPath, patch.epubFile, {
          contentType: 'application/epub+zip',
          upsert: false,
        });
      if (upErr) throw new Error(`Failed to upload EPUB: ${upErr.message}`);
      newEpubUrl = supabase.storage.from('default-books').getPublicUrl(epubPath).data.publicUrl;
      updatePayload.epub_url = newEpubUrl;
      updatePayload.storage_path = epubPath;
      updatePayload.chapter_count = preview.chapterCount;
      updatePayload.file_size_bytes = patch.epubFile.size;
      newChapters = preview.chapters;
      parsedEpubChaptersCache.set(newEpubUrl, preview.chapters);
      await offlineDb.saveParsedDefaultChapters(newEpubUrl, preview.chapters);
    }

    if (patch.coverFile) {
      const extMatch = patch.coverFile.name.toLowerCase().match(/\.(png|jpe?g|webp)$/);
      const ext = extMatch ? extMatch[1] : 'png';
      const slug = existing.slug || `pd-book-${bookId.slice(0, 8)}`;
      const coverPath = `covers/${slug}-${Date.now().toString(36)}.${ext}`;
      const { error: coverErr } = await supabase.storage
        .from('default-books')
        .upload(coverPath, patch.coverFile, {
          contentType: patch.coverFile.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
          upsert: true,
        });
      if (coverErr) throw new Error(`Failed to upload cover: ${coverErr.message}`);
      updatePayload.cover_image_url = supabase.storage
        .from('default-books')
        .getPublicUrl(coverPath).data.publicUrl;
    }

    const { data: updatedRow, error } = await supabase
      .from('books')
      .update(updatePayload)
      .eq('id', bookId)
      .select('*')
      .single();

    if (error || !updatedRow) {
      throw new Error(error?.message || 'Could not update default book.');
    }

    const mapped = mapSupabaseBookRow(updatedRow as Record<string, unknown>);
    if (newChapters) mapped.chapters = newChapters;
    else mapped.chapters = existing.chapters;

    cloudState.books = cloudState.books.map((b) => (b.id === bookId ? mapped : b));
    saveStoredDefaultCatalogue(cloudState.books.filter((b) => b.isPublicDomain));
    return cloudState.books;
  },

  async toggleDefaultBookActive(bookId: string): Promise<Book[]> {
    if (!supabase || !isCloudSyncActive() || cloudState.profile?.role !== 'admin') {
      throw new Error('Changing catalogue visibility requires an active admin session.');
    }
    const target = cloudState.books.find((b) => b.id === bookId);
    if (!target) return cloudState.books;
    const nextActive = target.active === false;

    const { error } = await supabase
      .from('books')
      .update({ active: nextActive })
      .eq('id', bookId);
    if (error) throw new Error(`Could not update book status: ${error.message}`);

    cloudState.books = cloudState.books.map((b) =>
      b.id === bookId ? { ...b, active: nextActive } : b
    );
    saveStoredDefaultCatalogue(cloudState.books.filter((b) => b.isPublicDomain));
    return cloudState.books;
  },

  async reorderDefaultBook(bookId: string, direction: 'up' | 'down'): Promise<Book[]> {
    if (!supabase || !isCloudSyncActive() || cloudState.profile?.role !== 'admin') {
      throw new Error('Reordering the catalogue requires an active admin session.');
    }
    const defaults = cloudState.books
      .filter((b) => b.isPublicDomain)
      .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    const idx = defaults.findIndex((b) => b.id === bookId);
    if (idx < 0) return cloudState.books;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= defaults.length) return cloudState.books;

    const reordered = [...defaults];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    const updatedDefaults = reordered.map((b, i) => ({
      ...b,
      sortOrder: i + 1,
    }));

    await Promise.all(
      updatedDefaults.map(async (b) => {
        const { error } = await supabase!
          .from('books')
          .update({ sort_order: b.sortOrder })
          .eq('id', b.id);
        if (error) throw new Error(`Failed to reorder ${b.title}: ${error.message}`);
      })
    );

    const nonDefaults = cloudState.books.filter((b) => !b.isPublicDomain);
    cloudState.books = [...nonDefaults, ...updatedDefaults];
    saveStoredDefaultCatalogue(updatedDefaults);
    return cloudState.books;
  },

  async deleteDefaultBook(bookId: string): Promise<Book[]> {
    if (!supabase || !isCloudSyncActive() || cloudState.profile?.role !== 'admin') {
      throw new Error('Deleting default books requires an active admin session.');
    }
    const target = cloudState.books.find((b) => b.id === bookId);
    if (!target) return cloudState.books;

    if (target.storagePath) {
      await supabase.storage.from('default-books').remove([target.storagePath]);
    }
    if (target.coverImageUrl && target.coverImageUrl.includes('/default-books/')) {
      const marker = '/default-books/';
      const pos = target.coverImageUrl.indexOf(marker);
      if (pos >= 0) {
        const coverKey = decodeURIComponent(target.coverImageUrl.slice(pos + marker.length));
        await supabase.storage.from('default-books').remove([coverKey]);
      }
    }

    const { error } = await supabase.from('books').delete().eq('id', bookId);
    if (error) throw new Error(`Could not delete default book: ${error.message}`);

    cloudState.books = cloudState.books.filter((b) => b.id !== bookId);
    saveStoredDefaultCatalogue(cloudState.books.filter((b) => b.isPublicDomain));
    return cloudState.books;
  },
};
