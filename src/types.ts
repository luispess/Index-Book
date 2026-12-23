export type BookSource = 'archive.org' | 'google_search' | 'manual';

export interface SavedBook {
  id: string;
  title: string;
  author: string;
  year: string;
  language: string;
  category: string;
  tags: string[];
  imageUrl: string;
  synopsis: string;
  pdfUrl: string;
  source: BookSource;
  savedAt: string;
}

export interface SearchCandidate {
  id: string;
  identifier?: string;
  title: string;
  author: string;
  year: string;
  language: string;
  category: string;
  tags: string[];
  imageUrl: string;
  fallbackImageUrl?: string;
  synopsis: string;
  rawDescription?: string;
  subject?: string;
  pdfUrl: string;
  fileSize?: string;
  source: BookSource;
}

export interface SearchLogEntry {
  id: string;
  timestamp: string;
  query: string;
  category?: string;
  language: SearchLanguage;
  sourceMode: SearchSourceMode;
  foundValid: number;
  discardedNoPdf: number;
  savedCount: number;
  note?: string;
}

export type SearchLanguage = 'all' | 'por' | 'eng' | 'spa';
export type SearchSourceMode = 'archive' | 'hybrid';
export type AppTab = 'panel' | 'search' | 'logs';
export type ViewMode = 'cards' | 'table';
export type SortOption = 'recent' | 'title_asc' | 'year_desc' | 'year_asc';

export interface ToastMessage {
  id: string;
  text: string;
  type: 'success' | 'error' | 'info';
}

export interface CategoryDefinition {
  id: string;
  label: string;
  group: 'principal' | 'relacionado';
  queryTerms: string[];
}

export interface SearchOptions {
  query: string;
  category?: string;
  language: SearchLanguage;
  limit: 5 | 10 | 20;
  sourceMode: SearchSourceMode;
  useGeminiExpansion: boolean;
  useGeminiCuration: boolean;
  page?: number;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}

export interface SearchExecutionResult {
  candidates: SearchCandidate[];
  discardedNoPdf: number;
  expandedTerms: string[];
  groundingNote?: string;
  aiWarning?: string;
  totalArchiveHits: number;
}
