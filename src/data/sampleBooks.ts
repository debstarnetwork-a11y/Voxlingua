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
    coverImageUrl: '/covers/meditations.jpg',
    categories: ['Classics', 'Philosophy', 'Nonfiction', 'Self-Development', 'Religion & Spirituality'],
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
    coverImageUrl: '/covers/aesop.jpg',
    categories: ['Classics', 'Fiction', 'Children', 'Philosophy'],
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
    coverImageUrl: '/covers/art-of-war.jpg',
    categories: ['Classics', 'Philosophy', 'Nonfiction', 'History', 'Self-Development'],
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 3,
    chapterCount: 13,
    createdAt: '2026-01-14T14:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-pride-and-prejudice',
    slug: 'pd-pride-and-prejudice',
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    creditLine: 'Public domain edition, via Project Gutenberg (#1342)',
    epubUrl: '/books/Pride-and-Prejudice-Jane-Austen.epub',
    format: 'epub',
    language: 'English',
    description:
      'Jane Austen’s beloved novel of wit, family dynamics, social expectations, and enduring affection between Elizabeth Bennet and Fitzwilliam Darcy.',
    coverVariant: 'blue',
    coverImageUrl: '/covers/pride-and-prejudice.jpg',
    categories: ['Classics', 'Fiction', 'Romance'],
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 4,
    chapterCount: 61,
    createdAt: '2026-02-01T09:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-sherlock-holmes',
    slug: 'pd-sherlock-holmes',
    title: 'The Adventures of Sherlock Holmes',
    author: 'Arthur Conan Doyle',
    creditLine: 'Public domain edition, via Project Gutenberg (#1661)',
    epubUrl: '/books/Adventures-of-Sherlock-Holmes-Doyle.epub',
    format: 'epub',
    language: 'English',
    description:
      'All twelve classic detective stories featuring Sherlock Holmes and Dr. John Watson solving mysteries in Victorian London.',
    coverVariant: 'indigo',
    coverImageUrl: '/covers/sherlock-holmes.jpg',
    categories: ['Classics', 'Fiction', 'Mystery', 'Adventure'],
    featured: false,
    isPublicDomain: true,
    active: true,
    sortOrder: 5,
    chapterCount: 12,
    createdAt: '2026-02-02T09:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-alice-wonderland',
    slug: 'pd-alice-wonderland',
    title: "Alice's Adventures in Wonderland",
    author: 'Lewis Carroll',
    creditLine: 'Public domain edition, via Project Gutenberg (#11)',
    epubUrl: '/books/Alices-Adventures-in-Wonderland-Carroll.epub',
    format: 'epub',
    language: 'English',
    description:
      'Alice tumbles down a rabbit-hole into a whimsical world of riddles, unforgettable characters, and imaginative adventures.',
    coverVariant: 'orange',
    coverImageUrl: '/covers/alice-wonderland.jpg',
    categories: ['Classics', 'Fiction', 'Children', 'Adventure'],
    featured: false,
    isPublicDomain: true,
    active: true,
    sortOrder: 6,
    chapterCount: 12,
    createdAt: '2026-02-03T09:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-frankenstein',
    slug: 'pd-frankenstein',
    title: 'Frankenstein',
    author: 'Mary Shelley',
    creditLine: 'Public domain edition (1818/1831), via Project Gutenberg (#84)',
    epubUrl: '/books/Frankenstein-Mary-Shelley.epub',
    format: 'epub',
    language: 'English',
    description:
      'Mary Shelley’s pioneering Gothic science-fiction masterpiece examining ambition, responsibility, and the fate of Victor Frankenstein’s creation.',
    coverVariant: 'purple',
    coverImageUrl: '/covers/frankenstein.jpg',
    categories: ['Classics', 'Fiction', 'Horror/Gothic', 'Science'],
    featured: false,
    isPublicDomain: true,
    active: true,
    sortOrder: 7,
    chapterCount: 28,
    createdAt: '2026-02-04T09:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-antony-and-cleopatra',
    slug: 'pd-antony-and-cleopatra',
    title: 'Antony and Cleopatra',
    author: 'William Shakespeare',
    creditLine: 'Current JAMB literature set text · Public domain edition, via Project Gutenberg (#1534)',
    epubUrl: '/books/Antony-and-Cleopatra-Shakespeare.epub',
    format: 'epub',
    language: 'English',
    description:
      'Shakespeare’s sweeping tragedy of power, loyalty, and passion across Rome and Alexandria — complete 5-act text for study and audio listening.',
    coverVariant: 'purple',
    coverImageUrl: '/covers/antony-and-cleopatra.jpg',
    categories: ['JAMB Literature', 'Drama/Shakespeare', 'Classics', 'History'],
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 8,
    chapterCount: 42,
    createdAt: '2026-02-05T09:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-hamlet',
    slug: 'pd-hamlet',
    title: 'Hamlet',
    author: 'William Shakespeare',
    creditLine: 'Public domain edition, via Project Gutenberg (#1524)',
    epubUrl: '/books/Hamlet-Shakespeare.epub',
    format: 'epub',
    language: 'English',
    description:
      'The complete Tragedy of Hamlet, Prince of Denmark — Shakespeare’s landmark drama of conscience, duty, betrayal, and destiny.',
    coverVariant: 'blue',
    coverImageUrl: '/covers/hamlet.jpg',
    categories: ['Drama/Shakespeare', 'Classics'],
    featured: false,
    isPublicDomain: true,
    active: true,
    sortOrder: 9,
    chapterCount: 20,
    createdAt: '2026-02-06T09:00:00Z',
    chapters: [],
  },
  {
    id: 'pd-jamb-poetry',
    slug: 'pd-jamb-poetry',
    title: 'JAMB Poetry Mini-Collection',
    author: 'Lord Byron & Geoffrey Chaucer',
    creditLine:
      'Public domain via Project Gutenberg: "She Walks in Beauty" (#19221) & "The Nun’s Priest’s Tale" (#2383)',
    epubUrl: '/books/JAMB-Poetry-Mini-Collection.epub',
    format: 'epub',
    language: 'English',
    description:
      'Verified public-domain poetry study collection pairing Lord Byron’s "She Walks in Beauty" with Geoffrey Chaucer’s "The Nun’s Priest’s Prologue & Tale".',
    coverVariant: 'indigo',
    coverImageUrl: '/covers/jamb-poetry.png',
    categories: ['JAMB Literature', 'Poetry', 'Classics'],
    featured: true,
    isPublicDomain: true,
    active: true,
    sortOrder: 10,
    chapterCount: 3,
    createdAt: '2026-02-07T09:00:00Z',
    chapters: [],
  },
];

export function isBookVisibleInLibrary(book: Book): boolean {
  return !book.isPublicDomain || book.active !== false;
}

export function getBookCategories(book: Book): string[] {
  if (Array.isArray(book.categories) && book.categories.length > 0) {
    return book.categories;
  }
  if (!book.isPublicDomain) {
    return ['My Uploads'];
  }
  return ['Classics'];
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
  if (book.slug === 'pd-antony-and-cleopatra' || book.slug === 'pd-hamlet') {
    return `${count} ${count === 1 ? 'scene' : 'scenes'}`;
  }
  if (book.slug === 'pd-sherlock-holmes') {
    return `${count} ${count === 1 ? 'story' : 'stories'}`;
  }
  if (book.slug === 'pd-jamb-poetry') {
    return `${count} ${count === 1 ? 'section' : 'sections'}`;
  }
  return `${count} ${count === 1 ? 'chapter' : 'chapters'}`;
}
