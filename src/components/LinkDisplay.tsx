import { Check, Copy, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { isSafeHttpUrl, splitPdfSuffix } from '../utils/validators.ts';

interface LinkDisplayProps {
  label: string;
  url: string;
  isPdf?: boolean;
  copyButtonText?: string;
  openButtonText?: string;
  onCopy: (text: string, label: string) => void;
  compact?: boolean;
}

export function LinkDisplay({
  label,
  url,
  isPdf = false,
  copyButtonText,
  openButtonText = 'Abrir PDF',
  onCopy,
  compact = false,
}: LinkDisplayProps) {
  const [copied, setCopied] = useState(false);
  const safe = isSafeHttpUrl(url);
  const pdfParts = isPdf ? splitPdfSuffix(url) : null;

  const handleCopy = () => {
    if (!url) return;
    onCopy(url, label);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  if (!url) {
    return (
      <div className={compact ? 'text-xs' : 'space-y-1'}>
        <span className="block text-[11px] font-medium text-[#827699]">{label}</span>
        <p className="font-mono text-[11px] text-[#827699] italic">
          Nenhum link registrado
        </p>
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-1.5'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#b4a9c7]">{label}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#2b2440] bg-[#1e1930] px-2.5 py-1 text-[11px] font-medium text-[#f3effa] transition-colors hover:border-[#d4af37]/50 hover:text-[#e3c868] whitespace-nowrap shrink-0 cursor-pointer"
            title={`Copiar ${label}`}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#d4af37]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#b4a9c7]" />
            )}
            <span>{copied ? 'Copiado' : copyButtonText || (isPdf ? 'Copiar .pdf' : 'Copiar imagem')}</span>
          </button>

          {isPdf && safe && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-[#d4af37] px-2.5 py-1 text-[11px] font-semibold text-[#0e0b16] transition-colors hover:bg-[#e3c868] whitespace-nowrap shrink-0"
            >
              <span>{openButtonText}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      <div className="rounded-md border border-[#2b2440] bg-[#0e0b16]/90 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-[#b4a9c7] break-all select-all">
        {isPdf && pdfParts?.suffix ? (
          <>
            <span>{pdfParts.prefix}</span>
            <span className="font-semibold text-[#d4af37]">{pdfParts.suffix}</span>
          </>
        ) : (
          url
        )}
      </div>
    </div>
  );
}
