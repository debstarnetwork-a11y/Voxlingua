import JSZip from 'jszip';
import { Chapter } from '../../types';

export interface ParsedBookResult {
  title: string;
  author: string;
  description: string;
  chapters: Chapter[];
}

function sanitizePlainText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractTextFromHtmlString(html: string): { title: string; text: string } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove executable or non-content tags strictly
  doc
    .querySelectorAll('script, style, noscript, iframe, object, embed, svg, meta, link')
    .forEach((el) => el.remove());

  const headingEl = doc.querySelector('h1, h2, h3, title');
  const title = sanitizePlainText(headingEl?.textContent || '');

  const blocks = Array.from(
    doc.body ? doc.body.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, div') : []
  );

  // Extract clean paragraphs without duplicating nested div/p text
  const paragraphs: string[] = [];
  if (blocks.length > 0) {
    for (const el of blocks) {
      if (el.tagName === 'DIV' && el.querySelector('p, h1, h2, h3, h4, li, blockquote')) {
        continue;
      }
      const txt = sanitizePlainText(el.textContent || '');
      if (txt && txt.length > 0) {
        paragraphs.push(txt);
      }
    }
  }

  const text =
    paragraphs.length > 0
      ? paragraphs.join('\n\n')
      : sanitizePlainText(doc.body?.textContent || '');

  return { title, text };
}

function resolveRelativePath(baseDir: string, relativePath: string): string {
  const cleanRel = relativePath.split('#')[0].split('?')[0];
  if (!baseDir) return cleanRel.replace(/^\/+/, '');
  const parts = (baseDir + '/' + cleanRel).split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

export async function parseEpubFile(
  file: File,
  fallbackTitle: string
): Promise<ParsedBookResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  let title = fallbackTitle;
  let author = 'Unknown Author';
  let description = 'Imported EPUB book.';
  const chapterPaths: string[] = [];

  const containerEntry = zip.file('META-INF/container.xml');
  if (containerEntry) {
    const containerXml = await containerEntry.async('text');
    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const rootfile = containerDoc.querySelector('rootfile');
    const opfPath = rootfile?.getAttribute('full-path');

    if (opfPath && zip.file(opfPath)) {
      const opfText = await zip.file(opfPath)!.async('text');
      const opfDoc = parser.parseFromString(opfText, 'application/xml');
      const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

      const dcTitle = opfDoc.querySelector('title')?.textContent?.trim();
      const dcCreator = opfDoc.querySelector('creator')?.textContent?.trim();
      const dcDesc = opfDoc.querySelector('description')?.textContent?.trim();

      if (dcTitle) title = sanitizePlainText(dcTitle).slice(0, 140);
      if (dcCreator) author = sanitizePlainText(dcCreator).slice(0, 120);
      if (dcDesc) description = sanitizePlainText(dcDesc).slice(0, 280);

      const manifestMap = new Map<string, { href: string; mediaType: string }>();
      opfDoc.querySelectorAll('manifest > item').forEach((item) => {
        const id = item.getAttribute('id');
        const href = item.getAttribute('href');
        const mediaType = item.getAttribute('media-type') || '';
        if (id && href) {
          manifestMap.set(id, { href: decodeURIComponent(href), mediaType });
        }
      });

      opfDoc.querySelectorAll('spine > itemref').forEach((itemref) => {
        const idref = itemref.getAttribute('idref');
        if (!idref) return;
        const manifestItem = manifestMap.get(idref);
        if (
          manifestItem &&
          (manifestItem.mediaType.includes('html') ||
            /\.(xhtml|html|htm)$/i.test(manifestItem.href))
        ) {
          chapterPaths.push(resolveRelativePath(opfDir, manifestItem.href));
        }
      });
    }
  }

  // Fallback if OPF spine was empty
  if (chapterPaths.length === 0) {
    zip.forEach((relativePath, zipEntry) => {
      if (!zipEntry.dir && /\.(xhtml|html|htm)$/i.test(relativePath)) {
        chapterPaths.push(relativePath);
      }
    });
    chapterPaths.sort();
  }

  const chapters: Chapter[] = [];
  let chapterIdx = 0;

  for (const path of chapterPaths) {
    const entry = zip.file(path);
    if (!entry) continue;
    const html = await entry.async('text');
    const extracted = extractTextFromHtmlString(html);
    if (extracted.text.length < 40) continue;

    chapters.push({
      id: `epub-ch-${chapterIdx}-${Date.now()}`,
      title: extracted.title && extracted.title.length < 100 ? extracted.title : `Section ${chapterIdx + 1}`,
      content: extracted.text,
      orderIndex: chapterIdx,
    });
    chapterIdx++;
  }

  if (chapters.length === 0) {
    throw new Error('No readable text chapters were found in this EPUB file (it may be DRM-protected or image-only).');
  }

  return { title, author, description, chapters };
}
