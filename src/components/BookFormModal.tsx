import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { CATEGORY_LABELS } from '../constants/categories.ts';
import type { SavedBook } from '../types.ts';
import { cleanPdfUrl, isSafeHttpUrl, isStrictPdfUrl } from '../utils/validators.ts';
import { BookCover } from './BookCover.tsx';

interface BookFormModalProps {
  open: boolean;
  editingBook: SavedBook | null;
  onClose: () => void;
  onSubmit: (data: {
    title: string;
    author: string;
    year: string;
    language: string;
    category: string;
    tags: string[];
    imageUrl: string;
    synopsis: string;
    pdfUrl: string;
    source: SavedBook['source'];
  }) => Promise<void>;
}

export function BookFormModal({ open, editingBook, onClose, onSubmit }: BookFormModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [year, setYear] = useState('');
  const [language, setLanguage] = useState('Português');
  const [category, setCategory] = useState('Ocultismo');
  const [tagsInput, setTagsInput] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingBook) {
      setTitle(editingBook.title);
      setAuthor(editingBook.author);
      setYear(editingBook.year);
      setLanguage(editingBook.language);
      setCategory(editingBook.category);
      setTagsInput(editingBook.tags.join(', '));
      setImageUrl(editingBook.imageUrl);
      setPdfUrl(editingBook.pdfUrl);
      setSynopsis(editingBook.synopsis);
    } else {
      setTitle('');
      setAuthor('');
      setYear('');
      setLanguage('Português');
      setCategory('Ocultismo');
      setTagsInput('');
      setImageUrl('');
      setPdfUrl('');
      setSynopsis('');
    }
    setError('');
  }, [open, editingBook]);

  if (!open) return null;

  const pdfTrimmed = pdfUrl.trim();
  const pdfValid = pdfTrimmed.length > 0 && isStrictPdfUrl(pdfTrimmed);
  const imageTrimmed = imageUrl.trim();
  const imageValid = !imageTrimmed || isSafeHttpUrl(imageTrimmed);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Informe o nome do livro.');
      return;
    }

    if (!isStrictPdfUrl(pdfTrimmed)) {
      setError(
        'O link direto do PDF é obrigatório, deve usar http:// ou https:// e terminar exatamente com ".pdf".'
      );
      return;
    }

    if (imageTrimmed && !isSafeHttpUrl(imageTrimmed)) {
      setError('O link da capa precisa começar com http:// ou https://.');
      return;
    }

    setSaving(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);

      await onSubmit({
        title: title.trim(),
        author: author.trim() || 'Autor desconhecido',
        year: year.trim() || 's.d.',
        language: language.trim() || 'Não informado',
        category,
        tags,
        imageUrl: imageTrimmed,
        synopsis: synopsis.trim(),
        pdfUrl: cleanPdfUrl(pdfTrimmed),
        source: editingBook ? editingBook.source : 'manual',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar registro.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-form-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#2b2440] bg-[#171324] shadow-2xl md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2b2440] px-5 py-4">
          <h2 id="book-form-title" className="font-serif text-2xl font-semibold text-[#f3effa]">
            {editingBook ? 'Editar registro' : 'Adicionar livro manualmente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#b4a9c7] transition-colors hover:bg-[#1e1930] hover:text-[#f3effa] cursor-pointer"
            aria-label="Fechar modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-[110px_1fr]">
            <div className="hidden md:block">
              <BookCover imageUrl={imageValid ? imageTrimmed : ''} title={title || 'Nova obra'} className="h-36 w-full" compact />
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
                  Nome do livro *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Corpus Hermeticum"
                  className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3.5 text-sm text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
                    Autor
                  </label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Nome do autor"
                    className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3.5 text-sm text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
                      Ano
                    </label>
                    <input
                      type="text"
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      placeholder="Ex.: 1906"
                      className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-sm tabular-nums text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
                      Idioma
                    </label>
                    <input
                      type="text"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      placeholder="Português"
                      className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-sm text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-[#b4a9c7]">
                Link direto do PDF (obrigatório terminar em .pdf) *
              </label>
              {pdfTrimmed && (
                <span className={`text-[11px] font-medium ${pdfValid ? 'text-[#d4af37]' : 'text-rose-400'}`}>
                  {pdfValid ? 'URL .pdf válida' : 'Deve terminar em .pdf'}
                </span>
              )}
            </div>
            <input
              type="url"
              required
              value={pdfUrl}
              onChange={(e) => setPdfUrl(e.target.value)}
              placeholder="https://archive.org/download/exemplo/livro.pdf"
              className={`min-h-[44px] w-full rounded-lg border bg-[#0e0b16] px-3.5 font-mono text-xs text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37] ${
                pdfTrimmed && !pdfValid ? 'border-rose-500/70' : 'border-[#2b2440]'
              }`}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
              Link da imagem da capa (opcional)
            </label>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://archive.org/services/img/exemplo"
              className={`min-h-[44px] w-full rounded-lg border bg-[#0e0b16] px-3.5 font-mono text-xs text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37] ${
                !imageValid ? 'border-rose-500/70' : 'border-[#2b2440]'
              }`}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3 text-sm text-[#f3effa] focus:border-[#d4af37]"
              >
                {CATEGORY_LABELS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
                Tags (separadas por vírgula)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="hermetismo, domínio público"
                className="min-h-[44px] w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3.5 text-sm text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#b4a9c7]">
              Sinopse em Português
            </label>
            <textarea
              rows={4}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="Resumo objetivo baseado nos metadados ou na obra real..."
              className="w-full rounded-lg border border-[#2b2440] bg-[#0e0b16] px-3.5 py-2.5 text-sm leading-relaxed text-[#f3effa] placeholder:text-[#827699] focus:border-[#d4af37]"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[#2b2440] pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-[#2b2440] px-5 text-sm font-medium text-[#b4a9c7] transition-colors hover:border-[#3d335b] hover:text-[#f3effa] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-lg bg-[#d4af37] px-6 text-sm font-semibold text-[#0e0b16] transition-colors hover:bg-[#e3c868] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Salvando...' : editingBook ? 'Salvar alterações' : 'Adicionar ao painel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
