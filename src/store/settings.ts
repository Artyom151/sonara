import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Lang = 'auto' | 'en' | 'ru';
export type ThemeMode = 'system' | 'dark' | 'light';
export type RailSide = 'left' | 'right';

export const UI_SCALE_MIN = 0.8;
export const UI_SCALE_MAX = 1.3;
export const UI_SCALE_STEP = 0.05;
export function clampUiScale(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, value));
  return Number((Math.round(clamped / UI_SCALE_STEP) * UI_SCALE_STEP).toFixed(2));
}

export interface Settings {
  lang: Lang;
  theme: ThemeMode;
  uiScale: number;
  reduceMotion: boolean;
  showSplash: boolean;
  /** Festive winter snowfall & frost accents (enabled by default). */
  newYearMode: boolean;
  sources: { soundcloud: boolean; youtube: boolean; deezer?: boolean; yandex?: boolean };
  youtubeApiKey: string;
  /** Yandex Music OAuth token, entered in Settings (kept on this device only). */
  yandexToken: string;
  /** Desktop: your own SOCKS5 server (ssh -D, a VPN client), e.g. socks5://127.0.0.1:1080. Empty: direct. */
  upstreamProxy: string;
  /** Built-in DPI bypass (platform/dpi.ts). */
  bypass: { enabled: boolean; services: Record<'youtube' | 'soundcloud' | 'deezer' | 'yandex', { preset: 'off' | 'tlsrec' | 'split' | 'disorder' | 'strong' | 'custom'; custom: string }> };
  region: string;
  autoplay: boolean;
  skipUnavailable: boolean;
  /** Levelling: tracks from different sources play at about the same loudness. */
  normalize: boolean;
  censor: boolean;
  /** Wave sliders, 0..1 (0.5 = neutral): familiar ↔ new, calm ↔ energetic, popular ↔ rare. */
  waveMood: { familiar: number; energy: number; popular: number };
  /** Wave: only artists the listener has not heard yet. */
  waveDiscovery: boolean;
  /** Wave never picks these (taste corrections from "Why this?"). */
  waveBlocked: { genres: string[]; artists: string[] };
  showLyricsLine: boolean;
  /** Desktop: lyrics column in the full-screen player. */
  lyricsPanel: boolean;
  crossfade: number;
  displayName: string;
  /** Desktop: Discord Rich Presence. */
  discordEnabled: boolean;
  /** Desktop: closing the window keeps playing in the tray. */
  closeToTray: boolean;
  discordAppId: string;
  /** Now playing as a Dynamic Island-style pill (phone: top of the screen, desktop: title bar). */
  islandPlayer: boolean;
  /** Desktop: the side of the window the icon rail sits on. */
  railSide: RailSide;
  set: (patch: Partial<Settings>) => void;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      lang: 'auto',
      theme: 'system',
      uiScale: 1,
      reduceMotion: false,
      showSplash: true,
      newYearMode: true,
      sources: { soundcloud: true, youtube: true, deezer: true, yandex: true },
      youtubeApiKey: '',
      yandexToken: '',
      upstreamProxy: '',
      bypass: {
        enabled: false,
        services: {
          youtube: { preset: 'tlsrec', custom: '' },
          soundcloud: { preset: 'tlsrec', custom: '' },
          deezer: { preset: 'tlsrec', custom: '' },
          yandex: { preset: 'off', custom: '' },
        },
      },
      region: 'US',
      autoplay: true,
      skipUnavailable: true,
      normalize: false,
      censor: false,
      waveMood: { familiar: 0.5, energy: 0.5, popular: 0.5 },
      waveDiscovery: false,
      waveBlocked: { genres: [], artists: [] },
      showLyricsLine: true,
      lyricsPanel: true,
      crossfade: 0,
      displayName: 'Listener',
      discordEnabled: true,
      closeToTray: false,
      // `?.` so the store also loads outside Vite (node tests); Vite still inlines the env object.
      discordAppId: ((import.meta as any).env?.VITE_DISCORD_APP_ID as string | undefined) ?? '',
      islandPlayer: false,
      railSide: 'left',
      set: (patch) => set(patch),
    }),
    {
      name: 'sonara.settings',
      version: 3,
      partialize: ({ set: _, ...rest }) => rest,
      migrate: (state) => {
        const previous = state as Partial<Settings> & { accentMode?: unknown; customAccent?: unknown; tintInterface?: unknown; glass?: unknown };
        const { accentMode: _mode, customAccent: _accent, tintInterface: _tint, glass: _glass, ...settings } = previous;
        return settings as Settings;
      },
    },
  ),
);
