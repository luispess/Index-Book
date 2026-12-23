import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { CATEGORY_LABELS } from './src/constants/categories.ts';
import { cleanPdfUrl, isStrictPdfUrl } from './src/utils/validators.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getUpstreamErrorMessage(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
    return {
      status: 403,
      message: 'A chave de API configurada não está válida ou sem permissão. Verifique em Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return {
      status: 429,
      message: 'Limite de uso atingido temporariamente. Tente novamente em alguns instantes.',
    };
  }
  return {
    status: 502,
    message: 'Falha ao consultar o serviço inteligente no servidor.',
  };
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  // Endpoint 1: Query expansion across PT, EN, ES, and Latin
  app.post('/api/gemini/expand', async (req: Request, res: Response) => {
    const query = sanitizeString(req.body?.query, 180);
    const category = sanitizeString(req.body?.category, 80);
    const language = sanitizeString(req.body?.language, 12) || 'all';

    if (!query && !category) {
      res.status(400).json({ error: 'Informe um termo ou categoria para expansão.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Chave GEMINI_API_KEY não configurada no ambiente do servidor.',
      });
      return;
    }

    try {
      const prompt = [
        `Tema / palavra-chave do usuário: "${query || category}"`,
        category ? `Categoria selecionada: "${category}"` : '',
        `Filtro de idioma: "${language}"`,
        'Gere de 4 a 6 termos curtos de busca (1 a 3 palavras cada) otimizados para encontrar livros reais em PDF de domínio público no Internet Archive sobre esse tema.',
        'Inclua termos relevantes em Português, Inglês, Espanhol e Latim histórico quando aplicável (ex.: "Umbanda", "Candomblé", "Alquimia", "Alchemy", "Witchcraft", "Grimoire", "Herbalism", "Occultism").',
        'Não use operadores booleanos nem pontuação excessiva.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: prompt,
        system_instruction:
          'Você é um bibliotecário especialista em acervos históricos esotéricos, antropológicos e de domínio público. Retorne apenas termos objetivos de busca acadêmica e histórica em JSON.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              terms: {
                type: 'array',
                items: { type: 'string' },
                description: 'Lista de 4 a 6 termos curtos de busca em PT, EN, ES ou Latim.',
              },
            },
            required: ['terms'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawText) as { terms?: unknown };
      const terms = Array.isArray(parsed.terms)
        ? parsed.terms
            .map((t) => sanitizeString(t, 60))
            .filter((t) => t.length >= 2)
            .slice(0, 6)
        : [];

      res.json({ terms });
    } catch (err) {
      const { status, message } = getUpstreamErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // Endpoint 2: Google Search Grounding returning EXCLUSIVELY real .pdf url_citation links
  app.post('/api/gemini/grounding', async (req: Request, res: Response) => {
    const query = sanitizeString(req.body?.query, 180);
    const category = sanitizeString(req.body?.category, 80);
    const language = sanitizeString(req.body?.language, 12) || 'all';

    if (!query && !category) {
      res.status(400).json({ error: 'Informe um termo ou categoria para pesquisa complementar.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Chave GEMINI_API_KEY não configurada no ambiente do servidor.',
      });
      return;
    }

    try {
      const langHint =
        language === 'por'
          ? 'em português'
          : language === 'eng'
            ? 'em inglês'
            : language === 'spa'
              ? 'em espanhol'
              : 'em português, inglês ou espanhol';

      const searchTopic = [query, category].filter(Boolean).join(' ');
      const prompt = [
        `Encontre livros e documentos históricos reais em PDF de domínio público ou acesso aberto ${langHint} sobre: ${searchTopic}.`,
        'Priorize repositórios como dominiopublico.gov.br, bibliotecas universitárias (.edu, .edu.br, .gov), archive.org e bibliotecas digitais abertas.',
        'Use consultas filetype:pdf. Retorne apenas fontes reais que possuam link direto terminado em .pdf. Não invente URLs.',
      ].join(' ');

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: prompt,
        system_instruction:
          'Você pesquisa acervos públicos e acadêmicos abertos via Google Search. Nunca invente ou complete URLs manualmente. Liste brevemente apenas obras reais encontradas com suas respectivas fontes.',
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const seenUrls = new Set<string>();
      const results: Array<{
        title: string;
        pdfUrl: string;
        category: string;
        synopsis: string;
        language: string;
      }> = [];

      let totalCitations = 0;

      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && typeof ann.url === 'string') {
                  totalCitations += 1;
                  if (isStrictPdfUrl(ann.url)) {
                    const cleaned = cleanPdfUrl(ann.url);
                    const key = cleaned.toLowerCase();
                    if (!seenUrls.has(key)) {
                      seenUrls.add(key);
                      const fallbackTitle = (() => {
                        try {
                          const p = new URL(cleaned).pathname.split('/').pop() || 'Documento PDF';
                          return decodeURIComponent(p)
                            .replace(/\.pdf$/i, '')
                            .replace(/[-_]+/g, ' ')
                            .trim();
                        } catch {
                          return 'Documento PDF de acesso aberto';
                        }
                      })();

                      results.push({
                        title: sanitizeString(ann.title, 180) || fallbackTitle,
                        pdfUrl: cleaned,
                        category: category || 'Ocultismo',
                        synopsis:
                          'Documento em PDF localizado via Google Search Grounding em repositório público/aberto. Recomendamos conferir a folha de rosto do arquivo original.',
                        language: language === 'all' ? 'Não informado' : language,
                      });
                    }
                  }
                }
              }
            }
          }
        }
      }

      const discardedCitations = Math.max(0, totalCitations - results.length);

      res.json({
        results,
        discardedCitations,
        note:
          results.length === 0
            ? 'O Google Search Grounding não retornou citações diretas com URL terminada exatamente em ".pdf" para esta consulta.'
            : `${results.length} link(s) real(is) terminado(s) em ".pdf" verificado(s) nos metadados de grounding.`,
      });
    } catch (err) {
      const { status, message } = getUpstreamErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // Endpoint 3: PT-BR curation (synopsis strictly grounded in real metadata, category, up to 5 tags)
  app.post('/api/gemini/curate', async (req: Request, res: Response) => {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 20) : [];
    const requestedCategory = sanitizeString(req.body?.requestedCategory, 80);

    if (items.length === 0) {
      res.json({ curated: [] });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Chave GEMINI_API_KEY não configurada no ambiente do servidor.',
      });
      return;
    }

    const safeItems = items.map((item: Record<string, unknown>, index: number) => ({
      id: sanitizeString(item?.id, 140) || String(index),
      title: sanitizeString(item?.title, 220),
      author: sanitizeString(item?.author, 140),
      year: sanitizeString(item?.year, 24),
      language: sanitizeString(item?.language, 24),
      subject: sanitizeString(item?.subject, 300),
      description: sanitizeString(item?.description, 700),
    }));

    try {
      const prompt = [
        'Analise os metadados reais dos livros abaixo e retorne um array JSON curado em Português do Brasil.',
        `Categorias permitidas (use exatamente uma delas): ${CATEGORY_LABELS.join(', ')}.`,
        requestedCategory
          ? `Se o livro for claramente compatível, pode priorizar a categoria "${requestedCategory}".`
          : '',
        'Regras rigorosas para sinopse:',
        '- Escreva de 2 a 3 frases claras e objetivas em Português do Brasil.',
        '- Baseie-se EXCLUSIVAMENTE nos metadados/descrição real fornecida.',
        '- Se "description" estiver vazia ou muito curta, descreva apenas o escopo histórico/temático indicado pelo título e assunto, deixando explícito que a sinopse é baseada no registro bibliográfico (sem inventar capítulos, datas ou argumentos inexistentes).',
        '- Atribua até 5 tags curtas em Português.',
        '',
        'Livros:',
        JSON.stringify(safeItems),
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: prompt,
        system_instruction:
          'Você é um curador bibliográfico rigoroso. Nunca invente capítulos, conteúdos ou detalhes não presentes nos metadados recebidos. Responda estritamente no formato JSON especificado.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                synopsis: { type: 'string' },
                category: { type: 'string' },
                tags: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['id', 'synopsis', 'category', 'tags'],
            },
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '[]';
      const parsed = JSON.parse(rawText);
      const curated = Array.isArray(parsed)
        ? parsed.map((entry: Record<string, unknown>) => {
            const cat = sanitizeString(entry?.category, 60);
            const validCategory = CATEGORY_LABELS.includes(cat)
              ? cat
              : requestedCategory && CATEGORY_LABELS.includes(requestedCategory)
                ? requestedCategory
                : 'Ocultismo';
            const tags = Array.isArray(entry?.tags)
              ? entry.tags
                  .map((t) => sanitizeString(t, 36))
                  .filter(Boolean)
                  .slice(0, 5)
              : [];

            return {
              id: sanitizeString(entry?.id, 140),
              synopsis: sanitizeString(entry?.synopsis, 900),
              category: validCategory,
              tags,
            };
          })
        : [];

      res.json({ curated });
    } catch (err) {
      const { status, message } = getUpstreamErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // Unknown API route guard
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Rota de API não encontrada.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Grimório Index server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
