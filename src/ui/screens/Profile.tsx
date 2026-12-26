import { useAccount } from '../../account/store';
import { useLibrary } from '../../store/library';
import { usePlayer } from '../../store/player';
import { LOOK_GRADIENTS, useLook } from '../../store/look';
import { ProfileBanner } from '../components/BannerMedia';
import { useUi } from '../../store/ui';
import { LibraryRow } from './Likes';
import { PlaylistCover } from '../components/MixCover';
import { RecentTiles } from '../components/Featured';
import { Avatar } from '../components/Avatar';
import { useLang, useT } from '../i18n';
import { IconChevronRight, IconGear, IconPlay, IconShare } from '../icons';
import { toast } from '../components/Toast';
import { DeveloperBadge, isDeveloper } from '../components/DeveloperBadge';
import { NavBar } from './Detail';

export function Profile() {
  const t = useT();
  const ru = useLang() === 'ru';
  const user = useAccount((s) => s.status === 'signedIn' ? s.profile : null);
  const likes = useLibrary((s) => s.likes.length);
  const playlists = useLibrary((s) => s.playlists);
  const recent = useLibrary((s) => s.recent.length);
  const recentArtwork = useLibrary((s) => s.recent[0]?.artworkLarge || s.recent[0]?.artwork);
  const frame = useLook((s) => s.frame);
  const background = useLook((s) => s.background);
  const backdrop = typeof background === 'number' ? LOOK_GRADIENTS[background] : undefined;
  const push = useUi((s) => s.push);
  const open = useUi((s) => s.open);
  const library = (liked: boolean) => useUi.setState((s) => ({
    tab: 'likes',
    libraryTab: 'playlists',
    stacks: { ...s.stacks, likes: liked ? [{ name: 'liked' }] : [] },
  }));
  const share = async () => {
    if (!user) return;
    const text = `${user.displayName} (@${user.username}) · Sonara`;
    try {
      if (navigator.share) await navigator.share({ title: user.displayName, text });
      else {
        await navigator.clipboard.writeText(text);
        toast(ru ? 'Имя профиля скопировано' : 'Profile name copied');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast(ru ? 'Не удалось поделиться профилем' : 'Could not share profile');
    }
  };
  return (
    <div className="screen sonara-page profile-screen">
      <NavBar
        title={t('profile')}
        right={
          <button className="glass glass-icon glass-press" aria-label={t('settings')} onClick={() => push({ name: 'settings' })}>
            <IconGear size={20} />
          </button>
        }
      />
      {user && (backdrop ? <div className="profile-wash" style={{ backgroundImage: `linear-gradient(120deg, ${backdrop.from}, ${backdrop.to})` }} /> :
        recentArtwork && <img className="profile-wash" src={recentArtwork} alt="" />)}
      <header className={`profile-header ${user ? 'profile-with-banner' : ''}`}>
        {user && <ProfileBanner />}
        {user ? <div className={`profile-frame profile-avatar-overlap frame-${frame}`}>
          <Avatar avatar={user.avatar} name={user.displayName || t('listener')} size={86} />
        </div> : <Avatar name={t('listener')} size={112} />}
        <h1 className="dev-name">
          <span>{user?.displayName || t('listener')}</span>
          {isDeveloper(user) && <DeveloperBadge size={24} />}
        </h1>
        {user && <p className="profile-handle">@{user.username}</p>}
        {user?.bio && <p className="profile-bio">{user.bio}</p>}
        <div className="profile-counts">
          <button onClick={() => library(false)}><b>{playlists.length}</b><small>{t('playlists')}</small></button>
          <button onClick={() => library(true)}><b>{likes}</b><small>{t('likedSongs')}</small></button>
          <button onClick={() => push({ name: 'recent' })}><b>{recent}</b><small>{t('played')}</small></button>
        </div>
        <div className="profile-buttons">
          <button className="filter-chip" onClick={() => open(user ? { type: 'editProfile' } : { type: 'auth', tab: 'signIn' })}>{user ? t('editProfile') : t('signIn')}</button>
          {user ? <button className="icon-button" aria-label={t('share')} onClick={() => void share()}><IconShare size={20} /></button> : <button className="filter-chip" onClick={() => open({ type: 'auth', tab: 'signUp' })}>{t('signUp')}</button>}
        </div>
      </header>
      {!!playlists.length && <section>
        <header className="content-heading"><h2>{t('yourPlaylists')}</h2></header>
        <div className="library-rows">
          {playlists.map((playlist) => <LibraryRow
            key={playlist.id}
            art={<PlaylistCover p={playlist} />}
            title={playlist.title}
            sub={`${playlist.tracks.length} ${t('tracks')}`}
            onClick={() => push({ name: 'local', id: playlist.id })}
            action={<button className="icon-button" disabled={!playlist.tracks.length} aria-label={`${t('play')} · ${playlist.title}`} onClick={() => usePlayer.getState().playQueue(playlist.tracks, 0, { title: playlist.title, id: playlist.id })}><IconPlay size={17} /></button>}
          />)}
        </div>
      </section>}
      {!!recent && <section>
        <header className="content-heading"><h2>{t('recentlyPlayed')}</h2><button className="icon-button" aria-label={t('seeAll')} onClick={() => push({ name: 'recent' })}><IconChevronRight size={17} /></button></header>
        <RecentTiles title={t('recentlyPlayed')} />
      </section>}
      <section className="profile-links">
        <button onClick={() => push({ name: 'stats' })}>{t('statsTitle')}<IconChevronRight size={16} /></button>
        {user && <>
          <button onClick={() => open({ type: 'look' })}>{t('appearance')}<IconChevronRight size={16} /></button>
          <button onClick={() => open({ type: 'together' })}>{t('together')}<IconChevronRight size={16} /></button>
        </>}
      </section>
    </div>
  );
}
