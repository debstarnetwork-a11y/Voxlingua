import JSZip from 'jszip';
import { Chapter } from '../../types';

export interface ParsedBookResult {
  title: string;
  author: string;
  translator?: string;
  description: string;
  chapters: Chapter[];
}

interface TocEntry {
  label: string;
  path: string;
  fragmentId: string | null;
}

function sanitizePlainText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripBoilerplateFromDoc(doc: Document): void {
  doc
    .querySelectorAll(
      'script, style, noscript, iframe, object, embed, svg, meta, link, section.pg-boilerplate, #pg-header, #pg-footer, .pg-boilerplate, .pgheader, .pgfooter, .footnote, .fnanchor, a.fnanchor'
    )
    .forEach((el) => el.remove());
}

function extractBlocksFromContainer(container: ParentNode): string[] {
  const blocks = Array.from(
    container.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, div')
  );
  const paragraphs: string[] = [];

  for (const el of blocks) {
    if (
      el.tagName === 'DIV' &&
      el.querySelector('p, h1, h2, h3, h4, li, blockquote, div')
    ) {
      continue;
    }
    const txt = sanitizePlainText(el.textContent || '');
    if (txt.length > 0) {
      paragraphs.push(txt);
    }
  }

  return paragraphs;
}

function extractTextFromHtmlString(html: string): { title: string; text: string } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  stripBoilerplateFromDoc(doc);

  const headingEl = doc.querySelector('h1, h2, h3, title');
  const title = sanitizePlainText(headingEl?.textContent || '');

  const paragraphs = extractBlocksFromContainer(doc.body || doc);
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

function isBoilerplateLabel(label: string, fragmentId: string | null): boolean {
  if (fragmentId === 'pg-header-heading' || fragmentId === 'pg-footer-heading') {
    return true;
  }
  const norm = label.replace(/[.:\s]+$/g, '').trim().toUpperCase();
  if (!norm) return true;
  if (norm.includes('PROJECT GUTENBERG')) return true;

  const exactSkips = new Set([
    'CONTENTS',
    'TABLE OF CONTENTS',
    'PREFACE',
    'LIFE OF AESOP',
    'INDEX',
    'INDEXES',
    'INDEX OF TERMS',
    'GENERAL INDEX',
    'FOOTNOTES',
    'COVER',
    'TITLE PAGE',
    'LITERALLY TRANSLATED FROM THE GREEK',
    'THREE HUNDRED ÆSOP’S FABLES',
    "THREE HUNDRED AESOP'S FABLES",
    'AESOP’S FABLES',
    "AESOP'S FABLES",
    'PRIDE. AND PREJUDICE',
    'PRIDE AND PREJUDICE',
    'DRAMATIS PERSONÆ',
    'THE THOUGHTS',
    'OF THE EMPEROR',
    'MARCUS AURELIUS ANTONINUS',
    'GEORGE LONG',
    'THE PHILOSOPHY OF',
    'SUN TZU ON THE ART OF WAR',
  ]);
  if (exactSkips.has(norm)) return true;
  if (norm.startsWith('BIOGRAPHICAL SKETCH')) return true;
  return false;
}

function normalizeTocTitle(label: string): string {
  const clean = label.replace(/\s+/g, ' ').trim();
  // Clean up Gutenberg Meditations "THE THOUGHTS OF MARCUS AURELIUS ANTONINUS. I." or "II." -> "Book I", "Book II"
  const medMatch = clean.match(
    /^(?:THE THOUGHTS OF MARCUS AURELIUS ANTONINUS\.\s*)?([IVXLCDM]+)\.?$/i
  );
  if (medMatch) {
    return `Book ${medMatch[1].toUpperCase()}`;
  }
  // Strip accidental illustration alt-text prepended before "CHAPTER ..." inside an <h2>
  const chInlineMatch = clean.match(/^.+\b(CHAPTER\s+(?:[IVXLCDM]+|\d+)\b.*)$/i);
  if (chInlineMatch && chInlineMatch[1].length >= 9) {
    return chInlineMatch[1].trim().slice(0, 110);
  }
  return clean.slice(0, 110);
}

function collectOrderedLeafNodes(root: Element): Element[] {
  const leaves: Element[] = [];
  const walk = (el: Element) => {
    const tag = el.tagName.toUpperCase();
    if (
      tag === 'H1' ||
      tag === 'H2' ||
      tag === 'H3' ||
      tag === 'H4' ||
      tag === 'P' ||
      tag === 'LI' ||
      tag === 'BLOCKQUOTE'
    ) {
      leaves.push(el);
      return;
    }
    for (const child of Array.from(el.children)) {
      walk(child);
    }
  };
  walk(root);
  return leaves;
}

function findFragmentStartIndex(leaves: Element[], fragmentId: string): number {
  for (let i = 0; i < leaves.length; i++) {
    const el = leaves[i];
    if (el.id === fragmentId || el.querySelector(`[id="${fragmentId}"]`)) {
      return i;
    }
    let parent: Element | null = el.parentElement;
    while (parent && parent.tagName.toUpperCase() !== 'BODY') {
      if (parent.id === fragmentId) {
        // Check if this leaf is the first leaf inside that parent container
        const firstChildLeaf = leaves.findIndex((candidate) => parent!.contains(candidate));
        if (firstChildLeaf === i) return i;
        break;
      }
      parent = parent.parentElement;
    }
  }
  return -1;
}

function parseNcxToc(ncxXml: string, ncxDir: string): TocEntry[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(ncxXml, 'application/xml');
  const navPoints = Array.from(doc.querySelectorAll('navMap navPoint'));
  const entries: TocEntry[] = [];

  for (const np of navPoints) {
    const labelEl = np.querySelector(':scope > navLabel > text');
    const contentEl = np.querySelector(':scope > content');
    const label = sanitizePlainText(labelEl?.textContent || '').replace(/\s+/g, ' ');
    const rawSrc = contentEl?.getAttribute('src') || '';
    if (!rawSrc) continue;
    // Skip nested bare Roman sub-section markers (e.g. I., II., III. inside Sherlock Holmes stories)
    // ONLY when parent navPoint is a non-boilerplate chapter/story in the SAME HTML file
    const parentNp = np.parentElement;
    if (
      parentNp &&
      parentNp.tagName.toLowerCase() === 'navpoint' &&
      /^[IVXLCDM]+\.?$/i.test(label)
    ) {
      const parentLabel = sanitizePlainText(
        parentNp.querySelector(':scope > navLabel > text')?.textContent || ''
      ).replace(/\s+/g, ' ');
      const parentSrc = parentNp.querySelector(':scope > content')?.getAttribute('src') || '';
      const parentPath = parentSrc
        ? resolveRelativePath(ncxDir, decodeURIComponent(parentSrc.split('#')[0]))
        : '';
      const [rawRel] = rawSrc.split('#');
      const curPath = resolveRelativePath(ncxDir, decodeURIComponent(rawRel));
      if (!isBoilerplateLabel(parentLabel, null) && parentPath === curPath) {
        continue;
      }
    }
    const [rawRel, fragment] = rawSrc.split('#');
    const path = resolveRelativePath(ncxDir, decodeURIComponent(rawRel));
    entries.push({
      label,
      path,
      fragmentId: fragment ? decodeURIComponent(fragment) : null,
    });
  }

  return entries;
}

export async function parseEpubArrayBuffer(
  buffer: ArrayBuffer,
  fallbackTitle: string
): Promise<ParsedBookResult> {
  const zip = await JSZip.loadAsync(buffer);

  let title = fallbackTitle;
  let author = 'Unknown Author';
  let translator: string | undefined;
  let description = 'Imported EPUB book.';
  const spinePaths: string[] = [];
  let tocEntries: TocEntry[] = [];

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

      // Check contributor with role="trl"
      const contributors = Array.from(opfDoc.querySelectorAll('contributor'));
      for (const c of contributors) {
        const id = c.getAttribute('id');
        const isTrl =
          c.getAttribute('opf:role') === 'trl' ||
          (id &&
            opfDoc
              .querySelector(`meta[refines="#${id}"][property="role"]`)
              ?.textContent?.trim() === 'trl');
        if (isTrl && c.textContent?.trim()) {
          translator = sanitizePlainText(c.textContent.trim()).slice(0, 120);
          break;
        }
      }

      const manifestMap = new Map<string, { href: string; mediaType: string }>();
      let ncxPath: string | null = null;

      for (const item of Array.from(opfDoc.querySelectorAll('manifest > item'))) {
        const id = item.getAttribute('id');
        const href = item.getAttribute('href');
        const mediaType = item.getAttribute('media-type') || '';
        if (id && href) {
          const decoded = decodeURIComponent(href);
          manifestMap.set(id, { href: decoded, mediaType });
          if (mediaType === 'application/x-dtbncx+xml' || decoded.endsWith('.ncx')) {
            ncxPath = resolveRelativePath(opfDir, decoded);
          }
        }
      }

      opfDoc.querySelectorAll('spine > itemref').forEach((itemref) => {
        const idref = itemref.getAttribute('idref');
        if (!idref) return;
        const manifestItem = manifestMap.get(idref);
        if (
          manifestItem &&
          (manifestItem.mediaType.includes('html') ||
            /\.(xhtml|html|htm)$/i.test(manifestItem.href))
        ) {
          spinePaths.push(resolveRelativePath(opfDir, manifestItem.href));
        }
      });

      if (ncxPath && zip.file(ncxPath)) {
        const ncxXml = await zip.file(ncxPath)!.async('text');
        const ncxDir = ncxPath.includes('/') ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : '';
        tocEntries = parseNcxToc(ncxXml, ncxDir);
      }
    }
  }

  // Fallback if OPF spine was empty
  if (spinePaths.length === 0) {
    zip.forEach((relativePath, zipEntry) => {
      if (!zipEntry.dir && /\.(xhtml|html|htm)$/i.test(relativePath)) {
        spinePaths.push(relativePath);
      }
    });
    spinePaths.sort();
  }

  const chapters: Chapter[] = [];
  const docCache = new Map<string, Element[]>();

  const loadLeaves = async (path: string): Promise<Element[]> => {
    const cached = docCache.get(path);
    if (cached) return cached;
    const entry = zip.file(path);
    if (!entry) return [];
    const html = await entry.async('text');
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    stripBoilerplateFromDoc(doc);
    const leaves = doc.body ? collectOrderedLeafNodes(doc.body) : [];
    docCache.set(path, leaves);
    return leaves;
  };

  // Prefer NCX TOC-based chapter splitting when TOC points to multiple meaningful sections
  const nonBoilerplateToc = tocEntries.filter(
    (entry) => !isBoilerplateLabel(entry.label, entry.fragmentId)
  );

  if (nonBoilerplateToc.length >= 2) {
    // Group all TOC entries (including boilerplate markers as stop boundaries!) by file path
    const entriesByFile = new Map<string, TocEntry[]>();
    for (const entry of tocEntries) {
      const list = entriesByFile.get(entry.path) || [];
      list.push(entry);
      entriesByFile.set(entry.path, list);
    }

    for (const filePath of spinePaths) {
      const fileEntries = entriesByFile.get(filePath);
      if (!fileEntries || fileEntries.length === 0) continue;

      const leaves = await loadLeaves(filePath);
      if (leaves.length === 0) continue;

      // Resolve start leaf index for every TOC entry inside this file
      const anchored = fileEntries
        .map((entry) => ({
          entry,
          startIdx: entry.fragmentId
            ? findFragmentStartIndex(leaves, entry.fragmentId)
            : 0,
        }))
        .map((item, idx) => ({
          ...item,
          startIdx: item.startIdx >= 0 ? item.startIdx : idx === 0 ? 0 : -1,
        }))
        .filter((item) => item.startIdx >= 0)
        .sort((a, b) => a.startIdx - b.startIdx);

      for (let i = 0; i < anchored.length; i++) {
        const current = anchored[i];
        if (isBoilerplateLabel(current.entry.label, current.entry.fragmentId)) {
          continue;
        }
        const nextStart =
          i + 1 < anchored.length ? anchored[i + 1].startIdx : leaves.length;
        const slice = leaves.slice(current.startIdx, nextStart);
        const paras: string[] = [];

        // Strip leading title-page/heading echoes if they match TOC heading
        for (const el of slice) {
          const tag = el.tagName.toUpperCase();
          const txt = sanitizePlainText(el.textContent || '');
          if (!txt) continue;
          // Skip standalone heading elements that duplicate the chapter title at the very top
          if (
            paras.length === 0 &&
            (tag === 'H1' || tag === 'H2' || tag === 'H3')
          ) {
            continue;
          }
          paras.push(txt);
        }

        const content = paras.join('\n\n').trim();
        if (content.length < 40) continue;

        const idx = chapters.length;
        chapters.push({
          id: `epub-ch-${idx}`,
          title: normalizeTocTitle(current.entry.label) || `Section ${idx + 1}`,
          content,
          orderIndex: idx,
        });
      }
    }
  }

  // Fallback to spine-file-per-chapter if NCX splitting yielded nothing
  if (chapters.length === 0) {
    let chapterIdx = 0;
    for (const path of spinePaths) {
      const entry = zip.file(path);
      if (!entry) continue;
      const html = await entry.async('text');
      const extracted = extractTextFromHtmlString(html);
      if (extracted.text.length < 40) continue;
      if (isBoilerplateLabel(extracted.title, null)) continue;

      chapters.push({
        id: `epub-ch-${chapterIdx}`,
        title:
          extracted.title && extracted.title.length < 100
            ? extracted.title
            : `Section ${chapterIdx + 1}`,
        content: extracted.text,
        orderIndex: chapterIdx,
      });
      chapterIdx++;
    }
  }

  if (chapters.length === 0) {
    throw new Error(
      'No readable text chapters were found in this EPUB file (it may be DRM-protected or image-only).'
    );
  }

  return { title, author, translator, description, chapters };
}

export async function parseEpubFile(
  file: File,
  fallbackTitle: string
): Promise<ParsedBookResult> {
  const buffer = await file.arrayBuffer();
  return parseEpubArrayBuffer(buffer, fallbackTitle);
}
