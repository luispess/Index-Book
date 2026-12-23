import { CopyCheck, Database, Info, Trash2 } from 'lucide-react';
import { formatLanguageLabel } from '../constants/categories.ts';
import type { SearchLogEntry } from '../types.ts';

interface LogsTabProps {
  logs: SearchLogEntry[];
  totalBooks: number;
  onRemoveDuplicates: () => Promise<void>;
  onRequestClearAll: () => void;
  onClearLogs: () => Promise<void>;
}

export function LogsTab({
  logs,
  totalBooks,
  onRemoveDuplicates,
  onRequestClearAll,
  onClearLogs,
}: LogsTabProps) {
  return (
    <div className="space-y-6">
      <section className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#f3effa] sm:text-4xl">
          Logs & Configurações
        </h1>
        <p className="text-sm text-[#b4a9c7]">
          Acompanhe o histórico de garimpos, limpe registros duplicados e consulte notas técnicas de funcionamento.
        </p>
      </section>

      {/* Maintenance Actions */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-[#2b2440] bg-[#171324] p-5">
          <h2 className="font-serif text-2xl font-semibold text-[#f3effa]">
            Manutenção do acervo
          </h2>
          <p className="text-xs leading-relaxed text-[#b4a9c7]">
            Atualmente há <span className="tabular-nums font-medium text-[#f3effa]">{totalBooks}</span> livro(s) salvo(s) no armazenamento local deste navegador.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              disabled={totalBooks === 0}
              onClick={() => void onRemoveDuplicates()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#d4af37]/50 bg-[#d4af37]/10 px-4 text-xs font-semibold text-[#e3c868] transition-colors hover:bg-[#d4af37]/20 disabled:opacity-40 cursor-pointer"
            >
              <CopyCheck className="h-4 w-4" />
              <span>Remover duplicatas</span>
            </button>
            <button
              type="button"
              disabled={totalBooks === 0}
              onClick={onRequestClearAll}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>Limpar acervo</span>
            </button>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-[#2b2440] bg-[#171324] p-5">
          <div className="flex items-center gap-2 text-[#d4af37]">
            <Info className="h-4 w-4" />
            <h2 className="font-serif text-2xl font-semibold text-[#f3effa]">
              Nota técnica sobre CORS
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[#b4a9c7]">
            Alguns servidores externos (como universidades e repositórios governamentais) bloqueiam checagens automáticas via <span className="font-mono text-[#f3effa]">fetch</span> no navegador por política de CORS. Ainda assim, os links diretos terminados em <span className="font-mono text-[#d4af37]">.pdf</span> abrem normalmente ao clicar em <strong className="text-[#f3effa]">Abrir PDF</strong> em uma nova aba.
          </p>
          <div className="flex items-center gap-2 pt-1 text-[11px] text-[#827699]">
            <Database className="h-3.5 w-3.5 shrink-0" />
            <span>
              Persistência organizada em repositório assíncrono, pronta para troca futura por PostgreSQL/Neon.
            </span>
          </div>
        </div>
      </section>

      {/* Search History */}
      <section className="space-y-3 rounded-2xl border border-[#2b2440] bg-[#171324] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-2xl font-semibold text-[#f3effa]">
            Histórico das últimas buscas
          </h2>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearLogs()}
              className="text-xs font-medium text-[#b4a9c7] hover:text-rose-300 cursor-pointer"
            >
              Limpar histórico
            </button>
          )}
        </div>

        {logs.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#827699]">
            Nenhuma busca registrada ainda nesta sessão ou navegador.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#2b2440] text-[#b4a9c7]">
                  <th className="py-2.5 pr-4 font-medium">Data / Hora</th>
                  <th className="py-2.5 pr-4 font-medium">Termo / Categoria</th>
                  <th className="py-2.5 pr-4 font-medium">Fonte</th>
                  <th className="py-2.5 pr-4 font-medium text-right">PDFs válidos</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Descartados</th>
                  <th className="py-2.5 font-medium text-right">Salvos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2b2440]">
                {logs.map((entry) => (
                  <tr key={entry.id} className="text-[#f3effa]/90">
                    <td className="py-3 pr-4 tabular-nums text-[#827699] whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="font-medium text-[#f3effa]">{entry.query}</span>
                      <span className="ml-2 text-[#827699]">
                        {entry.language === 'all' ? 'Todos' : formatLanguageLabel(entry.language)}
                      </span>
                      {entry.note && (
                        <p className="mt-0.5 text-[11px] text-[#827699] line-clamp-1">
                          {entry.note}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-[#b4a9c7] whitespace-nowrap">
                      {entry.sourceMode === 'hybrid' ? 'Híbrido' : 'Archive.org'}
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums font-medium text-[#d4af37]">
                      {entry.foundValid}
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums text-[#827699]">
                      {entry.discardedNoPdf}
                    </td>
                    <td className="py-3 text-right tabular-nums text-[#f3effa]">
                      {entry.savedCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
