import { useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Compass,
  Loader2,
  Search,
  Square,
  AlertCircle,
} from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  PRINCIPAL_CATEGORIES,
  RELATED_CATEGORIES,
} from '../constants/categories.ts';
import { executeHybridSearch } from '../services/searchService.ts';
import type {
  SavedBook,
  SearchCandidate,
  SearchLanguage,
  SearchLogEntry,
  SearchSourceMode,
} from '../types.ts';
import { isDuplicateBook } from '../utils/validators.ts';
import { BookCover } from './BookCover.tsx';
import { LinkDisplay } from './LinkDisplay.tsx';

interface SearchTabProps {
  savedBooks: SavedBook[];
  onSaveCandidate: (candidate: SearchCandidate) => Promise<boolean>;
  onSaveBatch: (candidates: SearchCandidate[]) => Promise<{ added: number; skipped: number }>;
  onAddLog: (entry: Omit<SearchLogEntry, 'id' | 'timestamp'>) => Promise<void>;
  onCopy: (text: string, label: string) => void;
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

const SOURCE_LABELS: Record<SearchCandidate['source'], string> = {
  'archive.org': 'Internet Archive',
  google_search: 'Google Search Grounding',
  manual: 'Manual',
};

export function SearchTab({
  savedBooks,
  onSaveCandidate,
  onSaveBatch,
  onAddLog,
  onCopy,
  onNotify,
}: SearchTabProps) {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [language, setLanguage] = useState<SearchLanguage>('all');
  const [limit, setLimit] = useState<5 | 10 | 20>(10);
  const [sourceMode, setSourceMode] = useState<SearchSourceMode>('archive');
  const [autoSave, setAutoSave] = useState(false);
  const [useGeminiExpansion, setUseGeminiExpansion] = useState(true);
  const [useGeminiCuration, setUseGeminiCuration] = useState(true);
  const [showAllRelated, setShowAllRelated] = useState(false);

  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [results, setResults] = useState<SearchCandidate[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchMeta, setSearchMeta] = useState<{
    discardedNoPdf: number;
    expandedTerms: string[];
    groundingNote?: string;
    aiWarning?: string;
    totalArchiveHits: number;
    error?: string;
  } | null>(null);

  // Batch exploration across categories
  const [exploring, setExploring] = useState(false);
  const [exploreProgress, setExploreProgress] = useState({ current: 0, total: 0, label: '' });
  const [exploreLogs, setExploreLogs] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const isAlreadySaved = (candidate: SearchCandidate) =>
    isDuplicateBook(candidate, savedBooks);

  const unsavedCount = results.filter((r) => !isAlreadySaved(r)).length;

  const handleSearch = async (overrideCategory?: string) => {
    const categoryToUse = overrideCategory !== undefined ? overrideCategory : selectedCategory;
    if (!query.trim() && !categoryToUse) {
      onNotify('Digite um termo ou selecione uma categoria para pesquisar.', 'info');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setHasSearched(true);
    setProgressText('Iniciando consulta real...');
    setSearchMeta(null);

    try {
      const outcome = await executeHybridSearch({
        query: query.trim(),
        category: categoryToUse || undefined,
        language,
        limit,
        sourceMode,
        useGeminiExpansion,
        useGeminiCuration,
        signal: controller.signal,
        onProgress: (msg) => setProgressText(msg),
      });

      setResults(outcome.candidates);
      let savedCount = 0;

      if (autoSave && outcome.candidates.length > 0) {
        const res = await onSaveBatch(outcome.candidates);
        savedCount = res.added;
        if (res.added > 0) {
          onNotify(`${res.added} livro(s) salvo(s) automaticamente no painel.`, 'success');
        }
      }

      setSearchMeta({
        discardedNoPdf: outcome.discardedNoPdf,
        expandedTerms: outcome.expandedTerms,
        groundingNote: outcome.groundingNote,
        aiWarning: outcome.aiWarning,
        totalArchiveHits: outcome.totalArchiveHits,
      });

      await onAddLog({
        query: query.trim() || categoryToUse,
        category: categoryToUse || undefined,
        language,
        sourceMode,
        foundValid: outcome.candidates.length,
        discardedNoPdf: outcome.discardedNoPdf,
        savedCount,
        note: outcome.aiWarning || outcome.groundingNote,
      });

      if (outcome.candidates.length > 0) {
        onNotify(`${outcome.candidates.length} PDF(s) real(is) verificado(s).`, 'success');
      } else {
        onNotify('Nenhum link direto terminado em ".pdf" foi encontrado nesta busca.', 'info');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setProgressText('Busca cancelada.');
        return;
      }
      const message = err instanceof Error ? err.message : 'Erro inesperado ao realizar busca.';
      setResults([]);
      setSearchMeta({
        discardedNoPdf: 0,
        expandedTerms: [],
        totalArchiveHits: 0,
        error: message,
      });
      onNotify(message, 'error');
    } finally {
      setLoading(false);
      setProgressText('');
    }
  };

  const handleExploreAll = async () => {
    const queue = selectedCategory
      ? [selectedCategory, ...PRINCIPAL_CATEGORIES.map((c) => c.label).filter((l) => l !== selectedCategory)]
      : PRINCIPAL_CATEGORIES.map((c) => c.label);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setExploring(true);
    setHasSearched(true);
    setResults([]);
    setExploreLogs([]);
    setSearchMeta(null);
    setExploreProgress({ current: 0, total: queue.length, label: queue[0] || '' });

    const aggregated: SearchCandidate[] = [];
    let totalDiscarded = 0;
    let totalSaved = 0;

    try {
      for (let i = 0; i < queue.length; i += 1) {
        if (controller.signal.aborted) break;
        const catLabel = queue[i];
        setExploreProgress({ current: i + 1, total: queue.length, label: catLabel });
        setExploreLogs((prev) => [`Buscando "${catLabel}"...`, ...prev]);

        try {
          const outcome = await executeHybridSearch({
            query: '',
            category: catLabel,
            language,
            limit: 5,
            sourceMode: 'archive',
            useGeminiExpansion: false,
            useGeminiCuration: useGeminiCuration,
            signal: controller.signal,
          });

          totalDiscarded += outcome.discardedNoPdf;

          const fresh = outcome.candidates.filter(
            (cand) => !isDuplicateBook(cand, aggregated)
          );
          aggregated.push(...fresh);
          setResults([...aggregated]);

          let savedThisRound = 0;
          if (autoSave && fresh.length > 0) {
            const batch = await onSaveBatch(fresh);
            savedThisRound = batch.added;
            totalSaved += batch.added;
          }

          setExploreLogs((prev) => [
            `${catLabel}: ${fresh.length} PDF(s) válido(s), ${outcome.discardedNoPdf} descartado(s)${
              autoSave ? `, ${savedThisRound} salvo(s)` : ''
            }.`,
            ...prev,
          ]);

          await onAddLog({
            query: `Exploração: ${catLabel}`,
            category: catLabel,
            language,
            sourceMode: 'archive',
            foundValid: fresh.length,
            discardedNoPdf: outcome.discardedNoPdf,
            savedCount: savedThisRound,
          });
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') break;
          setExploreLogs((prev) => [`Falha ao consultar "${catLabel}". Prosseguindo...`, ...prev]);
        }
      }

      setSearchMeta({
        discardedNoPdf: totalDiscarded,
        expandedTerms: [],
        totalArchiveHits: aggregated.length,
      });

      if (!controller.signal.aborted) {
        onNotify(
          `Exploração concluída: ${aggregated.length} PDF(s) real(is)${
            autoSave ? ` (${totalSaved} salvo(s))` : ''
          }.`,
          'success'
        );
      }
    } finally {
      setExploring(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setLoading(false);
    setExploring(false);
    setProgressText('');
  };

  const handleSaveAll = async () => {
    const unsaved = results.filter((r) => !isAlreadySaved(r));
    if (unsaved.length === 0) return;
    const outcome = await onSaveBatch(unsaved);
    onNotify(
      `${outcome.added} livro(s) salvo(s)${
        outcome.skipped > 0 ? ` (${outcome.skipped} duplicata(s) ignorada(s))` : ''
      }.`,
      'success'
    );
  };

  const isBusy = loading || exploring;

  return (
    <div className="space-y-6">
      <section className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#f3effa] sm:text-4xl">
          Pesquisar & Garimpar
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#b4a9c7]">
          Consulte acervos abertos reais (Internet Archive, Open Library e Google Search Grounding opcional) com verificação estrita de links terminados em <span className="font-mono text-xs text-[#d4af37]">.pdf</span>.
        </p>
      </section>

      {/* Search Form Card */}
      <section className="space-y-5 rounded-2xl border border-[#2b2440] bg-[#171324] p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#827699]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isBusy) {
                  void handleSearch();
                }
              }}
              placeholder="Título, autor, tradição ou tema (ex.: Umbanda, Alquimia, Grimoire)..."
              className="min-h-[48px] w-full rounded-xl border border-[#2b2440] bg-[#0e0b16] pr-4 pl-10 text-sm text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
            />
          </div>
          {isBusy ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-6 text-sm font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="h-4 w-4 fill-current" />
              <span>Parar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSearch()}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-6 text-sm font-semibold text-[#0e0b16] transition-colors hover:bg-[#e3c868] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-4 w-4" />
              <span>Pesquisar PDFs</span>
            </button>
          )}
        </div>

        {/* Categories */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#b4a9c7]">
              Categorias principais
            </span>
            {selectedCategory && (
              <button
                type="button"
                onClick={() => setSelectedCategory('')}
                className="text-xs text-[#d4af37] hover:underline cursor-pointer"
              >
                Limpar seleção
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {PRINCIPAL_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.label;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(active ? '' : cat.label)}
                  className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#e3c868]'
                      : 'border-[#2b2440] bg-[#0e0b16]/60 text-[#b4a9c7] hover:border-[#3d335b] hover:text-[#f3effa]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowAllRelated((v) => !v)}
              className="text-xs font-medium text-[#b4a9c7] underline decoration-[#2b2440] underline-offset-4 hover:text-[#f3effa] cursor-pointer"
            >
              {showAllRelated
                ? 'Ocultar temas relacionados'
                : `Mostrar mais ${RELATED_CATEGORIES.length} temas relacionados`}
            </button>
            {showAllRelated && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {RELATED_CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.label;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(active ? '' : cat.label)}
                      className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#e3c868]'
                          : 'border-[#2b2440] bg-[#0e0b16]/60 text-[#b4a9c7] hover:border-[#3d335b] hover:text-[#f3effa]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Parameters */}
        <div className="grid grid-cols-1 gap-3 border-t border-[#2b2440] pt-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">Idioma</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SearchLanguage)}
              className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-sm text-[#f3effa] focus:border-[#d4af37]"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
              Quantidade por busca
            </label>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value) as 5 | 10 | 20)}
              className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-sm tabular-nums text-[#f3effa] focus:border-[#d4af37]"
            >
              <option value={5}>5 resultados</option>
              <option value={10}>10 resultados</option>
              <option value={20}>20 resultados</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">Fonte de busca</label>
            <select
              value={sourceMode}
              onChange={(e) => setSourceMode(e.target.value as SearchSourceMode)}
              className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-sm text-[#f3effa] focus:border-[#d4af37]"
            >
              <option value="archive">Archive.org (rápido e garantido)</option>
              <option value="hybrid">Híbrido (Archive + Google Search Grounding)</option>
            </select>
          </div>
        </div>

        {/* Toggles & Explore All */}
        <div className="flex flex-col gap-4 border-t border-[#2b2440] pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-[#f3effa]">
              <input
                type="checkbox"
                checked={autoSave}
                onChange={(e) => setAutoSave(e.target.checked)}
                className="h-4 w-4 rounded border-[#2b2440] bg-[#0e0b16] accent-[#d4af37]"
              />
              <span>Salvar automaticamente resultados válidos</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-[#b4a9c7]">
              <input
                type="checkbox"
                checked={useGeminiExpansion}
                onChange={(e) => setUseGeminiExpansion(e.target.checked)}
                className="h-4 w-4 rounded border-[#2b2440] bg-[#0e0b16] accent-[#d4af37]"
              />
              <span>Expandir termos (PT/EN/ES/Latim)</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-[#b4a9c7]">
              <input
                type="checkbox"
                checked={useGeminiCuration}
                onChange={(e) => setUseGeminiCuration(e.target.checked)}
                className="h-4 w-4 rounded border-[#2b2440] bg-[#0e0b16] accent-[#d4af37]"
              />
              <span>Sinopse curada em PT-BR</span>
            </label>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleExploreAll()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#d4af37]/50 bg-[#d4af37]/10 px-4 text-xs font-semibold text-[#e3c868] transition-colors hover:bg-[#d4af37]/20 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="h-4 w-4" />
            <span>Explorar Todas as Categorias</span>
          </button>
        </div>
      </section>

      {/* Progress / Exploration Status */}
      {(loading || exploring) && (
        <section className="space-y-3 rounded-2xl border border-[#2b2440] bg-[#171324] p-4 sm:p-5">
          <div className="flex items-center gap-3 text-sm text-[#f3effa]">
            <Loader2 className="h-4 w-4 animate-spin text-[#d4af37] shrink-0" />
            <span>
              {exploring
                ? `Explorando (${exploreProgress.current}/${exploreProgress.total}): ${exploreProgress.label}`
                : progressText || 'Consultando fontes reais...'}
            </span>
          </div>

          {exploring && exploreProgress.total > 0 && (
            <>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0e0b16]">
                <div
                  className="h-full bg-[#d4af37] transition-all duration-300"
                  style={{
                    width: `${Math.round((exploreProgress.current / exploreProgress.total) * 100)}%`,
                  }}
                />
              </div>
              {exploreLogs.length > 0 && (
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg bg-[#0e0b16] p-3 font-mono text-[11px] text-[#b4a9c7]">
                  {exploreLogs.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Search Summary Metadata */}
      {searchMeta && !loading && (
        <section className="space-y-2 border-b border-[#2b2440] pb-4 text-xs text-[#b4a9c7]">
          {searchMeta.error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{searchMeta.error}</span>
            </div>
          )}

          {!searchMeta.error && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <span className="font-medium text-[#f3effa]">
                  {results.length} PDF(s) válido(s) exibido(s)
                </span>
                <span aria-hidden="true">·</span>
                <span>{searchMeta.discardedNoPdf} descartado(s) sem link .pdf real</span>
                {searchMeta.expandedTerms.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Termos: {searchMeta.expandedTerms.join(', ')}</span>
                  </>
                )}
              </div>

              {unsavedCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSaveAll()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#d4af37] px-3.5 text-xs font-semibold text-[#0e0b16] hover:bg-[#e3c868] whitespace-nowrap cursor-pointer"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>Salvar todos os novos ({unsavedCount})</span>
                </button>
              )}
            </div>
          )}

          {searchMeta.groundingNote && (
            <p className="text-[#827699]">{searchMeta.groundingNote}</p>
          )}
          {searchMeta.aiWarning && (
            <p className="text-amber-300/90">{searchMeta.aiWarning}</p>
          )}
        </section>
      )}

      {/* Results List */}
      {!loading && results.length > 0 && (
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {results.map((item) => {
            const saved = isAlreadySaved(item);
            return (
              <article
                key={item.id}
                className="flex flex-col gap-4 rounded-2xl border border-[#2b2440] bg-[#171324] p-4 sm:p-5"
              >
                <div className="flex gap-4">
                  <BookCover
                    imageUrl={item.imageUrl}
                    fallbackImageUrl={item.fallbackImageUrl}
                    title={item.title}
                    className="h-36 w-24 shrink-0 sm:h-40 sm:w-28"
                  />

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#b4a9c7]">
                      <span className="font-medium text-[#d4af37]">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.language}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.year}</span>
                      {item.fileSize && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{item.fileSize}</span>
                        </>
                      )}
                    </div>

                    <h2 className="font-serif text-xl font-semibold leading-snug text-[#f3effa] line-clamp-2">
                      {item.title}
                    </h2>
                    <p className="text-xs text-[#b4a9c7] truncate">{item.author}</p>

                    <p className="text-xs leading-relaxed text-[#f3effa]/85 line-clamp-3">
                      {item.synopsis}
                    </p>

                    <div className="pt-1 text-[11px] text-[#827699]">
                      Fonte: {SOURCE_LABELS[item.source]}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 border-t border-[#2b2440] pt-3">
                  <LinkDisplay
                    label="Link direto .pdf"
                    url={item.pdfUrl}
                    isPdf
                    onCopy={onCopy}
                    compact
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[#827699] truncate max-w-[260px]">
                      {item.tags.length > 0 ? item.tags.join(' · ') : 'Domínio público / acesso aberto'}
                    </span>

                    <button
                      type="button"
                      disabled={saved}
                      onClick={() => void onSaveCandidate(item)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        saved
                          ? 'border border-[#2b2440] bg-[#0e0b16] text-[#827699] cursor-default'
                          : 'border border-[#d4af37]/60 bg-[#d4af37]/15 text-[#e3c868] hover:bg-[#d4af37]/25 cursor-pointer'
                      }`}
                    >
                      {saved ? (
                        <>
                          <BookmarkCheck className="h-4 w-4 text-[#d4af37]" />
                          <span>Já salvo</span>
                        </>
                      ) : (
                        <>
                          <Bookmark className="h-4 w-4" />
                          <span>Salvar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Honest Empty State after Search */}
      {!loading && !exploring && hasSearched && results.length === 0 && !searchMeta?.error && (
        <section className="rounded-2xl border border-[#2b2440] bg-[#171324] px-6 py-12 text-center">
          <h2 className="font-serif text-2xl font-semibold text-[#f3effa]">
            Nenhum PDF real encontrado
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#b4a9c7]">
            A busca não retornou registros com link direto terminado exatamente em{' '}
            <span className="font-mono text-xs text-[#d4af37]">.pdf</span>. Registros sem arquivo PDF real nos metadados do Internet Archive são descartados automaticamente.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {language !== 'all' && (
              <button
                type="button"
                onClick={() => setLanguage('all')}
                className="min-h-[40px] rounded-lg border border-[#d4af37]/50 px-4 text-xs font-semibold text-[#e3c868] hover:bg-[#d4af37]/10 cursor-pointer"
              >
                Mudar para Todos os idiomas
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedCategory('Alquimia');
                setLanguage('all');
              }}
              className="min-h-[40px] rounded-lg border border-[#2b2440] px-4 text-xs font-medium text-[#b4a9c7] hover:text-[#f3effa] cursor-pointer"
            >
              Sugerir: Alquimia (todos os idiomas)
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
