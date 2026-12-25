import { BibleBookMeta, BibleChapterData, BibleTranslationId, BibleVerse } from '../types';

export const BIBLE_VERSIONS: Record<
  BibleTranslationId,
  { id: BibleTranslationId; name: string; shortName: string; year: string; publicDomainNotice: string }
> = {
  kjv: {
    id: 'kjv',
    name: 'King James Version (KJV)',
    shortName: 'KJV',
    year: '1769',
    publicDomainNotice: 'Public Domain — 1769 Standard Oxford Edition (worldwide except Crown copyright in UK).',
  },
  web: {
    id: 'web',
    name: 'World English Bible (WEB)',
    shortName: 'WEB',
    year: '2000–2024',
    publicDomainNotice: 'Public Domain — Dedicated freely to the public domain by Rainbow Missions. No copyright restrictions.',
  },
};

export const BIBLE_BOOKS: BibleBookMeta[] = [
  // Old Testament (39)
  { id: 'genesis', name: 'Genesis', testament: 'OT', chapters: 50 },
  { id: 'exodus', name: 'Exodus', testament: 'OT', chapters: 40 },
  { id: 'leviticus', name: 'Leviticus', testament: 'OT', chapters: 27 },
  { id: 'numbers', name: 'Numbers', testament: 'OT', chapters: 36 },
  { id: 'deuteronomy', name: 'Deuteronomy', testament: 'OT', chapters: 34 },
  { id: 'joshua', name: 'Joshua', testament: 'OT', chapters: 24 },
  { id: 'judges', name: 'Judges', testament: 'OT', chapters: 21 },
  { id: 'ruth', name: 'Ruth', testament: 'OT', chapters: 4 },
  { id: '1 samuel', name: '1 Samuel', testament: 'OT', chapters: 31 },
  { id: '2 samuel', name: '2 Samuel', testament: 'OT', chapters: 24 },
  { id: '1 kings', name: '1 Kings', testament: 'OT', chapters: 22 },
  { id: '2 kings', name: '2 Kings', testament: 'OT', chapters: 25 },
  { id: '1 chronicles', name: '1 Chronicles', testament: 'OT', chapters: 29 },
  { id: '2 chronicles', name: '2 Chronicles', testament: 'OT', chapters: 36 },
  { id: 'ezra', name: 'Ezra', testament: 'OT', chapters: 10 },
  { id: 'nehemiah', name: 'Nehemiah', testament: 'OT', chapters: 13 },
  { id: 'esther', name: 'Esther', testament: 'OT', chapters: 10 },
  { id: 'job', name: 'Job', testament: 'OT', chapters: 42 },
  { id: 'psalms', name: 'Psalms', testament: 'OT', chapters: 150 },
  { id: 'proverbs', name: 'Proverbs', testament: 'OT', chapters: 31 },
  { id: 'ecclesiastes', name: 'Ecclesiastes', testament: 'OT', chapters: 12 },
  { id: 'song of solomon', name: 'Song of Solomon', testament: 'OT', chapters: 8 },
  { id: 'isaiah', name: 'Isaiah', testament: 'OT', chapters: 66 },
  { id: 'jeremiah', name: 'Jeremiah', testament: 'OT', chapters: 52 },
  { id: 'lamentations', name: 'Lamentations', testament: 'OT', chapters: 5 },
  { id: 'ezekiel', name: 'Ezekiel', testament: 'OT', chapters: 48 },
  { id: 'daniel', name: 'Daniel', testament: 'OT', chapters: 12 },
  { id: 'hosea', name: 'Hosea', testament: 'OT', chapters: 14 },
  { id: 'joel', name: 'Joel', testament: 'OT', chapters: 3 },
  { id: 'amos', name: 'Amos', testament: 'OT', chapters: 9 },
  { id: 'obadiah', name: 'Obadiah', testament: 'OT', chapters: 1 },
  { id: 'jonah', name: 'Jonah', testament: 'OT', chapters: 4 },
  { id: 'micah', name: 'Micah', testament: 'OT', chapters: 7 },
  { id: 'nahum', name: 'Nahum', testament: 'OT', chapters: 3 },
  { id: 'habakkuk', name: 'Habakkuk', testament: 'OT', chapters: 3 },
  { id: 'zephaniah', name: 'Zephaniah', testament: 'OT', chapters: 3 },
  { id: 'haggai', name: 'Haggai', testament: 'OT', chapters: 2 },
  { id: 'zechariah', name: 'Zechariah', testament: 'OT', chapters: 14 },
  { id: 'malachi', name: 'Malachi', testament: 'OT', chapters: 4 },

  // New Testament (27)
  { id: 'matthew', name: 'Matthew', testament: 'NT', chapters: 28 },
  { id: 'mark', name: 'Mark', testament: 'NT', chapters: 16 },
  { id: 'luke', name: 'Luke', testament: 'NT', chapters: 24 },
  { id: 'john', name: 'John', testament: 'NT', chapters: 21 },
  { id: 'acts', name: 'Acts', testament: 'NT', chapters: 28 },
  { id: 'romans', name: 'Romans', testament: 'NT', chapters: 16 },
  { id: '1 corinthians', name: '1 Corinthians', testament: 'NT', chapters: 16 },
  { id: '2 corinthians', name: '2 Corinthians', testament: 'NT', chapters: 13 },
  { id: 'galatians', name: 'Galatians', testament: 'NT', chapters: 6 },
  { id: 'ephesians', name: 'Ephesians', testament: 'NT', chapters: 6 },
  { id: 'philippians', name: 'Philippians', testament: 'NT', chapters: 4 },
  { id: 'colossians', name: 'Colossians', testament: 'NT', chapters: 4 },
  { id: '1 thessalonians', name: '1 Thessalonians', testament: 'NT', chapters: 5 },
  { id: '2 thessalonians', name: '2 Thessalonians', testament: 'NT', chapters: 3 },
  { id: '1 timothy', name: '1 Timothy', testament: 'NT', chapters: 6 },
  { id: '2 timothy', name: '2 Timothy', testament: 'NT', chapters: 4 },
  { id: 'titus', name: 'Titus', testament: 'NT', chapters: 3 },
  { id: 'philemon', name: 'Philemon', testament: 'NT', chapters: 1 },
  { id: 'hebrews', name: 'Hebrews', testament: 'NT', chapters: 13 },
  { id: 'james', name: 'James', testament: 'NT', chapters: 5 },
  { id: '1 peter', name: '1 Peter', testament: 'NT', chapters: 5 },
  { id: '2 peter', name: '2 Peter', testament: 'NT', chapters: 3 },
  { id: '1 john', name: '1 John', testament: 'NT', chapters: 5 },
  { id: '2 john', name: '2 John', testament: 'NT', chapters: 1 },
  { id: '3 john', name: '3 John', testament: 'NT', chapters: 1 },
  { id: 'jude', name: 'Jude', testament: 'NT', chapters: 1 },
  { id: 'revelation', name: 'Revelation', testament: 'NT', chapters: 22 },
];

export const BUNDLED_BIBLE_CHAPTERS: Record<string, BibleVerse[]> = {
  'kjv:Psalms:23': [
    { book: 'Psalms', chapter: 23, verse: 1, text: 'The LORD is my shepherd; I shall not want.' },
    { book: 'Psalms', chapter: 23, verse: 2, text: 'He maketh me to lie down in green pastures: he leadeth me beside the still waters.' },
    { book: 'Psalms', chapter: 23, verse: 3, text: 'He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.' },
    { book: 'Psalms', chapter: 23, verse: 4, text: 'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.' },
    { book: 'Psalms', chapter: 23, verse: 5, text: 'Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.' },
    { book: 'Psalms', chapter: 23, verse: 6, text: 'Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.' },
  ],
  'web:Psalms:23': [
    { book: 'Psalms', chapter: 23, verse: 1, text: 'Yahweh is my shepherd; I shall lack nothing.' },
    { book: 'Psalms', chapter: 23, verse: 2, text: 'He makes me lie down in green pastures. He leads me beside still waters.' },
    { book: 'Psalms', chapter: 23, verse: 3, text: 'He restores my soul. He guides me in the paths of righteousness for his name’s sake.' },
    { book: 'Psalms', chapter: 23, verse: 4, text: 'Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me. Your rod and your staff, they comfort me.' },
    { book: 'Psalms', chapter: 23, verse: 5, text: 'You prepare a table before me in the presence of my enemies. You anoint my head with oil. My cup runs over.' },
    { book: 'Psalms', chapter: 23, verse: 6, text: 'Surely goodness and loving kindness shall follow me all the days of my life, and I will dwell in Yahweh’s house forever.' },
  ],
  'kjv:Genesis:1': [
    { book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning God created the heaven and the earth.' },
    { book: 'Genesis', chapter: 1, verse: 2, text: 'And the earth was without form, and void; and darkness was upon the face of the deep. And the Spirit of God moved upon the face of the waters.' },
    { book: 'Genesis', chapter: 1, verse: 3, text: 'And God said, Let there be light: and there was light.' },
    { book: 'Genesis', chapter: 1, verse: 4, text: 'And God saw the light, that it was good: and God divided the light from the darkness.' },
    { book: 'Genesis', chapter: 1, verse: 5, text: 'And God called the light Day, and the darkness he called Night. And the evening and the morning were the first day.' },
  ],
  'web:Genesis:1': [
    { book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning, God created the heavens and the earth.' },
    { book: 'Genesis', chapter: 1, verse: 2, text: 'The earth was formless and empty. Darkness was on the surface of the deep and God’s Spirit was hovering over the surface of the waters.' },
    { book: 'Genesis', chapter: 1, verse: 3, text: 'God said, “Let there be light,” and there was light.' },
    { book: 'Genesis', chapter: 1, verse: 4, text: 'God saw the light, and saw that it was good. God divided the light from the darkness.' },
    { book: 'Genesis', chapter: 1, verse: 5, text: 'God called the light “day”, and the darkness he called “night”. There was evening and there was morning, the first day.' },
  ],
  'kjv:John:1': [
    { book: 'John', chapter: 1, verse: 1, text: 'In the beginning was the Word, and the Word was with God, and the Word was God.' },
    { book: 'John', chapter: 1, verse: 2, text: 'The same was in the beginning with God.' },
    { book: 'John', chapter: 1, verse: 3, text: 'All things were made by him; and without him was not any thing made that was made.' },
    { book: 'John', chapter: 1, verse: 4, text: 'In him was life; and the life was the light of men.' },
    { book: 'John', chapter: 1, verse: 5, text: 'And the light shineth in darkness; and the darkness comprehended it not.' },
  ],
  'web:John:1': [
    { book: 'John', chapter: 1, verse: 1, text: 'In the beginning was the Word, and the Word was with God, and the Word was God.' },
    { book: 'John', chapter: 1, verse: 2, text: 'The same was in the beginning with God.' },
    { book: 'John', chapter: 1, verse: 3, text: 'All things were made through him. Without him, nothing was made that has been made.' },
    { book: 'John', chapter: 1, verse: 4, text: 'In him was life, and the life was the light of men.' },
    { book: 'John', chapter: 1, verse: 5, text: 'The light shines in the darkness, and the darkness hasn’t overcome it.' },
  ],
  'kjv:1 Corinthians:13': [
    { book: '1 Corinthians', chapter: 13, verse: 1, text: 'Though I speak with the tongues of men and of angels, and have not charity, I am become as sounding brass, or a tinkling cymbal.' },
    { book: '1 Corinthians', chapter: 13, verse: 4, text: 'Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up,' },
    { book: '1 Corinthians', chapter: 13, verse: 7, text: 'Beareth all things, believeth all things, hopeth all things, endureth all things.' },
    { book: '1 Corinthians', chapter: 13, verse: 13, text: 'And now abideth faith, hope, charity, these three; but the greatest of these is charity.' },
  ],
  'web:1 Corinthians:13': [
    { book: '1 Corinthians', chapter: 13, verse: 1, text: 'If I speak with the languages of men and of angels, but don’t have love, I have become sounding brass or a clanging cymbal.' },
    { book: '1 Corinthians', chapter: 13, verse: 4, text: 'Love is patient and is kind. Love doesn’t envy. Love doesn’t brag, is not proud,' },
    { book: '1 Corinthians', chapter: 13, verse: 7, text: 'bears all things, believes all things, hopes all things, and endures all things.' },
    { book: '1 Corinthians', chapter: 13, verse: 13, text: 'But now faith, hope, and love remain—these three. The greatest of these is love.' },
  ],
  'kjv:Proverbs:3': [
    { book: 'Proverbs', chapter: 3, verse: 5, text: 'Trust in the LORD with all thine heart; and lean not unto thine own understanding.' },
    { book: 'Proverbs', chapter: 3, verse: 6, text: 'In all thy ways acknowledge him, and he shall direct thy paths.' },
  ],
  'web:Proverbs:3': [
    { book: 'Proverbs', chapter: 3, verse: 5, text: 'Trust in Yahweh with all your heart, and don’t lean on your own understanding.' },
    { book: 'Proverbs', chapter: 3, verse: 6, text: 'In all your ways acknowledge him, and he will make your paths straight.' },
  ],
};

export interface DailyVerseEntry {
  reference: string;
  book: string;
  chapter: number;
  verse: number;
  kjv: string;
  web: string;
}

export const DAILY_VERSES: DailyVerseEntry[] = [
  {
    reference: 'Psalms 23:1',
    book: 'Psalms',
    chapter: 23,
    verse: 1,
    kjv: 'The LORD is my shepherd; I shall not want.',
    web: 'Yahweh is my shepherd; I shall lack nothing.',
  },
  {
    reference: 'Proverbs 3:5–6',
    book: 'Proverbs',
    chapter: 3,
    verse: 5,
    kjv: 'Trust in the LORD with all thine heart; and lean not unto thine own understanding. In all thy ways acknowledge him, and he shall direct thy paths.',
    web: 'Trust in Yahweh with all your heart, and don’t lean on your own understanding. In all your ways acknowledge him, and he will make your paths straight.',
  },
  {
    reference: 'John 1:5',
    book: 'John',
    chapter: 1,
    verse: 5,
    kjv: 'And the light shineth in darkness; and the darkness comprehended it not.',
    web: 'The light shines in the darkness, and the darkness hasn’t overcome it.',
  },
  {
    reference: '1 Corinthians 13:13',
    book: '1 Corinthians',
    chapter: 13,
    verse: 13,
    kjv: 'And now abideth faith, hope, charity, these three; but the greatest of these is charity.',
    web: 'But now faith, hope, and love remain—these three. The greatest of these is love.',
  },
  {
    reference: 'Philippians 4:6–7',
    book: 'Philippians',
    chapter: 4,
    verse: 6,
    kjv: 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.',
    web: 'In nothing be anxious, but in everything, by prayer and petition with thanksgiving, let your requests be made known to God.',
  },
];

export function getDailyVerse(translation: BibleTranslationId): {
  reference: string;
  book: string;
  chapter: number;
  text: string;
  translationName: string;
} {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now.getTime() - start.getTime();
  const dayOfYear = Math.floor(diff / (1000 * 60 * 60 * 24));
  const entry = DAILY_VERSES[dayOfYear % DAILY_VERSES.length];
  return {
    reference: entry.reference,
    book: entry.book,
    chapter: entry.chapter,
    text: entry[translation],
    translationName: BIBLE_VERSIONS[translation].name,
  };
}

export const COMPLETE_BUNDLED_CHAPTER_KEYS = new Set<string>([
  'kjv:Psalms:23',
  'web:Psalms:23',
]);

export function getBundledChapter(
  translation: BibleTranslationId,
  bookName: string,
  chapter: number,
  options?: { allowPartial?: boolean }
): BibleChapterData | null {
  const key = `${translation}:${bookName}:${chapter}`;
  if (!options?.allowPartial && !COMPLETE_BUNDLED_CHAPTER_KEYS.has(key)) {
    return null;
  }
  const verses = BUNDLED_BIBLE_CHAPTERS[key];
  if (!verses) return null;
  const meta = BIBLE_VERSIONS[translation];
  return {
    translationId: translation,
    translationName: meta.name,
    publicDomainNotice: meta.publicDomainNotice,
    book: bookName,
    chapter,
    verses,
    source: 'bundled',
  };
}
