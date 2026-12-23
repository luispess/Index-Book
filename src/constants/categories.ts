import type { CategoryDefinition } from '../types.ts';

export const CATEGORIES: CategoryDefinition[] = [
  // 10 principais
  {
    id: 'magia',
    label: 'Magia',
    group: 'principal',
    queryTerms: ['magia', 'magic', 'magick', 'magia ceremonial'],
  },
  {
    id: 'feiticaria',
    label: 'Feitiçaria',
    group: 'principal',
    queryTerms: ['feitiçaria', 'feiticaria', 'sorcery', 'hechicer'],
  },
  {
    id: 'bruxaria',
    label: 'Bruxaria',
    group: 'principal',
    queryTerms: ['bruxaria', 'witchcraft', 'brujería', 'malleus maleficarum'],
  },
  {
    id: 'herbalismo',
    label: 'Herbalismo',
    group: 'principal',
    queryTerms: ['herbalismo', 'herbalism', 'herbal', 'plantas medicinais'],
  },
  {
    id: 'ocultismo',
    label: 'Ocultismo',
    group: 'principal',
    queryTerms: ['ocultismo', 'occultism', 'occult', 'esoterismo'],
  },
  {
    id: 'satanismo',
    label: 'Satanismo',
    group: 'principal',
    queryTerms: ['satanism', 'satanismo', 'devil worship history', 'luciferianism'],
  },
  {
    id: 'wicca',
    label: 'Wicca',
    group: 'principal',
    queryTerms: ['wicca', 'neopagan witchcraft', 'old religion'],
  },
  {
    id: 'umbanda',
    label: 'Umbanda',
    group: 'principal',
    queryTerms: ['umbanda', 'orixás', 'afro-brasileira'],
  },
  {
    id: 'candomble',
    label: 'Candomblé',
    group: 'principal',
    queryTerms: ['candomblé', 'candomble', 'orixas', 'nagô'],
  },
  {
    id: 'alquimia',
    label: 'Alquimia',
    group: 'principal',
    queryTerms: ['alquimia', 'alchemy', 'alchimia', 'hermetic philosophy'],
  },

  // Relacionados
  {
    id: 'hermetismo',
    label: 'Hermetismo',
    group: 'relacionado',
    queryTerms: ['hermetismo', 'hermeticism', 'corpus hermeticum', 'kybalion'],
  },
  {
    id: 'grimorios-classicos',
    label: 'Grimórios Clássicos',
    group: 'relacionado',
    queryTerms: ['grimoire', 'grimório', 'clavicula salomonis', 'key of solomon'],
  },
  {
    id: 'cabala',
    label: 'Cabala',
    group: 'relacionado',
    queryTerms: ['cabala', 'kabbalah', 'zohar', 'sepher yetzirah'],
  },
  {
    id: 'tarot',
    label: 'Tarot',
    group: 'relacionado',
    queryTerms: ['tarot', 'tarô', 'arcana', 'cartomancy'],
  },
  {
    id: 'astrologia',
    label: 'Astrologia',
    group: 'relacionado',
    queryTerms: ['astrologia', 'astrology', 'tetrabiblos', 'horoscope history'],
  },
  {
    id: 'demonologia-historica',
    label: 'Demonologia Histórica',
    group: 'relacionado',
    queryTerms: ['demonology', 'demonologia', 'goetia', 'infernal dictionary'],
  },
  {
    id: 'paganismo',
    label: 'Paganismo',
    group: 'relacionado',
    queryTerms: ['paganism', 'paganismo', 'heathenry', 'druidism'],
  },
  {
    id: 'hoodoo',
    label: 'Hoodoo / Magia Popular',
    group: 'relacionado',
    queryTerms: ['hoodoo', 'folk magic', 'conjure', 'magia popular'],
  },
  {
    id: 'benzedura-ervas',
    label: 'Benzedura & Ervas',
    group: 'relacionado',
    queryTerms: ['benzedura', 'rezas', 'ervas medicinais', 'folk healing'],
  },
  {
    id: 'espiritualismo',
    label: 'Espiritualismo',
    group: 'relacionado',
    queryTerms: ['espiritualismo', 'spiritualism', 'spiritism', 'kardec'],
  },
  {
    id: 'mitologia',
    label: 'Mitologia',
    group: 'relacionado',
    queryTerms: ['mitologia', 'mythology', 'mythos', 'ancient myths'],
  },
  {
    id: 'simbologia',
    label: 'Simbologia',
    group: 'relacionado',
    queryTerms: ['simbologia', 'symbolism', 'symbols', 'esoteric symbols'],
  },
];

export const CATEGORY_LABELS = CATEGORIES.map((c) => c.label);

export const PRINCIPAL_CATEGORIES = CATEGORIES.filter((c) => c.group === 'principal');
export const RELATED_CATEGORIES = CATEGORIES.filter((c) => c.group === 'relacionado');

export function findCategoryByLabel(label?: string): CategoryDefinition | undefined {
  if (!label) return undefined;
  const normalized = label.trim().toLowerCase();
  return CATEGORIES.find((c) => c.label.toLowerCase() === normalized || c.id === normalized);
}

export const LANGUAGE_OPTIONS = [
  { value: 'all', label: 'Todos os idiomas' },
  { value: 'por', label: 'Português' },
  { value: 'eng', label: 'Inglês' },
  { value: 'spa', label: 'Espanhol' },
] as const;

export function formatLanguageLabel(code: string): string {
  const c = (code || '').trim().toLowerCase();
  if (c === 'por' || c === 'pt' || c === 'pt-br' || c === 'portuguese' || c === 'português') return 'Português';
  if (c === 'eng' || c === 'en' || c === 'english' || c === 'inglês') return 'Inglês';
  if (c === 'spa' || c === 'es' || c === 'spanish' || c === 'espanhol') return 'Espanhol';
  if (c === 'lat' || c === 'la' || c === 'latin' || c === 'latim') return 'Latim';
  if (c === 'fre' || c === 'fra' || c === 'fr' || c === 'french' || c === 'francês') return 'Francês';
  if (c === 'ger' || c === 'deu' || c === 'de' || c === 'german' || c === 'alemão') return 'Alemão';
  if (c === 'ita' || c === 'it' || c === 'italian' || c === 'italiano') return 'Italiano';
  return code ? code.toUpperCase() : 'Não informado';
}
