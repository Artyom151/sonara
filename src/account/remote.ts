import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Track } from '../core/types';
import type { AccountProvider, Comment, Liker, Profile, ProfileTag, SyncRow } from './types';
import { normalizeTags } from './tags';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Supabase client, or null when the project is not configured (.env). */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar: string;
  created_at?: string;
  profile_tags?: { tags?: unknown }[];
}

const BRIEF_FIELDS = 'id, username, display_name, avatar';
const TAGS_EMBED = 'profile_tags!profile_tags_user_id_fkey(tags(slug, title_ru, title_en, icon, color))';
const FULL_PROFILE_FIELDS = `${BRIEF_FIELDS}, created_at, ${TAGS_EMBED}`;
const FULL_BRIEF_FIELDS = `${BRIEF_FIELDS}, ${TAGS_EMBED}`;

const missingTags = (error: { code?: string; message?: string } | null) =>
  !!error && error.code !== 'PGRST201' && (
    error.code === 'PGRST200' || error.code === 'PGRST205' || error.code === '42703' ||
    /profile_tags|relationship|schema cache/i.test(error.message ?? '')
  );

const rowTags = (row: unknown): ProfileTag[] | undefined => {
  if (!row || typeof row !== 'object' || !('profile_tags' in row)) return undefined;
  const raw = (row as { profile_tags?: unknown }).profile_tags;
  const links = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return normalizeTags(links.map((link) => (link as { tags?: unknown })?.tags).filter(Boolean));
};

/** Small, stream-free copy of a track for the synced library. */
export const snapshot = (t: Track): Track => ({
  key: t.key,
  id: t.id,
  source: t.source,
  title: t.title,
  artist: t.artist,
  artwork: t.artwork,
  artworkLarge: t.artworkLarge,
  duration: t.duration,
  genre: t.genre,
  tags: t.tags?.slice(0, 8),
  url: t.url,
});

const toProfile = (r: ProfileRow, email?: string): Profile => {
  const tags = rowTags(r);
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name || r.username,
    avatar: r.avatar || 'preset:0',
    email,
    ...(r.created_at ? { createdAt: r.created_at } : {}),
    ...(tags !== undefined ? { tags } : {}),
  };
};

/** Works before the SQL migration has been run: falls back to the sign-up metadata. */
const userBio = (user?: User | null) => {
  const bio = user?.user_metadata?.bio;
  return typeof bio === 'string' ? bio : undefined;
};

function fromUser(u: User): Profile {
  const m = u.user_metadata ?? {};
  const username = (m.username as string) || (u.email ?? 'user').split('@')[0];
  return { id: u.id, username, displayName: (m.display_name as string) || username, avatar: (m.avatar as string) || 'preset:0', email: u.email, bio: userBio(u), createdAt: u.created_at };
}

async function loadProfile(sb: SupabaseClient, u: User): Promise<Profile> {
  let res = await sb.from('profiles').select(FULL_PROFILE_FIELDS).eq('id', u.id).maybeSingle();
  if (res.error && missingTags(res.error)) {
    res = await sb.from('profiles').select(BRIEF_FIELDS).eq('id', u.id).maybeSingle();
  }
  const { data, error } = res;
  const profile = error || !data ? fromUser(u) : toProfile(data as ProfileRow, u.email);
  return { ...profile, bio: userBio(u), tagAdmin: u.app_metadata?.sonara_tag_admin === true };
}

const authError = (e: { message?: string; code?: string } | null) => {
  if (e?.code === 'invalid_credentials') return new Error('invalid_credentials');
  if (e?.code === 'email_not_confirmed') return new Error('email_not_confirmed');
  if (e?.code === 'user_already_exists') return new Error('email_taken');
  const m = (e?.message ?? '').toLowerCase();
  if (m.includes('invalid login')) return new Error('invalid_credentials');
  if (m.includes('not confirmed')) return new Error('email_not_confirmed');
  if (m.includes('already registered') || m.includes('already been registered')) return new Error('email_taken');
  if (m.includes('password')) return new Error('weak_password');
  return new Error(e?.message || 'network');
};

export function remoteProvider(sb: SupabaseClient): AccountProvider {
  return {
    kind: 'supabase',

    async restore() {
      const { data } = await sb.auth.getSession();
      return data.session?.user ? loadProfile(sb, data.session.user) : null;
    },

    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error || !data.user) throw authError(error);
      return loadProfile(sb, data.user);
    },

    async signUp({ email, password, username, displayName, avatar }) {
      const { data, error } = await sb.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: { username, display_name: displayName || username, avatar },
          emailRedirectTo: /^https?:/.test(location.origin) ? location.origin : undefined,
        },
      });
      if (error) throw authError(error);
      if (!data.session || !data.user) return { needsConfirm: true };
      return { profile: await loadProfile(sb, data.user) };
    },

    async resendConfirmation(email) {
      const { error } = await sb.auth.resend({ type: 'signup', email: email.trim().toLowerCase() });
      if (error) throw authError(error);
    },

    async signOut() {
      await sb.auth.signOut();
    },

    async updateProfile(id, patch) {
      const row: Record<string, string> = {};
      if (patch.username !== undefined) row.username = patch.username;
      if (patch.displayName !== undefined) row.display_name = patch.displayName;
      if (patch.avatar !== undefined) row.avatar = patch.avatar;
      const fields = 'id, username, display_name, avatar';
      const profileQuery = Object.keys(row).length
        ? sb.from('profiles').update(row).eq('id', id).select(fields).single()
        : sb.from('profiles').select(fields).eq('id', id).single();
      const { data, error } = await profileQuery;
      if (error) {
        if (error.code === '23505') throw new Error('username_taken');
        throw new Error(error.message);
      }
      const { data: auth, error: authError } = await sb.auth.updateUser({
        data: {
          username: data.username,
          display_name: data.display_name,
          avatar: data.avatar,
          ...(patch.bio !== undefined && { bio: patch.bio }),
        },
      });
      if (authError && patch.bio !== undefined) throw new Error(authError.message);
      const user = auth.user ?? (await sb.auth.getUser()).data.user;
      const loaded = user ? await loadProfile(sb, user) : null;
      return loaded ?? { ...toProfile(data as ProfileRow, user?.email), bio: userBio(user) };
    },

    async usernameAvailable(username, selfId) {
      const { data, error } = await sb.from('profiles').select('id').eq('username', username).maybeSingle();
      if (error) return true; // table missing: cannot check, let the server decide
      return !data || data.id === selfId;
    },

    async uploadAvatar(id, file) {
      const path = `${id}/avatar-${Date.now()}.jpg`;
      const { error } = await sb.storage.from('avatars').upload(path, file, { contentType: 'image/jpeg', upsert: true });
      if (error) throw new Error(error.message);
      return sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    },

    likes: {
      async set(userId, track, liked) {
        const q = liked
          ? sb.from('likes').upsert({ user_id: userId, track_key: track.key, track: snapshot(track) })
          : sb.from('likes').delete().eq('user_id', userId).eq('track_key', track.key);
        const { error } = await q;
        if (error && error.code !== 'PGRST205') throw new Error(error.message);
      },
      async upsert(userId, tracks) {
        if (!tracks.length) return;
        const rows = tracks.map((t) => ({ user_id: userId, track_key: t.key, track: snapshot(t) }));
        const { error } = await sb.from('likes').upsert(rows, { onConflict: 'user_id,track_key', ignoreDuplicates: true });
        if (error && error.code !== 'PGRST205') throw new Error(error.message);
      },
      async list(userId) {
        const { data, error } = await sb.from('likes').select('track, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(1000);
        if (error) return [];
        return (data ?? []).map((r: any) => r.track as Track).filter((t) => t?.key);
      },
      async likedBy(trackKey) {
        const load = (fields: string) => sb
          .from('likes')
          .select(`created_at, user:profiles(${fields})`, { count: 'exact' })
          .eq('track_key', trackKey)
          .order('created_at', { ascending: false })
          .limit(3);
        let res = await load(FULL_BRIEF_FIELDS);
        if (res.error && missingTags(res.error)) res = await load(BRIEF_FIELDS);
        const { data, count, error } = res;
        if (error) return { users: [], count: 0 };
        const users: Liker[] = (data ?? [])
          .map((r: any) => r.user)
          .filter(Boolean)
          .map((u: any) => {
            const tags = rowTags(u);
            return { id: u.id, username: u.username, displayName: u.display_name || u.username, avatar: u.avatar, ...(tags !== undefined ? { tags } : {}) };
          });
        return { users, count: count ?? users.length };
      },
    },

    sync: {
      async load(userId) {
        const { data, error } = await sb.from('user_sync').select('playlists, saved, recent, dislikes, prefs, now_playing, likes_at').eq('user_id', userId).maybeSingle();
        if (error) throw new Error(error.code === 'PGRST205' || error.code === '42P01' ? 'sync_not_setup' : error.message);
        return (data as SyncRow | null) ?? null;
      },
      async save(userId, patch) {
        const { error } = await sb.from('user_sync').upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if (error) throw new Error(error.code === 'PGRST205' || error.code === '42P01' ? 'sync_not_setup' : error.message);
      },
      subscribe(userId, onChange) {
        const channel = sb
          .channel(`sync:${userId}:${crypto.randomUUID()}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'user_sync', filter: `user_id=eq.${userId}` }, () => onChange())
          .subscribe();
        return () => {
          sb.removeChannel(channel);
        };
      },
    },

    comments: {
      async list(trackKey) {
        const load = (authorFields: string) => sb
          .from('comments')
          .select(`id, track_key, body, position, created_at, parent_id, author:profiles(${authorFields})`)
          .eq('track_key', trackKey)
          .order('created_at', { ascending: false })
          .limit(200);
        let res = await load(FULL_BRIEF_FIELDS);
        if (res.error && missingTags(res.error)) res = await load(BRIEF_FIELDS);
        const { data, error } = res;
        if (error) throw new Error(error.code === 'PGRST205' ? 'comments_not_setup' : error.message);
        return (data ?? []).map((r: any): Comment => {
          const tags = rowTags(r.author);
          return {
            id: r.id,
            trackKey: r.track_key,
            body: r.body,
            position: r.position,
            createdAt: r.created_at,
            parentId: r.parent_id ?? null,
            author: r.author
              ? { id: r.author.id, username: r.author.username, displayName: r.author.display_name || r.author.username, avatar: r.author.avatar, ...(tags !== undefined ? { tags } : {}) }
              : { id: '', username: 'user', displayName: 'User', avatar: 'preset:0' },
          };
        });
      },
      async post(author, trackKey, body, position, parentId = null) {
        const { data, error } = await sb
          .from('comments')
          .insert({ track_key: trackKey, user_id: author.id, body, position, parent_id: parentId })
          .select('id, created_at')
          .single();
        if (error) throw new Error(error.code === 'PGRST205' ? 'comments_not_setup' : error.message);
        return {
          id: data.id,
          trackKey,
          body,
          position,
          createdAt: data.created_at,
          parentId,
          author: { id: author.id, username: author.username, displayName: author.displayName, avatar: author.avatar, ...(author.tags ? { tags: author.tags } : {}) },
        };
      },
      async remove(id) {
        const { error } = await sb.from('comments').delete().eq('id', id);
        if (error) throw new Error(error.message);
      },
      subscribe(trackKey, onChange) {
        // Unique name per subscriber: several components (badge + panel) may watch the same track,
        // and supabase.channel(name) would return the already-subscribed instance.
        const channel = sb
          .channel(`comments:${trackKey}:${crypto.randomUUID()}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'comments', filter: `track_key=eq.${trackKey}` }, () => onChange())
          .subscribe();
        return () => {
          sb.removeChannel(channel);
        };
      },
    },
  };
}
