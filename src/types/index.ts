export type AppRoute =
  | 'home'
  | 'library'
  | 'reader'
  | 'translate'
  | 'bible'
  | 'settings'
  | 'admin';

export type BookFormat = 'epub' | 'pdf' | 'txt' | 'builtin';

export type ReaderTheme = 'light' | 'dark' | 'sepia';

export type BibleTranslationId = 'kjv' | 'web';

export type UserRole = 'member' | 'admin';

export interface Chapter {
  id: string;
  title: string;
  content: string;
  orderIndex: number;
}

export interface Book {
  id: string;
  userId?: string | null;
  slug?: string | null;
  title: string;
  author: string;
  translator?: string;
  creditLine?: string;
  epubUrl?: string;
  format: BookFormat;
  language: string;
  description: string;
  coverVariant: 'blue' | 'purple' | 'orange' | 'indigo';
  coverImageUrl?: string;
  categories?: string[];
  searchableWorks?: string[];
  featured: boolean;
  isPublicDomain?: boolean;
  active?: boolean;
  sortOrder?: number;
  chapterCount?: number;
  chapters: Chapter[];
  createdAt: string;
  fileSizeBytes?: number;
  storagePath?: string | null;
}

export interface ReadingProgress {
  bookId: string;
  chapterIndex: number;
  sentenceIndex: number;
  scrollPercent: number;
  overallPercent: number;
  updatedAt: string;
}

export interface Bookmark {
  id: string;
  bookId: string;
  chapterIndex: number;
  chapterTitle: string;
  excerpt: string;
  note?: string;
  createdAt: string;
}

export interface TranslationRecord {
  id: string;
  sourceText: string;
  translatedText: string;
  targetLanguageCode: string;
  targetLanguageName: string;
  provider: 'gemini' | 'groq' | 'openrouter';
  sourceContext?: string;
  createdAt: string;
}

export type LanguageGroup = 'major' | 'global' | 'nigerian';

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  bcp47: string;
  group: LanguageGroup;
  enabled?: boolean;
}

export interface ApiKeysConfig {
  geminiKey: string;
  groqKey: string;
  openrouterKey: string;
  preferredProvider: 'gemini' | 'groq' | 'openrouter';
}

export type VoiceRole = 'narrator' | 'jesus' | 'dialogue';

export interface VoiceRoleSettings {
  narratorURI: string;
  jesusURI: string;
  dialogueURI: string;
}

export interface SpeechPhase {
  text: string;
  role: VoiceRole;
}

export const LIBRARY_CATEGORIES = [
  'JAMB Literature',
  'Drama/Shakespeare',
  'Poetry',
  'Classics',
  'Philosophy',
  'Ancient & Classic Philosophers',
  'Writing & Creativity',
  'Fiction',
  'Mystery',
  'Romance',
  'Adventure',
  'Horror/Gothic',
  'Children',
  'Nonfiction',
  'Biography',
  'History',
  'Science',
  'Religion & Spirituality',
  'Self-Development',
  'My Uploads',
] as const;

export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

export interface AppSettings {
  apiKeys: ApiKeysConfig;
  defaultVoiceURI: string;
  defaultTargetLanguageCode: string;
  readerTheme: ReaderTheme;
  readerFontSize: number;
  speechRate: number;
  speechPitch: number;
  bibleTranslation: BibleTranslationId;
  characterVoicesEnabled: boolean;
  voiceRoles: VoiceRoleSettings;
  keepScreenAwake: boolean;
}

export interface BibleBookMeta {
  id: string;
  name: string;
  testament: 'OT' | 'NT';
  chapters: number;
}

export interface BibleVerse {
  book: string;
  chapter: number;
  verse: number;
  text: string;
}

export interface BibleChapterData {
  translationId: BibleTranslationId;
  translationName: string;
  publicDomainNotice: string;
  book: string;
  chapter: number;
  verses: BibleVerse[];
  source: 'bundled' | 'api' | 'cached';
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  preferredLanguage: string;
  defaultVoiceURI: string;
  readerTheme: ReaderTheme;
  readerFontSize: number;
  speechRate: number;
  speechPitch: number;
  bibleTranslation: BibleTranslationId;
  listeningMinutes: number;
  createdAt: string;
  updatedAt?: string;
}

export interface UsageMetrics {
  totalBooks: number;
  totalChapters: number;
  totalBookmarks: number;
  totalTranslations: number;
  estimatedListeningMinutes: number;
  activeLanguagesCount: number;
}

export interface AuthSessionInfo {
  userId: string;
  email: string;
  profile: UserProfile | null;
}
