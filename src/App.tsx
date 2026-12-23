/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { BookMarked, Plus, Search, ScrollText } from 'lucide-react';
import { BookFormModal } from './components/BookFormModal.tsx';
import { BookReaderModal } from './components/BookReaderModal.tsx';
import { ConfirmModal } from './components/ConfirmModal.tsx';
import { LogsTab } from './components/LogsTab.tsx';
import { SavedPanelTab } from './components/SavedPanelTab.tsx';
import { SearchTab } from './components/SearchTab.tsx';
import { ToastContainer } from './components/ToastContainer.tsx';
import {
  storageService,
  triggerFileDownload,
} from './services/storageService.ts';
import type {
  AppTab,
  SavedBook,
  SearchCandidate,
  SearchLogEntry,
  ToastMessage,
} from './types.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('panel');
  const [books, setBooks] = useState<SavedBook[]>([]);
  const [logs, setLogs] = useState<SearchLogEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<SavedBook | null>(null);
  const [readingBook, setReadingBook] = useState<SavedBook | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedBook | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);

  const notify = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const reloadData = useCallback(async () => {
    const [loadedBooks, loadedLogs] = await Promise.all([
      storageService.listBooks(),
      storageService.listLogs(),
    ]);
    setBooks(loadedBooks);
    setLogs(loadedLogs);
    setHydrated(true);
  }, []);

  useEffect(() => {
    void reloadData();
  }, [reloadData]);

  const handleCopy = useCallback(
    async (text: string, label: string) => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.focus();
          textarea.select();
          document.execCommand('copy');
          document.body.removeChild(textarea);
        }
        notify(`${label} copiado.`, 'success');
      } catch {
        notify(`Não foi possível copiar ${label.toLowerCase()}.`, 'error');
      }
    },
    [notify]
  );

  const handleSaveCandidate = useCallback(
    async (candidate: SearchCandidate): Promise<boolean> => {
      try {
        const res = await storageService.saveBook({
          title: candidate.title,
          author: candidate.author,
          year: candidate.year,
          language: candidate.language,
          category: candidate.category,
          tags: candidate.tags,
          imageUrl: candidate.imageUrl || candidate.fallbackImageUrl || '',
          synopsis: candidate.synopsis,
          pdfUrl: candidate.pdfUrl,
          source: candidate.source,
        });

        if (res.duplicate) {
          notify('Este livro já existe no painel salvo (duplicata evitada).', 'info');
          return false;
        }
        if (res.saved && res.book) {
          setBooks((prev) => [res.book!, ...prev]);
          notify(`"${res.book.title}" salvo no painel.`, 'success');
          return true;
        }
        return false;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Erro ao salvar livro.', 'error');
        return false;
      }
    },
    [notify]
  );

  const handleSaveBatch = useCallback(
    async (candidates: SearchCandidate[]): Promise<{ added: number; skipped: number }> => {
      try {
        const res = await storageService.saveMany(
          candidates.map((c) => ({
            title: c.title,
            author: c.author,
            year: c.year,
            language: c.language,
            category: c.category,
            tags: c.tags,
            imageUrl: c.imageUrl || c.fallbackImageUrl || '',
            synopsis: c.synopsis,
            pdfUrl: c.pdfUrl,
            source: c.source,
          }))
        );
        if (res.added.length > 0) {
          const updated = await storageService.listBooks();
          setBooks(updated);
        }
        return { added: res.added.length, skipped: res.skippedDuplicates };
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Erro ao salvar lote.', 'error');
        return { added: 0, skipped: 0 };
      }
    },
    [notify]
  );

  const handleAddLog = useCallback(
    async (entry: Omit<SearchLogEntry, 'id' | 'timestamp'>) => {
      try {
        const created = await storageService.addLog(entry);
        setLogs((prev) => [created, ...prev].slice(0, 40));
      } catch {
        // Non-blocking if localStorage quota is full during logging
      }
    },
    []
  );

  const handleSubmitForm = async (data: {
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
  }) => {
    if (editingBook) {
      const updated = await storageService.updateBook(editingBook.id, data);
      setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      notify('Registro atualizado.', 'success');
    } else {
      const res = await storageService.saveBook(data);
      if (res.duplicate) {
        throw new Error(
          'Já existe um livro salvo com este link .pdf ou mesmo título/autor.'
        );
      }
      if (res.book) {
        setBooks((prev) => [res.book!, ...prev]);
        notify('Livro adicionado ao painel.', 'success');
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await storageService.deleteBook(deleteTarget.id);
      setBooks((prev) => prev.filter((b) => b.id !== deleteTarget.id));
      notify(`"${deleteTarget.title}" removido.`, 'success');
    } catch {
      notify('Erro ao excluir livro.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleRemoveDuplicates = async () => {
    try {
      const res = await storageService.removeDuplicates();
      setBooks(res.remaining);
      if (res.removedCount > 0) {
        notify(`${res.removedCount} duplicata(s) removida(s).`, 'success');
      } else {
        notify('Nenhuma duplicata encontrada no acervo.', 'info');
      }
    } catch {
      notify('Erro ao verificar duplicatas.', 'error');
    }
  };

  const handleConfirmClearAll = async () => {
    try {
      await storageService.clearAll();
      setBooks([]);
      notify('Acervo local limpo.', 'success');
    } catch {
      notify('Erro ao limpar acervo.', 'error');
    } finally {
      setClearAllOpen(false);
    }
  };

  const handleClearLogs = async () => {
    await storageService.clearLogs();
    setLogs([]);
    notify('Histórico de buscas limpo.', 'success');
  };

  const handleExportJson = async () => {
    try {
      const json = await storageService.exportJson();
      const date = new Date().toISOString().slice(0, 10);
      triggerFileDownload(json, `grimorio-index-${date}.json`, 'application/json;charset=utf-8');
      notify('Acervo exportado em JSON.', 'success');
    } catch {
      notify('Erro ao exportar JSON.', 'error');
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await storageService.exportCsv();
      const date = new Date().toISOString().slice(0, 10);
      triggerFileDownload(csv, `grimorio-index-${date}.csv`, 'text/csv;charset=utf-8');
      notify('Acervo exportado em CSV.', 'success');
    } catch {
      notify('Erro ao exportar CSV.', 'error');
    }
  };

  const handleImportJson = async (content: string) => {
    try {
      const res = await storageService.importJson(content);
      const refreshed = await storageService.listBooks();
      setBooks(refreshed);
      notify(
        `Importação concluída: ${res.added} adicionado(s), ${res.skippedDuplicates} duplicata(s), ${res.invalidEntries} inválido(s) descartado(s).`,
        res.added > 0 ? 'success' : 'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao importar JSON.', 'error');
    }
  };

  const openAddManual = () => {
    setEditingBook(null);
    setFormOpen(true);
  };

  const openEdit = (book: SavedBook) => {
    setEditingBook(book);
    setFormOpen(true);
  };

  const navItems: Array<{ id: AppTab; label: string; shortLabel: string; icon: typeof BookMarked }> = [
    { id: 'panel', label: 'Painel Salvo', shortLabel: 'Painel', icon: BookMarked },
    { id: 'search', label: 'Pesquisar & Garimpar', shortLabel: 'Pesquisar', icon: Search },
    { id: 'logs', label: 'Logs & Ajustes', shortLabel: 'Logs', icon: ScrollText },
  ];

  return (
    <div className="min-h-dvh bg-[#0e0b16] text-[#f3effa]">
      {/* Top Header (3-zone contract: Wordmark — Nav — 1 Primary Action) */}
      <header className="sticky top-0 z-30 border-b border-[#2b2440] bg-[#0e0b16]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveTab('panel')}
            className="font-serif text-xl font-semibold tracking-wide text-[#f3effa] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Grimório Index
          </button>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Navegação principal">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#d4af37]'
                      : 'text-[#b4a9c7] hover:text-[#f3effa]'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span className="absolute right-0 -bottom-[17px] left-0 h-[2px] bg-[#d4af37]" />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={openAddManual}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#d4af37] px-3.5 text-xs font-semibold text-[#0e0b16] transition-colors hover:bg-[#e3c868] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Adicionar</span>
          </button>
        </div>
      </header>

      {/* Main Content with generous bottom padding for Android mobile nav */}
      <main className="mx-auto max-w-7xl px-4 pt-6 pb-28 sm:px-6 sm:pt-8 md:pb-12 lg:px-8">
        {!hydrated ? (
          <div className="py-20 text-center text-sm text-[#827699]">
            Carregando acervo local...
          </div>
        ) : activeTab === 'panel' ? (
          <SavedPanelTab
            books={books}
            onOpenSearchTab={() => setActiveTab('search')}
            onAddManual={openAddManual}
            onEdit={openEdit}
            onReadSynopsis={(book) => setReadingBook(book)}
            onRequestDelete={(book) => setDeleteTarget(book)}
            onExportJson={handleExportJson}
            onExportCsv={handleExportCsv}
            onImportJson={handleImportJson}
            onCopy={(text, label) => void handleCopy(text, label)}
          />
        ) : activeTab === 'search' ? (
          <SearchTab
            savedBooks={books}
            onSaveCandidate={handleSaveCandidate}
            onSaveBatch={handleSaveBatch}
            onAddLog={handleAddLog}
            onCopy={(text, label) => void handleCopy(text, label)}
            onNotify={notify}
          />
        ) : (
          <LogsTab
            logs={logs}
            totalBooks={books.length}
            onRemoveDuplicates={handleRemoveDuplicates}
            onRequestClearAll={() => setClearAllOpen(true)}
            onClearLogs={handleClearLogs}
          />
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        className="fixed right-0 bottom-0 left-0 z-40 border-t border-[#2b2440] bg-[#120e1d]/95 backdrop-blur-md md:hidden"
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        aria-label="Navegação inferior"
      >
        <div className="grid grid-cols-3 pt-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#d4af37]' : 'text-[#827699] hover:text-[#f3effa]'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2 : 1.6} />
                <span className="text-[11px] font-medium leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Toasts */}
      <BookFormModal
        open={formOpen}
        editingBook={editingBook}
        onClose={() => {
          setFormOpen(false);
          setEditingBook(null);
        }}
        onSubmit={handleSubmitForm}
      />

      <BookReaderModal
        book={readingBook}
        onClose={() => setReadingBook(null)}
        onEdit={openEdit}
        onCopy={(text, label) => void handleCopy(text, label)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir livro"
        description={
          deleteTarget
            ? `Tem certeza de que deseja remover "${deleteTarget.title}" do seu painel salvo?`
            : ''
        }
        confirmLabel="Excluir"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={clearAllOpen}
        title="Limpar todo o acervo"
        description="Esta ação apagará todos os livros salvos no armazenamento local deste navegador. Recomendamos exportar um backup JSON antes."
        confirmLabel="Limpar tudo"
        onConfirm={() => void handleConfirmClearAll()}
        onCancel={() => setClearAllOpen(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
