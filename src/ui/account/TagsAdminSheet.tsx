import { useEffect, useState } from 'react';
import { isAdminProfile, normalizeTagSlug, TAG_COLORS, TAG_ICON_KEYS } from '../../account/tags';
import { loadTagAdmin, setUserTag, upsertTag, type TagAdminData, type TagAdminUser } from '../../account/tagAdmin';
import { useAccount } from '../../account/store';
import type { ProfileTag } from '../../account/types';
import { Avatar } from '../components/Avatar';
import { Field, Sheet } from '../components/controls';
import { TagBadge, TagIcon } from '../components/TagBadge';
import { toast } from '../components/Toast';
import { useLang } from '../i18n';

const adminErrorText = (code: string, ru: boolean) => {
  if (code === 'tags_not_setup') {
    return ru
      ? 'Нужна миграция supabase/migrations/0009_sonara_user_tags.sql — выполните её в SQL Editor Supabase.'
      : 'Run supabase/migrations/0009_sonara_user_tags.sql in the Supabase SQL Editor.';
  }
  if (code === 'forbidden') return ru ? 'Доступно только аккаунту @bash.' : 'Only the @bash account can manage tags.';
  if (code === 'cloud_not_setup') return ru ? 'Нужно облачное подключение Supabase.' : 'Cloud Supabase connection is required.';
  return code;
};

export function TagsAdminSheet({ onClose }: { onClose: () => void }) {
  const ru = useLang() === 'ru';
  const profile = useAccount((s) => s.profile);
  const admin = isAdminProfile(profile);
  const [data, setData] = useState<TagAdminData>({ tags: [], users: [] });
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [newSlug, setNewSlug] = useState('');
  const [newTitleRu, setNewTitleRu] = useState('');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newIcon, setNewIcon] = useState<(typeof TAG_ICON_KEYS)[number]>('2026');
  const [newColor, setNewColor] = useState(TAG_COLORS[1]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(id);
  }, [query]);

  useEffect(() => {
    if (!admin) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    loadTagAdmin(debounced)
      .then((next) => {
        if (!alive) return;
        setData(next);
        setError('');
      })
      .catch((e) => {
        if (!alive) return;
        setError(adminErrorText((e as Error).message, ru));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [admin, debounced, ru]);

  const toggle = async (user: TagAdminUser, slug: string) => {
    const assigned = user.tags.includes(slug);
    const key = `${user.id}:${slug}`;
    setBusy(key);
    try {
      await setUserTag(user.id, slug, !assigned);
      setData((prev) => ({
        ...prev,
        users: prev.users.map((u) => {
          if (u.id !== user.id) return u;
          const tags = assigned ? u.tags.filter((x) => x !== slug) : [...new Set([...u.tags, slug])].sort();
          return { ...u, tags };
        }),
      }));
      toast(assigned ? (ru ? 'Тег убран' : 'Tag removed') : (ru ? 'Тег выдан' : 'Tag assigned'));
    } catch (e) {
      toast(adminErrorText((e as Error).message, ru));
    } finally {
      setBusy(null);
    }
  };

  const createTag = async () => {
    const slug = normalizeTagSlug(newSlug || newTitleEn || newTitleRu);
    if (!slug) {
      toast(ru ? 'Укажите slug тега: a–z, 0–9, _ или -' : 'Enter a tag slug: a–z, 0–9, _ or -');
      return;
    }
    setCreating(true);
    try {
      await upsertTag({
        slug,
        titleRu: newTitleRu.trim() || slug,
        titleEn: newTitleEn.trim() || newTitleRu.trim() || slug,
        icon: newIcon,
        color: newColor,
      });
      setNewSlug('');
      setNewTitleRu('');
      setNewTitleEn('');
      setNewIcon('2026');
      setNewColor(TAG_COLORS[1]);
      const next = await loadTagAdmin(debounced);
      setData(next);
      setError('');
      toast(ru ? 'Тег создан' : 'Tag created');
    } catch (e) {
      toast(adminErrorText((e as Error).message, ru));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title={ru ? 'Теги пользователей' : 'User tags'} full>
      <div className="tags-admin">
        {!admin ? (
          <div className="empty">{adminErrorText('forbidden', ru)}</div>
        ) : <>
          <div className="tags-admin-search">
            <Field
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={ru ? 'Поиск по @username или имени…' : 'Search by @username or name…'}
              autoCapitalize="none"
            />
            {loading && <span className="spinner" style={{ width: 16, height: 16 }} />}
          </div>

          {error && <div className="empty tags-admin-error">{error}</div>}

          <section className="tags-admin-section">
            <h3>{ru ? 'Каталог тегов' : 'Tag catalog'}</h3>
            <div className="tags-admin-catalog">
              {data.tags.map((tag) => (
                <span className="tags-admin-catalog-item" key={tag.slug}>
                  <TagBadge tag={tag} size={24} />
                  <span>
                    <b>{ru ? tag.titleRu : tag.titleEn}</b>
                    <small>@{tag.slug}</small>
                  </span>
                </span>
              ))}
              {!data.tags.length && !loading && !error && (
                <span className="tags-admin-hint">{ru ? 'Тегов пока нет' : 'No tags yet'}</span>
              )}
            </div>
            <details className="tags-admin-create">
              <summary>{ru ? 'Создать новый тег' : 'Create a new tag'}</summary>
              <div className="tags-admin-create-grid">
                <Field
                  placeholder={ru ? 'slug, например friend' : 'slug, e.g. friend'}
                  value={newSlug}
                  onChange={(e) => setNewSlug(normalizeTagSlug(e.target.value))}
                  autoCapitalize="none"
                />
                <Field
                  placeholder={ru ? 'Название (RU)' : 'Title (RU)'}
                  value={newTitleRu}
                  onChange={(e) => setNewTitleRu(e.target.value)}
                  maxLength={40}
                />
                <Field
                  placeholder={ru ? 'Название (EN)' : 'Title (EN)'}
                  value={newTitleEn}
                  onChange={(e) => setNewTitleEn(e.target.value)}
                  maxLength={40}
                />
                <select
                  className="field tags-admin-select"
                  value={newIcon}
                  onChange={(e) => setNewIcon(e.target.value as (typeof TAG_ICON_KEYS)[number])}
                  aria-label={ru ? 'Иконка тега' : 'Tag icon'}
                >
                  {TAG_ICON_KEYS.map((key) => (
                    <option key={key} value={key}>{key === '2026' ? '2026 (снежинка)' : 'developer (терминал)'}</option>
                  ))}
                </select>
                <div className="tags-admin-colors" role="group" aria-label={ru ? 'Цвет тега' : 'Tag colour'}>
                  {TAG_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`tags-admin-color ${newColor === color ? 'on' : ''}`}
                      style={{ background: color }}
                      aria-label={color}
                      aria-pressed={newColor === color}
                      onClick={() => setNewColor(color)}
                    />
                  ))}
                </div>
                <button type="button" className="btn primary" onClick={() => void createTag()} disabled={creating}>
                  {creating ? <span className="spinner dark" /> : <span>{ru ? 'Создать тег' : 'Create tag'}</span>}
                </button>
              </div>
            </details>
          </section>

          <section className="tags-admin-section">
            <h3>
              {ru ? 'Пользователи' : 'Users'}
              <small> · {data.users.length}</small>
            </h3>
            <div className="tags-admin-users">
              {data.users.map((user) => (
                <div className="tags-admin-user" key={user.id}>
                  <div className="tags-admin-user-head">
                    <Avatar avatar={user.avatar} name={user.displayName} size={38} />
                    <div>
                      <b>{user.displayName}</b>
                      <small>
                        @{user.username}
                        {user.createdAt ? ` · ${new Date(user.createdAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
                      </small>
                    </div>
                  </div>
                  <div className="tags-admin-toggles">
                    {data.tags.map((tag: ProfileTag) => {
                      const on = user.tags.includes(tag.slug);
                      const key = `${user.id}:${tag.slug}`;
                      return (
                        <button
                          key={tag.slug}
                          type="button"
                          className={`tags-admin-toggle ${on ? 'on' : ''}`}
                          aria-pressed={on}
                          disabled={busy === key}
                          title={ru ? `${tag.titleRu} — ${on ? 'убрать' : 'выдать'}` : `${tag.titleEn} — ${on ? 'remove' : 'assign'}`}
                          onClick={() => void toggle(user, tag.slug)}
                        >
                          <span className="tags-admin-toggle-icon" style={{ background: tag.color }}>
                            <TagIcon tag={tag} size={12} />
                          </span>
                          <span>{ru ? tag.titleRu : tag.titleEn}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {!loading && !error && !data.users.length && (
                <div className="empty">{ru ? 'Пользователи не найдены' : 'No users found'}</div>
              )}
              {loading && !data.users.length && (
                <div className="empty"><span className="spinner" /></div>
              )}
            </div>
          </section>
        </>}
      </div>
    </Sheet>
  );
}
