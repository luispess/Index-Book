import { findCategoryByLabel, formatLanguageLabel } from '../constants/categories.ts';
import type {
  SearchCandidate,
  SearchExecutionResult,
  SearchLanguage,
  SearchOptions,
} from '../types.ts';
import {
  buildArchivePdfUrl,
  formatBytes,
  isDuplicateBook,
  isStrictPdfUrl,
} from '../utils/validators.ts';

interface ArchiveDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  description?: string | string[];
  language?: string | string[];
  year?: string | number;
  subject?: string | string[];
}

interface ArchiveFile {
  name?: string;
  format?: string;
  size?: string;
  source?: string;
}

interface ArchiveMetadataResponse {
  files?: ArchiveFile[];
  metadata?: {
    title?: string | string[];
    creator?: string | string[];
    description?: string | string[];
    subject?: string | string[];
    date?: string | number;
    year?: string | number;
    language?: string | string[];
  };
}

interface OpenLibraryResponse {
  docs?: Array<{
    title?: string;
    cover_i?: number;
    first_publish_year?: number;
  }>;
}

function firstString(value?: string | string[] | number): string {
  if (Array.isArray(value)) return String(value[0] ?? '').trim();
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function joinString(value?: string | string[]): string {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean).join(', ');
  return String(value ?? '').trim();
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeArchiveTerm(term: string): string {
  return term.replace(/["\\()[\]{}:^~*?]/g, ' ').replace(/\s+/g, ' ').trim();
}

function buildArchiveQuery(
  terms: string[],
  language: SearchLanguage
): string {
  const cleanTerms = Array.from(
    new Set(
      terms
        .map(escapeArchiveTerm)
        .filter((t) => t.length >= 2)
        .slice(0, 6)
    )
  );

  const termClause =
    cleanTerms.length === 1
      ? `("${cleanTerms[0]}")`
      : `(${cleanTerms.map((t) => `"${t}"`).join(' OR ')})`;

  const langClause = language !== 'all' ? ` AND language:${language}` : '';
  return `${termClause}${langClause} AND mediatype:texts AND format:PDF`;
}

/**
 * Picks the best readable direct PDF file from Archive.org's real files[] metadata.
 * Discards thumbnails, metadata PDFs, and prefers main/smaller readable PDFs.
 */
function selectBestPdfFile(files: ArchiveFile[]): ArchiveFile | null {
  const pdfFiles = files.filter((f) => {
    if (!f || typeof f.name !== 'string') return false;
    const name = f.name.trim();
    if (!/\.pdf$/i.test(name)) return false;
    // Skip obvious system/thumbnail/metadata artifacts
    if (/(^|\/)__ia_thumb|thumb\.pdf$|_meta\.pdf$/i.test(name)) return false;
    return true;
  });

  if (pdfFiles.length === 0) return null;

  const scored = pdfFiles.map((file) => {
    const name = (file.name || '').toLowerCase();
    const sizeNum = Number(file.size) || 0;
    let score = 0;

    if (file.source === 'original') score += 40;
    if (/text\.pdf$/i.test(name)) score += 10;
    if (/_bw\.pdf$/i.test(name)) score += 5;
    if (/_jp2\.pdf$/i.test(name)) score -= 10;
    if (/_encrypted\.pdf$/i.test(name)) score -= 25;
    if (/sample|preview|excerpt/i.test(name)) score -= 20;

    // Prefer readable sizes between 100 KB and 35 MB
    if (sizeNum >= 100 * 1024 && sizeNum <= 35 * 1024 * 1024) {
      score += 20;
    } else if (sizeNum > 0 && sizeNum < 20 * 1024) {
      score -= 15;
    } else if (sizeNum > 100 * 1024 * 1024) {
      score -= 15;
    }

    return { file, score, sizeNum };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.sizeNum || Number.MAX_SAFE_INTEGER) - (b.sizeNum || Number.MAX_SAFE_INTEGER);
  });

  return scored[0]?.file ?? null;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = options.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('AbortError', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function fetchOpenLibraryCover(
  title: string,
  signal?: AbortSignal
): Promise<string | undefined> {
  const cleanTitle = title.replace(/[:;()[\]]/g, ' ').trim();
  if (cleanTitle.length < 3) return undefined;

  try {
    const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(cleanTitle)}&limit=3`;
    const res = await fetchWithTimeout(url, { signal }, 6500);
    if (!res.ok) return undefined;
    const data = (await res.json()) as OpenLibraryResponse;
    const docWithCover = (data.docs ?? []).find((d) => typeof d.cover_i === 'number' && d.cover_i > 0);
    if (docWithCover?.cover_i) {
      return `https://covers.openlibrary.org/b/id/${docWithCover.cover_i}-L.jpg`;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function expandTermsWithGemini(
  query: string,
  category: string | undefined,
  language: SearchLanguage,
  signal?: AbortSignal
): Promise<{ terms: string[]; warning?: string }> {
  try {
    const res = await fetchWithTimeout(
      '/api/gemini/expand',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, category, language }),
        signal,
      },
      14000
    );
    const data = (await res.json()) as { terms?: string[]; error?: string };
    if (!res.ok) {
      return { terms: [], warning: data.error || 'Expansão inteligente indisponível no momento.' };
    }
    return { terms: Array.isArray(data.terms) ? data.terms : [] };
  } catch {
    return { terms: [], warning: 'Não foi possível expandir os termos com IA; usando busca direta.' };
  }
}

async function searchGroundingWithGemini(
  query: string,
  category: string | undefined,
  language: SearchLanguage,
  signal?: AbortSignal
): Promise<{
  candidates: SearchCandidate[];
  discardedCitations: number;
  note?: string;
  warning?: string;
}> {
  try {
    const res = await fetchWithTimeout(
      '/api/gemini/grounding',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, category, language }),
        signal,
      },
      25000
    );
    const data = (await res.json()) as {
      results?: Array<{
        title: string;
        pdfUrl: string;
        category: string;
        synopsis: string;
        language: string;
      }>;
      discardedCitations?: number;
      note?: string;
      error?: string;
    };

    if (!res.ok) {
      return {
        candidates: [],
        discardedCitations: 0,
        warning: data.error || 'Google Search Grounding indisponível.',
      };
    }

    const candidates: SearchCandidate[] = (data.results ?? [])
      .filter((r) => isStrictPdfUrl(r.pdfUrl))
      .map((r, i) => ({
        id: `grounding_${Date.now()}_${i}`,
        title: r.title || 'Documento PDF público',
        author: 'Acervo aberto (Web)',
        year: 's.d.',
        language: formatLanguageLabel(r.language),
        category: r.category || category || 'Ocultismo',
        tags: [r.category || category || 'Domínio Público'],
        imageUrl: '',
        synopsis: r.synopsis,
        rawDescription: r.synopsis,
        pdfUrl: r.pdfUrl,
        source: 'google_search',
      }));

    return {
      candidates,
      discardedCitations: data.discardedCitations ?? 0,
      note: data.note,
    };
  } catch {
    return {
      candidates: [],
      discardedCitations: 0,
      warning: 'Tempo esgotado ou falha ao consultar Google Search Grounding.',
    };
  }
}

async function curateWithGemini(
  candidates: SearchCandidate[],
  requestedCategory: string | undefined,
  signal?: AbortSignal
): Promise<{ warning?: string }> {
  if (candidates.length === 0) return {};

  try {
    const payload = candidates.map((c) => ({
      id: c.id,
      title: c.title,
      author: c.author,
      year: c.year,
      language: c.language,
      subject: c.subject || '',
      description: c.rawDescription || '',
    }));

    const res = await fetchWithTimeout(
      '/api/gemini/curate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: payload, requestedCategory }),
        signal,
      },
      28000
    );

    const data = (await res.json()) as {
      curated?: Array<{
        id: string;
        synopsis: string;
        category: string;
        tags: string[];
      }>;
      error?: string;
    };

    if (!res.ok) {
      return { warning: data.error || 'Curadoria em português indisponível no momento.' };
    }

    const byId = new Map((data.curated ?? []).map((item) => [item.id, item]));
    for (const candidate of candidates) {
      const curated = byId.get(candidate.id);
      if (curated) {
        if (curated.synopsis) candidate.synopsis = curated.synopsis;
        if (curated.category) candidate.category = curated.category;
        if (curated.tags?.length > 0) candidate.tags = curated.tags;
      }
    }

    return {};
  } catch {
    return { warning: 'Curadoria em português falhou; mantidas as descrições originais.' };
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const currentIndex = cursor;
      cursor += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

/**
 * Hybrid search engine:
 * 1) Internet Archive advancedsearch + real metadata/{id} files[] verification (.pdf strictly enforced)
 * 2) Open Library cover fallback lookup
 * 3) Gemini server-side expansion, Google Search Grounding (hybrid mode), and PT-BR curation
 */
export async function executeHybridSearch(options: SearchOptions): Promise<SearchExecutionResult> {
  const {
    query,
    category,
    language,
    limit,
    sourceMode,
    useGeminiExpansion,
    useGeminiCuration,
    page = 1,
    signal,
    onProgress,
  } = options;

  const warnings: string[] = [];
  const baseTerms: string[] = [];
  const catDef = findCategoryByLabel(category);

  if (query.trim()) {
    baseTerms.push(query.trim());
  }
  if (catDef) {
    baseTerms.push(...catDef.queryTerms.slice(0, 3));
  } else if (category?.trim()) {
    baseTerms.push(category.trim());
  }

  if (baseTerms.length === 0) {
    baseTerms.push('alchemy', 'grimoire', 'occultism');
  }

  let searchTerms = Array.from(new Set(baseTerms));
  let expandedTerms: string[] = [];

  if (useGeminiExpansion) {
    onProgress?.('Expandindo termos em PT, EN, ES e Latim...');
    const expanded = await expandTermsWithGemini(query, category, language, signal);
    if (expanded.terms.length > 0) {
      expandedTerms = expanded.terms;
      searchTerms = Array.from(new Set([...(query.trim() ? [query.trim()] : []), ...expanded.terms, ...baseTerms])).slice(0, 6);
    }
    if (expanded.warning) warnings.push(expanded.warning);
  }

  // 1. Internet Archive advancedsearch
  onProgress?.('Consultando acervo do Internet Archive...');
  const archiveQuery = buildArchiveQuery(searchTerms, language);
  const searchUrl =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(archiveQuery)}` +
    `&fl[]=identifier,title,creator,description,language,year,subject` +
    `&rows=25&page=${page}&output=json`;

  let docs: ArchiveDoc[] = [];
  let totalArchiveHits = 0;

  try {
    const res = await fetchWithTimeout(searchUrl, { signal }, 15000);
    if (!res.ok) {
      throw new Error(`Internet Archive retornou status ${res.status}`);
    }
    const data = (await res.json()) as {
      response?: { numFound?: number; docs?: ArchiveDoc[] };
    };
    docs = data.response?.docs ?? [];
    totalArchiveHits = data.response?.numFound ?? docs.length;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new Error(
      'Não foi possível conectar ao Internet Archive neste momento. Verifique sua conexão e tente novamente.'
    );
  }

  let discardedNoPdf = 0;
  const candidates: SearchCandidate[] = [];

  // Process metadata in controlled concurrency batches of 4
  const docsToInspect = docs.filter((d) => typeof d.identifier === 'string' && d.identifier.trim().length > 0);
  if (docsToInspect.length > 0) {
    onProgress?.(`Verificando arquivos .pdf reais em ${docsToInspect.length} registros...`);
  }

  await runWithConcurrency(docsToInspect, 4, async (doc) => {
    if (candidates.length >= limit) return;
    if (signal?.aborted) throw new DOMException('AbortError', 'AbortError');

    const identifier = String(doc.identifier).trim();
    const metaUrl = `https://archive.org/metadata/${encodeURIComponent(identifier)}`;

    try {
      const metaRes = await fetchWithTimeout(metaUrl, { signal }, 9500);
      if (!metaRes.ok) {
        discardedNoPdf += 1;
        return;
      }
      const meta = (await metaRes.json()) as ArchiveMetadataResponse;
      const files = Array.isArray(meta.files) ? meta.files : [];
      const bestPdf = selectBestPdfFile(files);

      if (!bestPdf || !bestPdf.name) {
        discardedNoPdf += 1;
        return;
      }

      const pdfUrl = buildArchivePdfUrl(identifier, bestPdf.name);
      if (!isStrictPdfUrl(pdfUrl)) {
        discardedNoPdf += 1;
        return;
      }

      if (candidates.length >= limit) return;

      const title = firstString(doc.title) || firstString(meta.metadata?.title) || identifier;
      const author = firstString(doc.creator) || firstString(meta.metadata?.creator) || 'Autor desconhecido';
      const rawYear =
        firstString(doc.year) || firstString(meta.metadata?.year) || firstString(meta.metadata?.date);
      const yearMatch = rawYear.match(/\b(1[4-9]\d{2}|20\d{2})\b/);
      const year = yearMatch ? yearMatch[1] : rawYear || 's.d.';

      const rawLang = firstString(doc.language) || firstString(meta.metadata?.language);
      const rawDesc = stripHtmlTags(
        firstString(doc.description) || firstString(meta.metadata?.description)
      );
      const subject = joinString(doc.subject) || joinString(meta.metadata?.subject);

      const candidate: SearchCandidate = {
        id: `ia_${identifier}`,
        identifier,
        title,
        author,
        year,
        language: formatLanguageLabel(rawLang),
        category: category || catDef?.label || 'Ocultismo',
        tags: subject
          ? subject
              .split(/[,;]/)
              .map((s) => s.trim())
              .filter((s) => s.length >= 2 && s.length <= 32)
              .slice(0, 5)
          : [],
        imageUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
        synopsis:
          rawDesc.length > 0
            ? rawDesc.slice(0, 520) + (rawDesc.length > 520 ? '...' : '')
            : `Obra catalogada no Internet Archive${subject ? ` sobre ${subject.slice(0, 120)}` : ''}. Sem descrição detalhada nos metadados originais.`,
        rawDescription: rawDesc.slice(0, 900),
        subject: subject.slice(0, 300),
        pdfUrl,
        fileSize: formatBytes(bestPdf.size),
        source: 'archive.org',
      };

      if (!isDuplicateBook(candidate, candidates)) {
        candidates.push(candidate);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      discardedNoPdf += 1;
    }
  });

  // 2. Hybrid mode: Google Search Grounding for additional real .pdf links
  let groundingNote: string | undefined;
  if (sourceMode === 'hybrid') {
    onProgress?.('Buscando links diretos .pdf via Google Search Grounding...');
    const grounding = await searchGroundingWithGemini(query, category, language, signal);
    groundingNote = grounding.note;
    discardedNoPdf += grounding.discardedCitations;
    if (grounding.warning) warnings.push(grounding.warning);

    for (const item of grounding.candidates) {
      if (!isDuplicateBook(item, candidates)) {
        candidates.push(item);
      }
    }
  }

  // 3. Enrich with Open Library covers (in parallel with small concurrency)
  if (candidates.length > 0) {
    onProgress?.('Consultando capas complementares na Open Library...');
    await runWithConcurrency(candidates.slice(0, 10), 4, async (candidate) => {
      const olCover = await fetchOpenLibraryCover(candidate.title, signal);
      if (olCover) {
        if (!candidate.imageUrl) {
          candidate.imageUrl = olCover;
        } else {
          candidate.fallbackImageUrl = olCover;
        }
      }
    });
  }

  // 4. Optional PT-BR curation with Gemini
  if (useGeminiCuration && candidates.length > 0) {
    onProgress?.('Curando sinopses em português e categorizando...');
    const curationResult = await curateWithGemini(candidates.slice(0, 16), category, signal);
    if (curationResult.warning) warnings.push(curationResult.warning);
  }

  return {
    candidates: candidates.slice(0, sourceMode === 'hybrid' ? limit + 6 : limit),
    discardedNoPdf,
    expandedTerms,
    groundingNote,
    aiWarning: warnings.length > 0 ? warnings.join(' ') : undefined,
    totalArchiveHits,
  };
}
