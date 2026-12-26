import { create } from 'zustand';
import { platformName } from '../platform';
import type { GeoRegion } from '../player/geoArtists';
import { supabase } from './remote';

export type SurveySource = 'soundcloud' | 'youtube' | 'deezer' | 'yandex';

export const SURVEY_SOURCES: { id: SurveySource; ru: string; en: string }[] = [
  { id: 'soundcloud', ru: 'SoundCloud', en: 'SoundCloud' },
  { id: 'youtube', ru: 'YouTube', en: 'YouTube' },
  { id: 'deezer', ru: 'Deezer', en: 'Deezer' },
  { id: 'yandex', ru: 'Яндекс Музыка', en: 'Yandex Music' },
];

const SOURCE_IDS = new Set<string>(SURVEY_SOURCES.map((s) => s.id));

/** Existing Sonara features: users can pick them as wishes to remove or change. */
export const SURVEY_FEATURES: { id: string; ru: string; en: string }[] = [
  { id: 'sources', ru: 'Источники музыки', en: 'Music sources' },
  { id: 'search', ru: 'Поиск и импорт по ссылке', en: 'Search & link import' },
  { id: 'wave', ru: 'Волна', en: 'Wave' },
  { id: 'daylist', ru: 'Daylist', en: 'Daylist' },
  { id: 'recommendations', ru: 'Рекомендации и подборки', en: 'Recommendations & picks' },
  { id: 'playlists', ru: 'Плейлисты и избранное', en: 'Playlists & likes' },
  { id: 'queue', ru: 'Очередь, перемешивание и повтор', en: 'Queue, shuffle & repeat' },
  { id: 'downloads', ru: 'Офлайн-кэш и скачивания', en: 'Offline cache & downloads' },
  { id: 'lyrics', ru: 'Тексты песен и строка в плеере', en: 'Lyrics & lyric line' },
  { id: 'equalizer', ru: 'Эквалайзер и нормализация', en: 'Equalizer & normalization' },
  { id: 'speed', ru: 'Скорость воспроизведения', en: 'Playback speed' },
  { id: 'censor', ru: 'Цензура нецензурных слов', en: 'Profanity censor' },
  { id: 'crossfade', ru: 'Кроссфейд и таймер сна', en: 'Crossfade & sleep timer' },
  { id: 'cast', ru: 'Трансляция на Cast', en: 'Cast' },
  { id: 'together', ru: 'Совместное прослушивание', en: 'Listen together' },
  { id: 'artists', ru: 'Страницы и выбор артистов', en: 'Artists & artist picks' },
  { id: 'stats', ru: 'Статистика прослушивания', en: 'Listening stats' },
  { id: 'appearance', ru: 'Темы и оформление', en: 'Themes & appearance' },
  { id: 'island', ru: 'Island-плеер и уведомления', en: 'Island player & notifications' },
  { id: 'newyear', ru: 'Новогодний режим', en: 'New Year mode' },
  { id: 'desktop', ru: 'Трей, Discord и медиа-клавиши', en: 'Tray, Discord & media keys' },
  { id: 'account', ru: 'Аккаунт и синхронизация', en: 'Account & sync' },
  { id: 'bypass', ru: 'Обход блокировок', en: 'Bypass' },
];

const FEATURE_IDS = new Set(SURVEY_FEATURES.map((f) => f.id));
const MAX_TEXT = 500;

export interface SurveyEntry {
  region: GeoRegion;
  favoriteSource: SurveySource;
  addText: string;
  removeFeatures: string[];
  removeText: string;
  changeFeatures: string[];
  changeText: string;
  updatedAt: string;
}

export type SurveyInput = Omit<SurveyEntry, 'updatedAt'>;

const SURVEY_KEY = 'sonara.survey.v2';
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

function cleanSource(value: unknown): SurveySource {
  return typeof value === 'string' && SOURCE_IDS.has(value) ? (value as SurveySource) : 'soundcloud';
}

function cleanFeatures(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && FEATURE_IDS.has(id)))];
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '';
}

function readLocal(): SurveyEntry | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SURVEY_KEY) ?? 'null');
    if (raw && typeof raw.region === 'string' && typeof raw.updatedAt === 'string') {
      return {
        region: raw.region as GeoRegion,
        favoriteSource: cleanSource(raw.favoriteSource),
        addText: cleanText(raw.addText),
        removeFeatures: cleanFeatures(raw.removeFeatures),
        removeText: cleanText(raw.removeText),
        changeFeatures: cleanFeatures(raw.changeFeatures),
        changeText: cleanText(raw.changeText),
        updatedAt: raw.updatedAt,
      };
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
  submit: (input: SurveyInput) => Promise<{ synced: boolean; needsMigration?: boolean }>;
}

export const useSurvey = create<SurveyStore>((set) => ({
  entry: readLocal(),
  async submit(input) {
    const entry: SurveyEntry = {
      region: input.region,
      favoriteSource: cleanSource(input.favoriteSource),
      addText: cleanText(input.addText),
      removeFeatures: cleanFeatures(input.removeFeatures),
      removeText: cleanText(input.removeText),
      changeFeatures: cleanFeatures(input.changeFeatures),
      changeText: cleanText(input.changeText),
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
        p_add_text: entry.addText,
        p_remove_features: entry.removeFeatures,
        p_remove_text: entry.removeText,
        p_change_features: entry.changeFeatures,
        p_change_text: entry.changeText,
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
