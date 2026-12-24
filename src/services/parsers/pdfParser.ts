import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Chapter } from '../../types';
import { ParsedBookResult } from './epubParser';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

function cleanPdfText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function parsePdfFile(
  file: File,
  fallbackTitle: string
): Promise<ParsedBookResult> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  let title = fallbackTitle;
  let author = 'Unknown Author';

  try {
    const meta = await pdf.getMetadata();
    const info = meta?.info as Record<string, unknown> | undefined;
    if (info?.Title && typeof info.Title === 'string' && info.Title.trim()) {
      title = cleanPdfText(info.Title).slice(0, 140);
    }
    if (info?.Author && typeof info.Author === 'string' && info.Author.trim()) {
      author = cleanPdfText(info.Author).slice(0, 120);
    }
  } catch {
    // Metadata optional
  }

  const totalPages = pdf.numPages;
  const pagesPerChapter = totalPages > 12 ? 5 : 1;
  const chapters: Chapter[] = [];

  let currentTexts: string[] = [];
  let startPage = 1;
  let chapterIdx = 0;

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const lineStrings: string[] = [];
    let currentLine = '';

    for (const item of textContent.items) {
      if ('str' in item) {
        currentLine += item.str;
        if (item.hasEOL) {
          lineStrings.push(currentLine.trim());
          currentLine = '';
        } else {
          currentLine += ' ';
        }
      }
    }
    if (currentLine.trim()) {
      lineStrings.push(currentLine.trim());
    }

    const pageText = cleanPdfText(lineStrings.join('\n'));
    if (pageText) {
      currentTexts.push(pageText);
    }

    const isGroupEnd = pageNum % pagesPerChapter === 0 || pageNum === totalPages;
    if (isGroupEnd && currentTexts.length > 0) {
      const label =
        startPage === pageNum
          ? `Page ${pageNum}`
          : `Pages ${startPage}–${pageNum}`;

      chapters.push({
        id: `pdf-ch-${chapterIdx}-${Date.now()}`,
        title: label,
        content: currentTexts.join('\n\n'),
        orderIndex: chapterIdx,
      });
      chapterIdx++;
      currentTexts = [];
      startPage = pageNum + 1;
    } else if (isGroupEnd) {
      startPage = pageNum + 1;
    }
  }

  if (chapters.length === 0) {
    throw new Error('No extractable text found in this PDF. Scanned image-only PDFs require OCR before reading.');
  }

  return {
    title,
    author,
    description: `Imported PDF document (${totalPages} pages).`,
    chapters,
  };
}
