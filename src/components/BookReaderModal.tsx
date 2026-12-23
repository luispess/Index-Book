import { Pencil, X } from 'lucide-react';
import type { SavedBook } from '../types.ts';
import { BookCover } from './BookCover.tsx';
import { LinkDisplay } from './LinkDisplay.tsx';

interface BookReaderModalProps {
  book: SavedBook | null;
  onClose: () => void;
  onEdit: (book: SavedBook) => void;
  onCopy: (text: string, label: string) => void;
}

const SOURCE_LABELS: Record<SavedBook['source'], string> = {
  'archive.org': 'Internet Archive',
  google_search: 'Google Search Grounding',
  manual: 'Cadastro manual',
};

export function BookReaderModal({ book, onClose, onEdit, onCopy }: BookReaderModalProps) {
  if (!book) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#2b2440] bg-[#171324] shadow-2xl md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#2b2440] px-5 py-4">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-[#b4a9c7]">
              <span className="font-medium text-[#d4af37]">{book.category}</span>
              <span aria-hidden="true">·</span>
              <span>{book.language}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{book.year}</span>
            </div>
            <h2
              id="reader-title"
              className="font-serif text-2xl font-semibold leading-tight text-[#f3effa]"
            >
              {book.title}
            </h2>
            <p className="mt-1 text-sm text-[#b4a9c7]">{book.author}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#b4a9c7] transition-colors hover:bg-[#1e1930] hover:text-[#f3effa] cursor-pointer"
            aria-label="Fechar leitura"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <div className="grid gap-5 sm:grid-cols-[150px_1fr]">
            <BookCover
              imageUrl={book.imageUrl}
              title={book.title}
              className="mx-auto aspect-[3/4] w-36 sm:w-full"
            />
            <div className="space-y-4">
              <div>
                <h3 className="font-serif text-lg font-semibold text-[#f3effa]">
                  Sinopse
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#f3effa]/90 whitespace-pre-line">
                  {book.synopsis}
                </p>
              </div>

              {book.tags.length > 0 && (
                <p className="text-xs text-[#827699]">
                  Assuntos: {book.tags.join(' · ')}
                </p>
              )}

              <p className="text-xs text-[#827699]">
                Fonte: {SOURCE_LABELS[book.source]} · Salvo em{' '}
                {new Date(book.savedAt).toLocaleDateString('pt-BR')}
              </p>
            </div>
          </div>

          <div className="space-y-4 border-t border-[#2b2440] pt-4">
            <LinkDisplay
              label="Link direto .pdf"
              url={book.pdfUrl}
              isPdf
              onCopy={onCopy}
            />
            <LinkDisplay
              label="Link da imagem da capa"
              url={book.imageUrl}
              onCopy={onCopy}
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#2b2440] px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(book);
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#2b2440] px-4 text-sm font-medium text-[#f3effa] transition-colors hover:border-[#d4af37]/50 hover:text-[#e3c868] cursor-pointer"
          >
            <Pencil className="h-4 w-4" />
            <span>Editar</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-[#2b2440] px-5 text-sm font-medium text-[#b4a9c7] transition-colors hover:text-[#f3effa] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
