import { Book } from '../types';

export const DEFAULT_PUBLIC_DOMAIN_BOOKS: Book[] = [
  {
    id: 'pd-meditations',
    slug: 'pd-meditations',
    title: 'Meditations',
    author: 'Marcus Aurelius',
    translator: 'George Long',
    creditLine: 'Translated by George Long · Public domain, via Project Gutenberg (#15877)',
    epubUrl: '/books/Meditations-Marcus-Aurelius.epub',
    format: 'epub',
    language: 'English',
    description:
      'Complete 12 Books of personal reflections by Roman Emperor Marcus Aurelius on Stoic philosophy, resilience, clarity of mind, and service to humanity.',
    coverVariant: 'blue',
    coverImageUrl: '/covers/meditations.png',
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 1,
    chapterCount: 12,
    createdAt: '2026-01-10T09:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-aesop',
    slug: 'pd-aesop',
    title: "Aesop's Fables",
    author: 'Aesop',
    translator: 'George Fyler Townsend',
    creditLine: 'Translated by George Fyler Townsend · Public domain, via Project Gutenberg (#21)',
    epubUrl: '/books/Aesops-Fables-Aesop.epub',
    format: 'epub',
    language: 'English',
    description:
      'Complete collection of Aesop’s classic moral fables shared across generations and ready for reading aloud and translating worldwide.',
    coverVariant: 'orange',
    coverImageUrl: '/covers/aesop.png',
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 2,
    chapterCount: 313,
    createdAt: '2026-01-12T10:30:00Z',
    chapters: [],
  },
  {
    id: 'pd-art-of-war',
    slug: 'pd-art-of-war',
    title: 'The Art of War',
    author: 'Sun Tzu',
    translator: 'Lionel Giles',
    creditLine: 'Translated by Lionel Giles · Public domain, via Project Gutenberg (#17405, text only)',
    epubUrl: '/books/The-Art-of-War-Sun-Tzu.epub',
    format: 'epub',
    language: 'English',
    description:
      'Complete 13 chapters of the classical Chinese treatise on strategy, foresight, adaptability, and preparation.',
    coverVariant: 'purple',
    coverImageUrl: '/covers/art-of-war.png',
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 3,
    chapterCount: 13,
    createdAt: '2026-01-14T14:00:00Z',
    chapters: [],
  },
];

export function isBookVisibleInLibrary(book: Book): boolean {
  return !book.isPublicDomain || book.active !== false;
}

export function formatBookChapterCount(book: Book): string {
  const count = book.chapters.length > 0 ? book.chapters.length : (book.chapterCount ?? 0);
  if (count === 0) {
    return book.epubUrl ? 'Loading chapters...' : '0 chapters';
  }
  const allBooks =
    book.chapters.length > 0
      ? book.chapters.every((c) => /^Book\s+[IVXLCDM]+/i.test(c.title))
      : book.slug === 'pd-meditations';
  if (allBooks) {
    return `${count} ${count === 1 ? 'Book' : 'Books'}`;
  }
  if (/fable/i.test(book.title)) {
    return `${count} ${count === 1 ? 'fable' : 'fables'}`;
  }
  return `${count} ${count === 1 ? 'chapter' : 'chapters'}`;
}
