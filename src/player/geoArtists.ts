export type GeoRegion =
  | 'RU'
  | 'UA'
  | 'KZ'
  | 'BY'
  | 'US'
  | 'GB'
  | 'DE'
  | 'FR'
  | 'TR'
  | 'JP'
  | 'KR'
  | 'BR'
  | 'GLOBAL';

export const GEO_REGIONS: { code: GeoRegion; ru: string; en: string }[] = [
  { code: 'RU', ru: 'Россия', en: 'Russia' },
  { code: 'UA', ru: 'Украина', en: 'Ukraine' },
  { code: 'KZ', ru: 'Казахстан', en: 'Kazakhstan' },
  { code: 'BY', ru: 'Беларусь', en: 'Belarus' },
  { code: 'US', ru: 'США', en: 'USA' },
  { code: 'GB', ru: 'Великобритания', en: 'UK' },
  { code: 'DE', ru: 'Германия', en: 'Germany' },
  { code: 'FR', ru: 'Франция', en: 'France' },
  { code: 'TR', ru: 'Турция', en: 'Turkey' },
  { code: 'JP', ru: 'Япония', en: 'Japan' },
  { code: 'KR', ru: 'Корея', en: 'Korea' },
  { code: 'BR', ru: 'Бразилия', en: 'Brazil' },
  { code: 'GLOBAL', ru: 'Мир', en: 'Global' },
];

export const REGION_LABEL = (code: GeoRegion, ru: boolean) => {
  const entry = GEO_REGIONS.find((r) => r.code === code) ?? GEO_REGIONS[GEO_REGIONS.length - 1];
  return ru ? entry.ru : entry.en;
};

export const REGIONAL_ARTISTS: Record<GeoRegion, string[]> = {
  RU: [
    'madk1d', 'SALUKI', 'Miyagi & Эндшпиль', 'FRIENDLY THUG 52 NGG',
    'OG Buda', 'MAYOT', 'ICEGERGERT', 'MACAN',
    'BUSHIDO ZHO', 'Платина', 'Big Baby Tape', 'PHARAOH',
    'Скриптонит', 'Три дня дождя', 'Lida', 'Kai Angel',
    '9mice', 'LOVV66', 'pyrokinesis', 'SQWOZ BAB',
    'Монеточка', 'Егор Крид', 'Земфира', 'КИНО',
  ],
  UA: [
    'DOROFEEVA', 'MONATIK', 'ARTEM PIVOVAROV', 'KOLA',
    'Klavdia Petrivna', 'Океан Ельзи', 'alyona alyona', 'KALUSH',
    'SKOFKA', 'YARMAK', 'MAX BARSKIH', 'Jerry Heil',
  ],
  KZ: [
    'Скриптонит', 'Irina Kairatovna', 'Ninety One', 'Raim',
    'Jah Khalib', 'M’Dee', 'Darkhan Juzz', 'De Lacure',
    'Hiro', 'Ayau', 'V $ X V PRiNCE', 'Мирас Жугунусов',
  ],
  BY: [
    'ЛСП', 'Макс Корж', 'Тима Белорусских', 'Мэйби Бэйби',
    'SQWOZ BAB', 'Rauf & Faik', 'SALUKI', 'Miyagi & Эндшпиль',
    'PHARAOH', 'OG Buda', 'MACAN', 'КИНО',
  ],
  US: [
    'Travis Scott', 'Kendrick Lamar', 'The Weeknd', 'Playboi Carti',
    'Drake', 'Future', 'Kanye West', 'Frank Ocean',
    'Lana Del Rey', 'Tyler, The Creator', 'Billie Eilish', 'Metro Boomin',
  ],
  GB: [
    'Fred again..', 'Central Cee', 'Skepta', 'Stormzy',
    'Dave', 'Radiohead', 'Arctic Monkeys', 'PinkPantheress',
    'Dua Lipa', 'Gorillaz', 'Sampha', 'Burial',
  ],
  DE: [
    'Ufo361', 'Apache 207', 'Pashanim', 'Luciano',
    'Bonez MC', 'Nina Chuba', 'Cro', 'RAF Camora',
    'Bausa', 'Rammstein', 'Kraftwerk', 'Nena',
  ],
  FR: [
    'Daft Punk', 'Stromae', 'PNL', 'Jul',
    'Ninho', 'Gazo', 'Damso', 'Aya Nakamura',
    'DJ Snake', 'Justice', 'Orelsan', 'SCH',
  ],
  TR: [
    'Ezhel', 'Motive', 'Lvbel C5', 'UZI',
    'BLOK3', 'Ati242', 'Semicenk', 'Mabel Matiz',
    'Sezen Aksu', 'Tarkan', 'Duman', 'Mor ve Ötesi',
  ],
  JP: [
    'Fujii Kaze', 'Kenshi Yonezu', 'YOASOBI', 'Ado',
    'Vaundy', 'Eve', 'Nujabes', 'RADWIMPS',
    'King Gnu', 'imase', 'Creepy Nuts', 'Aimer',
  ],
  KR: [
    'NewJeans', 'BTS', 'BLACKPINK', 'Stray Kids',
    'IVE', 'DEAN', 'ZICO', 'IU',
    'Crush', 'Jay Park', 'SEVENTEEN', 'DPR IAN',
  ],
  BR: [
    'Matuê', 'Veigh', 'WIU', 'Mc Cabelinho',
    'Anitta', 'Alok', 'Vintage Culture', 'Djonga',
    'Orochi', 'Racionais MC\'s', 'Caetano Veloso', 'Djavan',
  ],
  GLOBAL: [
    'The Weeknd', 'Daft Punk', 'Travis Scott', 'Fred again..',
    'Kendrick Lamar', 'Lana Del Rey', 'Frank Ocean', 'Billie Eilish',
    'Drake', 'Kanye West', 'Crystal Castles', 'Radiohead',
  ],
};

const SUPPORTED = new Set<string>(GEO_REGIONS.map((r) => r.code));
const CACHE_KEY = 'sonara.geo.region';
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;

const RU_ZONES = [
  'Europe/Moscow', 'Europe/Samara', 'Europe/Kaliningrad', 'Europe/Volgograd', 'Europe/Saratov',
  'Europe/Ulyanovsk', 'Europe/Astrakhan', 'Europe/Kirov', 'Asia/Yekaterinburg', 'Asia/Omsk',
  'Asia/Novosibirsk', 'Asia/Barnaul', 'Asia/Tomsk', 'Asia/Novokuznetsk', 'Asia/Krasnoyarsk',
  'Asia/Irkutsk', 'Asia/Chita', 'Asia/Yakutsk', 'Asia/Khandyga', 'Asia/Vladivostok',
  'Asia/Ust-Nera', 'Asia/Magadan', 'Asia/Sakhalin', 'Asia/Srednekolymsk', 'Asia/Kamchatka',
  'Asia/Anadyr',
];

export function normalizeRegionCode(code?: string | null): GeoRegion {
  const upper = (code ?? '').trim().toUpperCase();
  if (SUPPORTED.has(upper)) return upper as GeoRegion;
  return 'GLOBAL';
}

/** Pure region inference from timezone and browser locale (no network, no permission prompt). */
export function detectRegionFromEnv(timeZone?: string, language?: string): GeoRegion {
  const tz = (timeZone ?? '').trim();
  if (RU_ZONES.includes(tz)) return 'RU';
  if (tz === 'Europe/Kyiv' || tz === 'Europe/Kiev' || tz === 'Europe/Uzhgorod' || tz === 'Europe/Zaporozhye') return 'UA';
  if (tz === 'Europe/Minsk') return 'BY';
  if (tz.startsWith('Asia/Almaty') || tz.startsWith('Asia/Qyzylorda') || tz.startsWith('Asia/Aqtobe') || tz.startsWith('Asia/Aqtau') || tz.startsWith('Asia/Atyrau') || tz.startsWith('Asia/Oral') || tz.startsWith('Asia/Qostanay')) return 'KZ';
  if (tz === 'Europe/London') return 'GB';
  if (tz === 'Europe/Berlin' || tz === 'Europe/Busingen') return 'DE';
  if (tz === 'Europe/Paris') return 'FR';
  if (tz === 'Europe/Istanbul') return 'TR';
  if (tz === 'Asia/Tokyo') return 'JP';
  if (tz === 'Asia/Seoul') return 'KR';
  if (tz.startsWith('America/Sao_Paulo') || tz.startsWith('America/Fortaleza') || tz.startsWith('America/Recife') || tz.startsWith('America/Bahia') || tz.startsWith('America/Manaus')) return 'BR';
  if (tz.startsWith('America/New_York') || tz.startsWith('America/Chicago') || tz.startsWith('America/Denver') || tz.startsWith('America/Los_Angeles') || tz.startsWith('America/Phoenix') || tz.startsWith('America/Anchorage') || tz === 'Pacific/Honolulu') return 'US';

  const lang = (language ?? '').toLowerCase();
  const regionPart = lang.split(/[-_]/)[1]?.toUpperCase();
  if (regionPart && SUPPORTED.has(regionPart)) return regionPart as GeoRegion;
  if (lang.startsWith('ru')) return 'RU';
  if (lang.startsWith('uk')) return 'UA';
  if (lang.startsWith('kk')) return 'KZ';
  if (lang.startsWith('be')) return 'BY';
  if (lang.startsWith('de')) return 'DE';
  if (lang.startsWith('fr')) return 'FR';
  if (lang.startsWith('tr')) return 'TR';
  if (lang.startsWith('ja')) return 'JP';
  if (lang.startsWith('ko')) return 'KR';
  if (lang.startsWith('pt')) return 'BR';
  return 'GLOBAL';
}

export function getLocalRegionFallback(): GeoRegion {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (cached?.code && Date.now() - cached.at < CACHE_TTL) return normalizeRegionCode(cached.code);
  } catch { /* ignore */ }
  const tz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
  const lang = typeof navigator !== 'undefined' ? navigator.language : undefined;
  return detectRegionFromEnv(tz, lang);
}

/** Resolves the listener's approximate country code via lightweight anonymous IP lookup, falling back to timezone/locale. */
export async function detectRegion(): Promise<GeoRegion> {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (cached?.code && Date.now() - cached.at < CACHE_TTL) return normalizeRegionCode(cached.code);
  } catch { /* ignore */ }

  const fallback = getLocalRegionFallback();
  try {
    const res = await fetch('https://get.geojs.io/v1/ip/country.json', {
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const json = (await res.json()) as { country?: string };
      const code = json.country ? normalizeRegionCode(json.country) : fallback;
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ code, at: Date.now() }));
      } catch { /* ignore */ }
      return code;
    }
  } catch {
    /* offline or blocked: use timezone/locale */
  }
  return fallback;
}
