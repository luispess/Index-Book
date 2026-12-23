import type { SavedBook, SearchLogEntry } from '../types.ts';
import {
  cleanPdfUrl,
  deduplicateBooks,
  isDuplicateBook,
  isSafeHttpUrl,
  isStrictPdfUrl,
} from '../utils/validators.ts';

const BOOKS_STORAGE_KEY = 'grimorio_index_books_v1';
const LOGS_STORAGE_KEY = 'grimorio_index_search_logs_v1';
const MAX_LOGS = 40;

export type BookInput = Omit<SavedBook, 'id' | 'savedAt'> & {
  id?: string;
  savedAt?: string;
};

/**
 * Asynchronous repository contract designed for easy future swap
 * from localStorage to a cloud database (e.g., PostgreSQL / Neon).
 */
export interface BookRepository {
  listBooks(): Promise<SavedBook[]>;
  saveBook(input: BookInput): Promise<{ saved: boolean; duplicate: boolean; book?: SavedBook }>;
  saveMany(inputs: BookInput[]): Promise<{
    added: SavedBook[];
    skippedDuplicates: number;
    invalidPdf: number;
  }>;
  updateBook(id: string, patch: Partial<Omit<SavedBook, 'id'>>): Promise<SavedBook>;
  deleteBook(id: string): Promise<void>;
  removeDuplicates(): Promise<{ removedCount: number; remaining: SavedBook[] }>;
  clearAll(): Promise<void>;
  exportJson(): Promise<string>;
  importJson(rawJson: string): Promise<{
    added: number;
    skippedDuplicates: number;
    invalidEntries: number;
  }>;
  exportCsv(): Promise<string>;
  listLogs(): Promise<SearchLogEntry[]>;
  addLog(entry: Omit<SearchLogEntry, 'id' | 'timestamp'>): Promise<SearchLogEntry>;
  clearLogs(): Promise<void>;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `book_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException) {
    return (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014
    );
  }
  return /quota/i.test(String(err));
}

function readJsonArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch (err) {
    if (isQuotaError(err)) {
      throw new Error(
        'Armazenamento local cheio (cota excedida). Exporte seu acervo em JSON e remova registros antigos para liberar espaço.'
      );
    }
    throw new Error('Não foi possível salvar os dados no armazenamento local do navegador.');
  }
}

function normalizeBookInput(input: BookInput): SavedBook | null {
  const rawPdf = (input.pdfUrl || '').trim();
  if (!isStrictPdfUrl(rawPdf)) return null;
  const pdfUrl = cleanPdfUrl(rawPdf);
  const title = (input.title || '').trim();
  if (!title) return null;

  const rawImage = (input.imageUrl || '').trim();
  const imageUrl = rawImage && isSafeHttpUrl(rawImage) ? rawImage : '';

  const tags = Array.isArray(input.tags)
    ? input.tags
        .map((t) => String(t || '').trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];

  return {
    id: input.id || generateId(),
    title,
    author: (input.author || '').trim() || 'Autor desconhecido',
    year: (input.year || '').trim() || 's.d.',
    language: (input.language || '').trim() || 'Não informado',
    category: (input.category || '').trim() || 'Ocultismo',
    tags,
    imageUrl,
    synopsis:
      (input.synopsis || '').trim() ||
      'Sem sinopse registrada nos metadados originais. Consulte o documento PDF para detalhes.',
    pdfUrl,
    source: input.source || 'manual',
    savedAt: input.savedAt || new Date().toISOString(),
  };
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  // Guard against spreadsheet formula injection on exported CSV
  const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",;]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

class LocalStorageBookRepository implements BookRepository {
  async listBooks(): Promise<SavedBook[]> {
    const books = readJsonArray<SavedBook>(BOOKS_STORAGE_KEY);
    return books.filter((b) => b && typeof b.id === 'string' && isStrictPdfUrl(b.pdfUrl));
  }

  async saveBook(input: BookInput): Promise<{ saved: boolean; duplicate: boolean; book?: SavedBook }> {
    const normalized = normalizeBookInput(input);
    if (!normalized) {
      throw new Error('O link informado não é uma URL válida terminada exatamente em ".pdf".');
    }

    const current = await this.listBooks();
    if (isDuplicateBook(normalized, current)) {
      return { saved: false, duplicate: true };
    }

    const updated = [normalized, ...current];
    writeJsonArray(BOOKS_STORAGE_KEY, updated);
    return { saved: true, duplicate: false, book: normalized };
  }

  async saveMany(inputs: BookInput[]): Promise<{
    added: SavedBook[];
    skippedDuplicates: number;
    invalidPdf: number;
  }> {
    const current = await this.listBooks();
    const workingList = [...current];
    const added: SavedBook[] = [];
    let skippedDuplicates = 0;
    let invalidPdf = 0;

    for (const input of inputs) {
      const normalized = normalizeBookInput(input);
      if (!normalized) {
        invalidPdf += 1;
        continue;
      }
      if (isDuplicateBook(normalized, workingList)) {
        skippedDuplicates += 1;
        continue;
      }
      workingList.unshift(normalized);
      added.push(normalized);
    }

    if (added.length > 0) {
      writeJsonArray(BOOKS_STORAGE_KEY, workingList);
    }

    return { added, skippedDuplicates, invalidPdf };
  }

  async updateBook(id: string, patch: Partial<Omit<SavedBook, 'id'>>): Promise<SavedBook> {
    const current = await this.listBooks();
    const idx = current.findIndex((b) => b.id === id);
    if (idx === -1) {
      throw new Error('Livro não encontrado no acervo local.');
    }

    const existing = current[idx];
    const nextPdfRaw = patch.pdfUrl !== undefined ? patch.pdfUrl.trim() : existing.pdfUrl;
    if (!isStrictPdfUrl(nextPdfRaw)) {
      throw new Error('O link do PDF precisa começar com http:// ou https:// e terminar exatamente em ".pdf".');
    }

    const nextImageRaw = patch.imageUrl !== undefined ? patch.imageUrl.trim() : existing.imageUrl;
    if (nextImageRaw && !isSafeHttpUrl(nextImageRaw)) {
      throw new Error('O link da capa precisa ser uma URL válida (http:// ou https://).');
    }

    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) {
      throw new Error('O título do livro não pode ficar vazio.');
    }

    const updatedBook: SavedBook = {
      ...existing,
      ...patch,
      id: existing.id,
      title: nextTitle,
      author: patch.author !== undefined ? patch.author.trim() || 'Autor desconhecido' : existing.author,
      year: patch.year !== undefined ? patch.year.trim() || 's.d.' : existing.year,
      language: patch.language !== undefined ? patch.language.trim() || 'Não informado' : existing.language,
      category: patch.category !== undefined ? patch.category.trim() || 'Ocultismo' : existing.category,
      imageUrl: nextImageRaw,
      pdfUrl: cleanPdfUrl(nextPdfRaw),
      synopsis: patch.synopsis !== undefined ? patch.synopsis.trim() : existing.synopsis,
      tags: Array.isArray(patch.tags)
        ? patch.tags.map((t) => t.trim()).filter(Boolean).slice(0, 8)
        : existing.tags,
    };

    const nextList = [...current];
    nextList[idx] = updatedBook;
    writeJsonArray(BOOKS_STORAGE_KEY, nextList);
    return updatedBook;
  }

  async deleteBook(id: string): Promise<void> {
    const current = await this.listBooks();
    const filtered = current.filter((b) => b.id !== id);
    writeJsonArray(BOOKS_STORAGE_KEY, filtered);
  }

  async removeDuplicates(): Promise<{ removedCount: number; remaining: SavedBook[] }> {
    const current = await this.listBooks();
    const { unique, removedCount } = deduplicateBooks(current);
    if (removedCount > 0) {
      writeJsonArray(BOOKS_STORAGE_KEY, unique);
    }
    return { removedCount, remaining: unique };
  }

  async clearAll(): Promise<void> {
    localStorage.removeItem(BOOKS_STORAGE_KEY);
  }

  async exportJson(): Promise<string> {
    const books = await this.listBooks();
    return JSON.stringify(
      {
        app: 'Grimório Index',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        total: books.length,
        books,
      },
      null,
      2
    );
  }

  async importJson(rawJson: string): Promise<{
    added: number;
    skippedDuplicates: number;
    invalidEntries: number;
  }> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('Arquivo JSON inválido. Verifique o conteúdo antes de importar.');
    }

    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { books?: unknown }).books)
        ? (parsed as { books: unknown[] }).books
        : null;

    if (!list) {
      throw new Error('Formato JSON não reconhecido. Esperada uma lista de livros ou objeto com chave "books".');
    }

    const candidateInputs: BookInput[] = [];
    let invalidEntries = 0;

    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object') {
        invalidEntries += 1;
        continue;
      }
      const item = rawItem as Record<string, unknown>;
      const pdfUrl = typeof item.pdfUrl === 'string' ? item.pdfUrl : '';
      const title = typeof item.title === 'string' ? item.title : '';
      if (!title.trim() || !isStrictPdfUrl(pdfUrl)) {
        invalidEntries += 1;
        continue;
      }

      const sourceRaw = item.source;
      const source =
        sourceRaw === 'archive.org' || sourceRaw === 'google_search' || sourceRaw === 'manual'
          ? sourceRaw
          : 'manual';

      candidateInputs.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : undefined,
        title,
        author: typeof item.author === 'string' ? item.author : '',
        year: typeof item.year === 'string' ? item.year : String(item.year ?? ''),
        language: typeof item.language === 'string' ? item.language : '',
        category: typeof item.category === 'string' ? item.category : 'Ocultismo',
        tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
        imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : '',
        synopsis: typeof item.synopsis === 'string' ? item.synopsis : '',
        pdfUrl,
        source,
        savedAt: typeof item.savedAt === 'string' ? item.savedAt : undefined,
      });
    }

    const result = await this.saveMany(candidateInputs);
    return {
      added: result.added.length,
      skippedDuplicates: result.skippedDuplicates,
      invalidEntries: invalidEntries + result.invalidPdf,
    };
  }

  async exportCsv(): Promise<string> {
    const books = await this.listBooks();
    const headers = [
      'Título',
      'Autor',
      'Ano',
      'Idioma',
      'Categoria',
      'Tags',
      'Link da Capa',
      'Sinopse',
      'Link Direto PDF',
      'Fonte',
      'Salvo em',
    ];

    const rows = books.map((b) =>
      [
        b.title,
        b.author,
        b.year,
        b.language,
        b.category,
        b.tags.join(' | '),
        b.imageUrl,
        b.synopsis,
        b.pdfUrl,
        b.source,
        b.savedAt,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    // UTF-8 BOM ensures Excel/LibreOffice opens accented PT-BR characters properly
    return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  }

  async listLogs(): Promise<SearchLogEntry[]> {
    return readJsonArray<SearchLogEntry>(LOGS_STORAGE_KEY);
  }

  async addLog(entry: Omit<SearchLogEntry, 'id' | 'timestamp'>): Promise<SearchLogEntry> {
    const newEntry: SearchLogEntry = {
      ...entry,
      id: generateId(),
      timestamp: new Date().toISOString(),
    };
    const current = await this.listLogs();
    const updated = [newEntry, ...current].slice(0, MAX_LOGS);
    writeJsonArray(LOGS_STORAGE_KEY, updated);
    return newEntry;
  }

  async clearLogs(): Promise<void> {
    localStorage.removeItem(LOGS_STORAGE_KEY);
  }
}

export const storageService: BookRepository = new LocalStorageBookRepository();

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
