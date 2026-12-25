import { BibleChapterData, Book, Chapter } from '../types';

const DB_NAME = 'voxlingua_offline_v1';
const DB_VERSION = 1;

export interface StoredUploadedBook {
  id: string;
  book: Omit<Book, 'chapters'>;
  chapters: Chapter[];
  fileName: string;
  mimeType: string;
  fileBuffer: ArrayBuffer;
  updatedAt: string;
}

export interface PendingSyncItem {
  id: string;
  kind: 'progress' | 'bookmark_add' | 'bookmark_del' | 'settings';
  payload: unknown;
  createdAt: string;
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('uploadedBooks')) {
          db.createObjectStore('uploadedBooks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('parsedDefaults')) {
          db.createObjectStore('parsedDefaults', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('bibleChapters')) {
          db.createObjectStore('bibleChapters', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('pendingSync')) {
          db.createObjectStore('pendingSync', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(storeName: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export const offlineDb = {
  async saveUploadedBook(entry: StoredUploadedBook): Promise<void> {
    await idbPut('uploadedBooks', entry);
  },

  async listUploadedBooks(): Promise<StoredUploadedBook[]> {
    return idbGetAll<StoredUploadedBook>('uploadedBooks');
  },

  async deleteUploadedBook(id: string): Promise<void> {
    await idbDelete('uploadedBooks', id);
  },

  async saveParsedDefaultChapters(key: string, chapters: Chapter[]): Promise<void> {
    await idbPut('parsedDefaults', {
      key,
      chapters,
      updatedAt: new Date().toISOString(),
    });
  },

  async getParsedDefaultChapters(key: string): Promise<Chapter[] | null> {
    const row = await idbGet<{ key: string; chapters: Chapter[] }>('parsedDefaults', key);
    return row?.chapters ?? null;
  },

  async saveBibleChapter(key: string, data: BibleChapterData): Promise<void> {
    await idbPut('bibleChapters', {
      key,
      data,
      updatedAt: new Date().toISOString(),
    });
  },

  async getBibleChapter(key: string): Promise<BibleChapterData | null> {
    const row = await idbGet<{ key: string; data: BibleChapterData }>('bibleChapters', key);
    return row?.data ?? null;
  },

  async enqueueSync(item: PendingSyncItem): Promise<void> {
    await idbPut('pendingSync', item);
  },

  async listPendingSync(): Promise<PendingSyncItem[]> {
    return idbGetAll<PendingSyncItem>('pendingSync');
  },

  async removePendingSync(id: string): Promise<void> {
    await idbDelete('pendingSync', id);
  },
};
