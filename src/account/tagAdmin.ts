import { supabase } from './remote';
import { normalizeTag, normalizeTags } from './tags';
import type { ProfileTag } from './types';

export interface TagAdminUser {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  createdAt: string;
  tags: string[];
}

export interface TagAdminData {
  tags: ProfileTag[];
  users: TagAdminUser[];
}

const client = () => {
  if (!supabase) throw new Error('cloud_not_setup');
  return supabase;
};

const rpcError = (error: { code?: string; message?: string } | null): Error => {
  const message = error?.message || 'network';
  if (
    error?.code === '42883' || error?.code === 'PGRST202' || error?.code === '42P01' ||
    /get_sonara_tag_admin|admin_set_sonara_tag|admin_upsert_sonara_tag|tags/i.test(message)
  ) return new Error('tags_not_setup');
  if (error?.code === '42501' || /forbidden/i.test(message)) return new Error('forbidden');
  return new Error(message);
};

export async function loadTagAdmin(query = '', limit = 50): Promise<TagAdminData> {
  const { data, error } = await client().rpc('get_sonara_tag_admin', {
    p_query: query.trim(),
    p_limit: limit,
  });
  if (error) throw rpcError(error);
  const raw = (data ?? {}) as { tags?: unknown[]; users?: unknown[] };
  const tags = normalizeTags(raw.tags);
  const users: TagAdminUser[] = (Array.isArray(raw.users) ? raw.users : []).map((entry) => {
    const u = entry as Record<string, unknown>;
    return {
      id: String(u.id ?? ''),
      username: String(u.username ?? ''),
      displayName: String(u.displayName ?? u.display_name ?? u.username ?? ''),
      avatar: String(u.avatar ?? 'preset:0'),
      createdAt: String(u.createdAt ?? u.created_at ?? ''),
      tags: Array.isArray(u.tags) ? u.tags.map((x) => String(x)) : [],
    };
  });
  return { tags, users };
}

export async function setUserTag(userId: string, tagSlug: string, assigned: boolean): Promise<void> {
  const { error } = await client().rpc('admin_set_sonara_tag', {
    p_user_id: userId,
    p_tag_slug: tagSlug,
    p_assigned: assigned,
  });
  if (error) throw rpcError(error);
}

export async function upsertTag(tag: Omit<ProfileTag, 'slug'> & { slug: string }): Promise<void> {
  const cleaned = normalizeTag(tag);
  if (!cleaned) throw new Error('invalid_tag');
  const { error } = await client().rpc('admin_upsert_sonara_tag', {
    p_slug: cleaned.slug,
    p_title_ru: cleaned.titleRu,
    p_title_en: cleaned.titleEn,
    p_icon: cleaned.icon,
    p_color: cleaned.color,
  });
  if (error) throw rpcError(error);
}
