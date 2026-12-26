import { create } from 'zustand';
import { platformName } from '../platform';
import type { GeoRegion } from '../player/geoArtists';
import { supabase } from './remote';

export type SurveySource = 'soundcloud' | 'youtube' | 'deezer' | 'yandex';

export const WISHLIST_TAGS: { id: string; ru: string; en: string }[] = [
  { id: 'karaoke', ru: 'Караоке', en: 'Karaoke' },
  { id: 'together', ru: 'Совместное прослушивание', en: 'Listen together' },
  { id: 'widgets', ru: 'Виджеты', en: 'Widgets' },
  { id: 'offline', ru: 'Офлайн-кэш', en: 'Offline cache' },
  { id: 'recommendations', ru: 'Рекомендации', en: 'Recommendations' },
  { id: 'equalizer', ru: 'Эквалайзер', en: 'Equalizer' },
  { id: 'podcasts', ru: 'Подкасты', en: 'Podcasts' },
  { id: 'themes', ru: 'Новые темы', en: 'More themes' },
];

export interface SurveyEntry {
  region: GeoRegion;
  favoriteSource: SurveySource;
  wishlistTags: string[];
  wishlistText: string;
  updatedAt: string;
}

const SURVEY_KEY = 'sonara.survey.v1';
const CLIENT_KEY = 'sonara.client.key';

function getClientKey(): string {
  try {
    const existing = localStorage.getItem(CLIENT_KEY);
    if (existing) return existing;
    const generated = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_KEY, generated);
    return generated;
  } catch {
    return 'local-ephemeral';
  }
}

function readLocal(): SurveyEntry | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(SURVEY_KEY) ?? 'null');
    if (parsed && typeof parsed.region === 'string' && typeof parsed.favoriteSource === 'string') {
      return parsed as SurveyEntry;
    }
  } catch { /* ignore */ }
  return null;
}

function saveLocal(entry: SurveyEntry) {
  try {
    localStorage.setItem(SURVEY_KEY, JSON.stringify(entry));
  } catch { /* ignore */ }
}

interface SurveyStore {
  entry: SurveyEntry | null;
  submit: (input: Omit<SurveyEntry, 'updatedAt'>) => Promise<{ synced: boolean; needsMigration?: boolean }>;
}

export const useSurvey = create<SurveyStore>((set) => ({
  entry: readLocal(),
  async submit(input) {
    const entry: SurveyEntry = {
      ...input,
      wishlistText: input.wishlistText.trim().slice(0, 500),
      updatedAt: new Date().toISOString(),
    };
    saveLocal(entry);
    set({ entry });

    if (!supabase) return { synced: false };
    try {
      const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
      const { error } = await supabase.rpc('submit_sonara_survey', {
        p_client_key: getClientKey(),
        p_region: entry.region,
        p_favorite_source: entry.favoriteSource,
        p_wishlist_tags: entry.wishlistTags,
        p_wishlist_text: entry.wishlistText,
        p_app_version: version,
        p_platform: platformName,
      });
      if (error) {
        const missing =
          error.code === '42883' ||
          error.code === '42P01' ||
          /submit_sonara_survey|survey_responses/i.test(error.message ?? '');
        return { synced: false, needsMigration: missing };
      }
      return { synced: true };
    } catch {
      return { synced: false };
    }
  },
}));

export const useSurveyPending = () => useSurvey((s) => !s.entry);
