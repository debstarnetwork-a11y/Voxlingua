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
    coverImageUrl: 'https://i.postimg.cc/rK82FySR/Meditations-A-Roman-Sage-at-Sunset.png',
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 1,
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
    coverImageUrl: 'https://i.postimg.cc/MfYkbg87/Aesop-s-Fables-Classic-Animal-Tales.png',
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 2,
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
    coverImageUrl: 'https://i.postimg.cc/CdCVgnfC/The-Art-of-War-Timeless-Strategy.png',
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 3,
    createdAt: '2026-01-14T14:00:00Z',
    chapters: [],
  },
];

export function formatBookChapterCount(book: Book): string {
  const count = book.chapters.length;
  if (count === 0) {
    return book.epubUrl ? 'Loading chapters...' : '0 chapters';
  }
  const allBooks = book.chapters.every((c) => /^Book\s+[IVXLCDM]+/i.test(c.title));
  if (allBooks) {
    return `${count} ${count === 1 ? 'Book' : 'Books'}`;
  }
  if (/fable/i.test(book.title)) {
    return `${count} ${count === 1 ? 'fable' : 'fables'}`;
  }
  return `${count} ${count === 1 ? 'chapter' : 'chapters'}`;
}
