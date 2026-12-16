const RAW_BAD_WORDS = [
  'puta', 'puto', 'putas', 'putos', 'mierda', 'mierdas', 'carajo', 'verga', 'vergota',
  'pendejo', 'pendeja', 'pendejos', 'pendejas', 'cabron', 'cabrona', 'cabrones', 'cabronas',
  'idiota', 'idiotas', 'imbecil', 'imbécil', 'imbeciles', 'imbéciles', 'estupido', 'estúpido',
  'estupida', 'estúpida', 'maldito', 'maldita', 'malditos', 'malditas', 'ctm', 'hp', 'hdp',
  'hijo de puta', 'hija de puta', 'huevon', 'huevón', 'huevona', 'boludo', 'boluda',
  'maricon', 'maricón', 'marica', 'cojudo', 'cojuda', 'chingar', 'chingada', 'joder',
  'culero', 'culera', 'gonorrea', 'malparido', 'malparida', 'perra',
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'motherfucker',
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const BAD_WORDS = RAW_BAD_WORDS.map(normalizeText).filter(Boolean);

export function findProfanity(text: string): string | null {
  if (!text) return null;
  const normalized = ` ${normalizeText(text)} `;
  for (const word of BAD_WORDS) {
    if (!word) continue;
    if (normalized.includes(` ${word} `)) return word;
  }
  const compact = normalized.replace(/\s+/g, '');
  for (const word of BAD_WORDS) {
    const compactWord = word.replace(/\s+/g, '');
    if (compactWord.length >= 4 && compact.includes(compactWord)) return word;
  }
  return null;
}

export function containsProfanity(text: string): boolean {
  return findProfanity(text) !== null;
}
