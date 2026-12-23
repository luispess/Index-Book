import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  BookOpen,
  Download,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SavedBook, SortOption, ViewMode } from '../types.ts';
import { isStrictPdfUrl } from '../utils/validators.ts';
import { BookCover } from './BookCover.tsx';
import { LinkDisplay } from './LinkDisplay.tsx';

interface SavedPanelTabProps {
  books: SavedBook[];
  onOpenSearchTab: () => void;
  onAddManual: () => void;
  onEdit: (book: SavedBook) => void;
  onReadSynopsis: (book: SavedBook) => void;
  onRequestDelete: (book: SavedBook) => void;
  onExportJson: () => Promise<void>;
  onExportCsv: () => Promise<void>;
  onImportJson: (content: string) => Promise<void>;
  onCopy: (text: string, label: string) => void;
}

export function SavedPanelTab({
  books,
  onOpenSearchTab,
  onAddManual,
  onEdit,
  onReadSynopsis,
  onRequestDelete,
  onExportJson,
  onExportCsv,
  onImportJson,
  onCopy,
}: SavedPanelTabProps) {
  const [filterText, setFilterText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const book of books) {
      map.set(book.category, (map.get(book.category) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [books]);

  const languages = useMemo(() => {
    const set = new Set<string>();
    for (const book of books) {
      if (book.language) set.add(book.language);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [books]);

  const validPdfCount = useMemo(
    () => books.filter((b) => isStrictPdfUrl(b.pdfUrl)).length,
    [books]
  );

  const filteredBooks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = books.filter((b) => {
      if (categoryFilter !== 'all' && b.category !== categoryFilter) return false;
      if (languageFilter !== 'all' && b.language !== languageFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.synopsis.toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    const sorted = [...list];
    if (sortBy === 'recent') {
      sorted.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    } else if (sortBy === 'title_asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    } else if (sortBy === 'year_desc') {
      sorted.sort((a, b) => {
        const ya = Number.parseInt(a.year, 10) || 0;
        const yb = Number.parseInt(b.year, 10) || 0;
        return yb - ya;
      });
    } else if (sortBy === 'year_asc') {
      sorted.sort((a, b) => {
        const ya = Number.parseInt(a.year, 10) || 9999;
        const yb = Number.parseInt(b.year, 10) || 9999;
        return ya - yb;
      });
    }
    return sorted;
  }, [books, filterText, categoryFilter, languageFilter, sortBy]);

  const handleFileImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      await onImportJson(content);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#f3effa] sm:text-4xl">
            Painel Salvo
          </h1>
          <p className="text-sm text-[#b4a9c7]">
            Acervo local persistente com nome, capa, sinopse em português e link direto{' '}
            <span className="font-mono text-xs text-[#d4af37]">.pdf</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddManual}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 text-xs font-semibold text-[#0e0b16] transition-colors hover:bg-[#e3c868] whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Adicionar Manualmente</span>
          </button>

          <button
            type="button"
            onClick={() => void onExportJson()}
            disabled={books.length === 0}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#2b2440] bg-[#171324] px-3.5 text-xs font-medium text-[#f3effa] transition-colors hover:border-[#3d335b] disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#b4a9c7]" />
            <span>Exportar JSON</span>
          </button>

          <button
            type="button"
            onClick={() => void onExportCsv()}
            disabled={books.length === 0}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#2b2440] bg-[#171324] px-3.5 text-xs font-medium text-[#f3effa] transition-colors hover:border-[#3d335b] disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#b4a9c7]" />
            <span>Exportar CSV</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#2b2440] bg-[#171324] px-3.5 text-xs font-medium text-[#f3effa] transition-colors hover:border-[#3d335b] whitespace-nowrap cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-[#b4a9c7]" />
            <span>Importar JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleFileImport(e)}
            className="hidden"
          />
        </div>
      </section>

      {/* Top Metrics */}
      <section className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[#2b2440] bg-[#171324] px-4 py-3.5">
          <span className="block text-[11px] text-[#b4a9c7]">Livros salvos</span>
          <span className="mt-1 block font-serif text-3xl font-semibold tabular-nums text-[#f3effa]">
            {books.length}
          </span>
        </div>
        <div className="rounded-xl border border-[#2b2440] bg-[#171324] px-4 py-3.5">
          <span className="block text-[11px] text-[#b4a9c7]">Categorias</span>
          <span className="mt-1 block font-serif text-3xl font-semibold tabular-nums text-[#f3effa]">
            {categoryCounts.length}
          </span>
        </div>
        <div className="rounded-xl border border-[#2b2440] bg-[#171324] px-4 py-3.5">
          <span className="block text-[11px] text-[#b4a9c7]">Links .pdf válidos</span>
          <span className="mt-1 block font-serif text-3xl font-semibold tabular-nums text-[#d4af37]">
            {validPdfCount}
          </span>
        </div>
      </section>

      {/* Quick category breakdown filter */}
      {categoryCounts.length > 0 && (
        <section className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#2b2440] pb-4 text-xs">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`transition-colors cursor-pointer ${
              categoryFilter === 'all'
                ? 'font-semibold text-[#d4af37] underline underline-offset-4'
                : 'text-[#b4a9c7] hover:text-[#f3effa]'
            }`}
          >
            Todas ({books.length})
          </button>
          {categoryCounts.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(categoryFilter === cat ? 'all' : cat)}
              className={`tabular-nums transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'font-semibold text-[#d4af37] underline underline-offset-4'
                  : 'text-[#b4a9c7] hover:text-[#f3effa]'
              }`}
            >
              {cat} ({count})
            </button>
          ))}
        </section>
      )}

      {/* Filter Toolbar */}
      {books.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#2b2440] bg-[#171324] p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#827699]" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar por título, autor ou sinopse..."
              className="min-h-[42px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] pr-3 pl-10 text-sm text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoria"
              className="min-h-[42px] rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-xs text-[#f3effa] focus:border-[#d4af37]"
            >
              <option value="all">Todas categorias</option>
              {categoryCounts.map(([cat]) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              aria-label="Filtrar por idioma"
              className="min-h-[42px] rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-xs text-[#f3effa] focus:border-[#d4af37]"
            >
              <option value="all">Todos idiomas</option>
              {languages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Ordenar acervo"
              className="col-span-2 min-h-[42px] rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-xs text-[#f3effa] focus:border-[#d4af37] sm:col-span-1"
            >
              <option value="recent">Mais recente</option>
              <option value="title_asc">Título (A–Z)</option>
              <option value="year_desc">Ano (mais novo)</option>
              <option value="year_asc">Ano (mais antigo)</option>
            </select>

            <div className="col-span-2 flex items-center rounded-lg border border-[#2b2440] bg-[#0e0b16] p-1 sm:col-span-1">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex flex-1 min-h-[34px] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-[#1e1930] text-[#d4af37]'
                    : 'text-[#827699] hover:text-[#f3effa]'
                }`}
                aria-label="Visualização em Cards"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex flex-1 min-h-[34px] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-[#1e1930] text-[#d4af37]'
                    : 'text-[#827699] hover:text-[#f3effa]'
                }`}
                aria-label="Visualização em Tabela"
              >
                <List className="h-3.5 w-3.5" />
                <span>Tabela</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Honest Empty State (zero fabricated books) */}
      {books.length === 0 && (
        <section className="rounded-2xl border border-[#2b2440] bg-[#171324] px-6 py-16 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#2b2440] bg-[#0e0b16] text-[#d4af37]">
            <BookOpen className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <h2 className="font-serif text-2xl font-semibold text-[#f3effa] sm:text-3xl">
            Seu grimório ainda está vazio
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#b4a9c7]">
            Este acervo exibe apenas livros reais com links diretos terminados em{' '}
            <span className="font-mono text-xs text-[#d4af37]">.pdf</span>. Pesquise em bibliotecas abertas ou cadastre uma obra manualmente.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onOpenSearchTab}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-6 text-sm font-semibold text-[#0e0b16] transition-colors hover:bg-[#e3c868] cursor-pointer"
            >
              <Search className="h-4 w-4" />
              <span>Pesquisar livros reais</span>
            </button>
            <button
              type="button"
              onClick={onAddManual}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#2b2440] bg-[#0e0b16] px-6 text-sm font-medium text-[#f3effa] transition-colors hover:border-[#3d335b] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Adicionar manualmente</span>
            </button>
          </div>
        </section>
      )}

      {/* No results matching filter */}
      {books.length > 0 && filteredBooks.length === 0 && (
        <section className="rounded-2xl border border-[#2b2440] bg-[#171324] px-6 py-10 text-center">
          <p className="text-sm text-[#b4a9c7]">
            Nenhum livro corresponde aos filtros selecionados.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterText('');
              setCategoryFilter('all');
              setLanguageFilter('all');
            }}
            className="mt-3 text-xs font-medium text-[#d4af37] hover:underline cursor-pointer"
          >
            Limpar filtros
          </button>
        </section>
      )}

      {/* Cards View */}
      {filteredBooks.length > 0 && viewMode === 'cards' && (
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {filteredBooks.map((book) => (
            <article
              key={book.id}
              className="flex flex-col gap-4 rounded-2xl border border-[#2b2440] bg-[#171324] p-4 sm:p-5"
            >
              {/* Field 1 & 2 top block: Nome + Capa */}
              <div className="flex gap-4">
                <BookCover
                  imageUrl={book.imageUrl}
                  title={book.title}
                  className="h-36 w-24 shrink-0 sm:h-44 sm:w-32"
                />

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#b4a9c7]">
                    <span className="font-medium text-[#d4af37]">{book.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{book.language}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{book.year}</span>
                  </div>

                  <h2 className="font-serif text-xl font-semibold leading-snug text-[#f3effa] sm:text-2xl">
                    {book.title}
                  </h2>
                  <p className="text-xs text-[#b4a9c7]">{book.author}</p>

                  {/* Field 3: Sinopse */}
                  <div className="pt-1">
                    <p className="text-xs leading-relaxed text-[#f3effa]/85 line-clamp-3">
                      {book.synopsis}
                    </p>
                    <button
                      type="button"
                      onClick={() => onReadSynopsis(book)}
                      className="mt-1 text-xs font-medium text-[#d4af37] hover:underline cursor-pointer"
                    >
                      Ver completa
                    </button>
                  </div>
                </div>
              </div>

              {/* Explicit URLs: Field 2 (Link da imagem) + Field 4 (Link direto .pdf) */}
              <div className="space-y-3 border-t border-[#2b2440] pt-4">
                <LinkDisplay
                  label="Link da imagem da capa"
                  url={book.imageUrl}
                  onCopy={onCopy}
                  compact
                />
                <LinkDisplay
                  label="Link direto .pdf"
                  url={book.pdfUrl}
                  isPdf
                  onCopy={onCopy}
                  compact
                />
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-between border-t border-[#2b2440] pt-3">
                <span className="text-[11px] text-[#827699] truncate max-w-[60%]">
                  {book.tags.length > 0 ? book.tags.join(' · ') : `Fonte: ${book.source}`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onEdit(book)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2b2440] px-3 text-xs font-medium text-[#f3effa] transition-colors hover:border-[#d4af37]/50 hover:text-[#e3c868] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDelete(book)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2b2440] px-3 text-xs font-medium text-[#b4a9c7] transition-colors hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Excluir</span>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Table / Links List View */}
      {filteredBooks.length > 0 && viewMode === 'table' && (
        <section className="overflow-hidden rounded-2xl border border-[#2b2440] bg-[#171324]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#2b2440] bg-[#0e0b16]/60 text-[#b4a9c7]">
                  <th className="px-4 py-3 font-medium">Nome do livro</th>
                  <th className="px-4 py-3 font-medium">Capa & Link da imagem</th>
                  <th className="px-4 py-3 font-medium">Sinopse (PT-BR)</th>
                  <th className="px-4 py-3 font-medium">Link direto .pdf</th>
                  <th className="px-4 py-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2b2440]">
                {filteredBooks.map((book) => (
                  <tr key={book.id} className="align-top transition-colors hover:bg-[#1e1930]/50">
                    {/* 1. Nome do livro */}
                    <td className="w-[220px] px-4 py-4">
                      <div className="space-y-1">
                        <span className="block font-medium text-[#d4af37]">{book.category}</span>
                        <h3 className="font-serif text-lg font-semibold leading-snug text-[#f3effa]">
                          {book.title}
                        </h3>
                        <p className="text-[#b4a9c7]">{book.author}</p>
                        <p className="tabular-nums text-[#827699]">
                          {book.year} · {book.language}
                        </p>
                      </div>
                    </td>

                    {/* 2. Capa + Link da imagem */}
                    <td className="w-[220px] px-4 py-4">
                      <div className="space-y-2">
                        <BookCover
                          imageUrl={book.imageUrl}
                          title={book.title}
                          className="h-24 w-16"
                          compact
                        />
                        <LinkDisplay
                          label="Imagem"
                          url={book.imageUrl}
                          onCopy={onCopy}
                          copyButtonText="Copiar"
                          compact
                        />
                      </div>
                    </td>

                    {/* 3. Sinopse */}
                    <td className="w-[240px] px-4 py-4">
                      <p className="leading-relaxed text-[#f3effa]/85 line-clamp-4">
                        {book.synopsis}
                      </p>
                      <button
                        type="button"
                        onClick={() => onReadSynopsis(book)}
                        className="mt-1.5 font-medium text-[#d4af37] hover:underline cursor-pointer"
                      >
                        Ver completa
                      </button>
                    </td>

                    {/* 4. Link direto .pdf */}
                    <td className="min-w-[260px] px-4 py-4">
                      <LinkDisplay
                        label="PDF"
                        url={book.pdfUrl}
                        isPdf
                        onCopy={onCopy}
                        compact
                      />
                    </td>

                    {/* Actions */}
                    <td className="w-[100px] px-4 py-4 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEdit(book)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2b2440] text-[#b4a9c7] hover:border-[#d4af37]/50 hover:text-[#e3c868] cursor-pointer"
                          title="Editar"
                          aria-label={`Editar ${book.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDelete(book)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2b2440] text-[#b4a9c7] hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                          title="Excluir"
                          aria-label={`Excluir ${book.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
