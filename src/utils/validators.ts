import type { SavedBook } from '../types.ts';

/**
 * Validates that a URL uses strictly http: or https: scheme (prevents javascript: / data: injection).
 */
export function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Cleans tracking query params/hashes and verifies whether the resulting pathname ends strictly in .pdf.
 */
export function cleanPdfUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (/\.pdf$/i.test(parsed.pathname)) {
      return `${parsed.origin}${parsed.pathname}`;
    }
    return trimmed;
  } catch {
    return '';
  }
}

/**
 * Strict validation for direct PDF links:
 * - Valid http:// or https:// URL
 * - Pathname (ignoring tracking query params and hash) MUST end strictly with ".pdf"
 */
export function isStrictPdfUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    return /\.pdf$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Extracts Internet Archive identifier from archive.org download/details/img URLs.
 */
export function extractArchiveIdentifier(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (!/(^|\.)archive\.org$/i.test(parsed.hostname)) return null;
    const match = parsed.pathname.match(/^\/(?:download|details|services\/img|metadata)\/([^/]+)/i);
    return match ? decodeURIComponent(match[1]).toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Normalizes text for case-insensitive, accent-insensitive deduplication.
 */
export function normalizeForDedup(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface DedupCandidate {
  pdfUrl: string;
  title: string;
  author: string;
  identifier?: string;
}

/**
 * Returns true if candidate matches any existing book by:
 * 1) Exact pdfUrl (case-insensitive, stripped of query params)
 * 2) Same Archive.org identifier
 * 3) Same normalized title + author
 */
export function isDuplicateBook(
  candidate: DedupCandidate,
  existingBooks: Array<Pick<SavedBook, 'pdfUrl' | 'title' | 'author'>>
): boolean {
  const candUrl = cleanPdfUrl(candidate.pdfUrl).toLowerCase();
  const candArchiveId =
    candidate.identifier?.toLowerCase() || extractArchiveIdentifier(candidate.pdfUrl);
  const candTitle = normalizeForDedup(candidate.title);
  const candAuthor = normalizeForDedup(candidate.author);

  return existingBooks.some((book) => {
    const bookUrl = cleanPdfUrl(book.pdfUrl).toLowerCase();
    if (candUrl && bookUrl && candUrl === bookUrl) return true;

    const bookArchiveId = extractArchiveIdentifier(book.pdfUrl);
    if (candArchiveId && bookArchiveId && candArchiveId === bookArchiveId) return true;

    const bookTitle = normalizeForDedup(book.title);
    const bookAuthor = normalizeForDedup(book.author);
    if (candTitle && bookTitle && candTitle === bookTitle && candAuthor === bookAuthor) {
      return true;
    }

    return false;
  });
}

/**
 * Removes duplicate entries from a list while preserving the earliest saved entry.
 */
export function deduplicateBooks(books: SavedBook[]): {
  unique: SavedBook[];
  removedCount: number;
} {
  const unique: SavedBook[] = [];
  let removedCount = 0;

  for (const book of books) {
    if (isDuplicateBook(book, unique)) {
      removedCount += 1;
    } else {
      unique.push(book);
    }
  }

  return { unique, removedCount };
}

/**
 * Encodes each segment of an Archive.org file path while preserving directory slashes.
 */
export function buildArchivePdfUrl(identifier: string, fileName: string): string {
  const cleanId = encodeURIComponent(identifier.trim());
  const encodedPath = fileName
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `https://archive.org/download/${cleanId}/${encodedPath}`;
}

/**
 * Formats byte count into a human-readable string (e.g., 4.2 MB).
 */
export function formatBytes(bytes?: string | number): string {
  const value = typeof bytes === 'string' ? Number(bytes) : bytes;
  if (!value || !Number.isFinite(value) || value <= 0) return '';
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(0)} KB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Splits a URL ending in .pdf into its prefix and the ".pdf" suffix for visual highlighting.
 */
export function splitPdfSuffix(url: string): { prefix: string; suffix: string } {
  const cleaned = cleanPdfUrl(url) || url;
  const match = cleaned.match(/^(.*?)(\.pdf)$/i);
  if (match) {
    return { prefix: match[1], suffix: match[2] };
  }
  return { prefix: cleaned, suffix: '' };
}
