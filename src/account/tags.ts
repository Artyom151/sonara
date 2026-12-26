import type { Profile, ProfileTag } from './types';

/** Icon keys bundled with the app into tag badges (see ui/components/TagBadge.tsx). */
export const TAG_ICON_KEYS = ['2026', 'developer'] as const;

export const TAG_COLORS = [
  '#6d5df6', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444',
  '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#334155',
];

export const DEFAULT_2026_TAG: ProfileTag = {
  slug: '2026',
  titleRu: '2026',
  titleEn: '2026',
  icon: '2026',
  color: '#6d5df6',
};

export const DEFAULT_DEVELOPER_TAG: ProfileTag = {
  slug: 'developer',
  titleRu: 'Разработчик',
  titleEn: 'Developer',
  icon: 'developer',
  color: '#334155',
};

export function normalizeTagSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
}

const cleanText = (value: unknown, fallback: string, max = 40) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;

export function normalizeTag(raw: unknown): ProfileTag | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const slug = normalizeTagSlug(String(r.slug ?? ''));
  if (!slug) return null;
  const icon = typeof r.icon === 'string' && (TAG_ICON_KEYS as readonly string[]).includes(r.icon) ? r.icon : '2026';
  const color = typeof r.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : TAG_COLORS[0];
  return {
    slug,
    titleRu: cleanText(r.titleRu ?? r.title_ru, slug),
    titleEn: cleanText(r.titleEn ?? r.title_en, slug),
    icon,
    color,
  };
}

export function normalizeTags(raw: unknown): ProfileTag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProfileTag[] = [];
  for (const item of raw) {
    const tag = normalizeTag(item);
    if (!tag || seen.has(tag.slug)) continue;
    seen.add(tag.slug);
    out.push(tag);
  }
  return out;
}

export function hasTag(user: { tags?: ProfileTag[] } | null | undefined, slug: string): boolean {
  return !!user?.tags?.some((t) => t.slug === slug);
}

/** The developer handle is the only privileged account; tags themselves stay data-driven. */
export function isAdminProfile(profile: Pick<Profile, 'tagAdmin'> | null | undefined): boolean {
  return profile?.tagAdmin === true;
}
