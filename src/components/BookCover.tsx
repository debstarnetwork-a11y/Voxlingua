import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Book } from '../types';

interface BookCoverProps {
  book: Book;
  size?: 'sm' | 'md';
}

function isSafeImageUrl(url?: string): url is string {
  if (!url) return false;
  return /^https?:\/\//i.test(url) || url.startsWith('/');
}

export const BookCover: React.FC<BookCoverProps> = ({ book, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [book.coverImageUrl]);

  const dims = size === 'sm' ? 'h-24 w-[66px]' : 'h-28 w-20';
  const coverGrad =
    book.coverVariant === 'orange'
      ? 'from-orange-500 to-purple-700'
      : book.coverVariant === 'purple'
      ? 'from-purple-700 to-blue-800'
      : book.coverVariant === 'indigo'
      ? 'from-indigo-700 to-blue-600'
      : 'from-blue-700 to-purple-700';

  if (isSafeImageUrl(book.coverImageUrl) && !imgFailed) {
    return (
      <img
        src={book.coverImageUrl}
        alt={`${book.title} cover`}
        referrerPolicy="no-referrer"
        loading={book.coverImageUrl.startsWith('/') ? 'eager' : 'lazy'}
        onError={() => setImgFailed(true)}
        className={`${dims} shrink-0 rounded-lg object-cover border border-slate-200 bg-slate-100 shadow-sm`}
      />
    );
  }

  return (
    <div
      className={`flex ${dims} shrink-0 flex-col justify-between rounded-lg bg-gradient-to-br ${coverGrad} p-2.5 text-white shadow-sm`}
      aria-hidden="true"
    >
      <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-white/80">
        {book.isPublicDomain ? 'Classic' : book.format}
      </span>
      <div>
        <span className="block h-0.5 w-6 bg-orange-400 rounded-full mb-1" />
        <BookOpen className="h-4 w-4 opacity-90" />
      </div>
    </div>
  );
};
