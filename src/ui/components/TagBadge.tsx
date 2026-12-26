import icon2026 from '../../../assets/2026.png?no-inline';
import developerIcon from '../../../assets/developer.png?no-inline';
import { DEFAULT_DEVELOPER_TAG } from '../../account/tags';
import type { ProfileTag } from '../../account/types';
import { useLang } from '../i18n';

const TAG_ICONS: Record<string, string> = {
  '2026': icon2026,
  developer: developerIcon,
};

export function TagIcon({ tag, size = 14 }: { tag: ProfileTag; size?: number }) {
  const src = TAG_ICONS[tag.icon];
  if (src) return <img className="user-tag-img" src={src} width={size} height={size} alt="" title={tag.titleRu} draggable={false} />;
  return <span className="user-tag-letter" aria-hidden="true">{tag.titleRu.slice(0, 1).toUpperCase()}</span>;
}

export function TagBadge({ tag, size = 18 }: { tag: ProfileTag; size?: number }) {
  const ru = useLang() === 'ru';
  const label = ru ? tag.titleRu : tag.titleEn;
  const festive = tag.icon === '2026' || tag.slug === '2026';
  const background = festive
    ? 'linear-gradient(135deg, #3b82f6, #7c5cff 52%, #ec4899)'
    : `linear-gradient(135deg, ${tag.color}, color-mix(in srgb, ${tag.color} 55%, #ffffff))`;
  return (
    <span
      className={`user-tag ${festive ? 'is-festive' : ''}`}
      style={{ width: size, height: size, background }}
      title={label}
      aria-label={label}
      role="img"
    >
      <TagIcon tag={tag} size={Math.round(size * 0.7)} />
    </span>
  );
}

/** Tags attached to the user. Before migration 0009 the old hardcoded dev badge still shows. */
export function tagsOfUser(user?: { tags?: ProfileTag[]; username?: string | null; displayName?: string | null } | null): ProfileTag[] {
  if (Array.isArray(user?.tags)) return user.tags;
  const username = user?.username?.trim().toLowerCase();
  const displayName = user?.displayName?.trim().toLowerCase();
  return username === 'ascend' || displayName === 'ascend' ? [DEFAULT_DEVELOPER_TAG] : [];
}

export function UserTags({ user, size = 16, className }: {
  user?: { tags?: ProfileTag[]; username?: string | null; displayName?: string | null } | null;
  size?: number;
  className?: string;
}) {
  const tags = tagsOfUser(user);
  if (!tags.length) return null;
  return (
    <span className={`user-tags ${className ?? ''}`}>
      {tags.map((tag) => <TagBadge key={tag.slug} tag={tag} size={size} />)}
    </span>
  );
}
