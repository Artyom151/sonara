import { useEffect } from 'react';
import { clampUiScale, useSettings, type ThemeMode } from '../store/settings';
import { retintGlass } from '../ui/glass/liquid';
import { useMedia } from '../ui/useMedia';
import { interfaceVars, type Scheme } from './color';

const LIGHT_QUERY = '(prefers-color-scheme: light)';

export function schemeFor(theme: ThemeMode, prefersLight = window.matchMedia(LIGHT_QUERY).matches): Scheme {
  switch (theme) {
    case 'light':
      return 'light';
    case 'dark':
      return 'dark';
    case 'system':
      return prefersLight ? 'light' : 'dark';
  }
}

const useScheme = (theme: ThemeMode) => schemeFor(theme, useMedia(LIGHT_QUERY));

/** Applies the theme (dark / light), UI scale, and neutral palette to :root as CSS variables. */
export function ThemeController() {
  const theme = useSettings((s) => s.theme);
  const uiScale = useSettings((s) => s.uiScale);
  const reduce = useSettings((s) => s.reduceMotion);
  const newYear = useSettings((s) => s.newYearMode);
  const scheme = useScheme(theme);

  useEffect(() => {
    const root = document.documentElement;
    const scale = clampUiScale(uiScale);
    for (const [k, v] of Object.entries(interfaceVars(scheme))) root.style.setProperty(k, v);
    root.dataset.theme = scheme;
    root.style.colorScheme = scheme;
    root.dataset.reduceMotion = reduce ? '1' : '0';
    root.dataset.newYear = newYear ? '1' : '0';
    root.style.setProperty('--ui-scale', String(scale));
    (root.style as CSSStyleDeclaration & { zoom?: string }).zoom = scale === 1 ? '' : String(scale);
    retintGlass();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
  }, [scheme, uiScale, reduce, newYear]);

  return null;
}
